import { computed, shallowRef, nextTick, ref, watch, type Ref } from "vue";
import type { ImportResult } from "../../../packages/adapters/src/index.js";
import { modelSchema, type Model } from "../../../packages/core/src/model.js";
import type { ProcessingResults } from "../../../packages/processing/src/index.js";
import { copyView, exportPng, viewSvg } from "./export";
import {
  chooseModelFile,
  saveLocalFile,
  supportsFileSave,
} from "./local-files";
import { work } from "./processing-client";
import type { useEditor } from "./store";
export function useModelFiles(
  store: ReturnType<typeof useEditor>,
  options: {
    busy: Ref<boolean>;
    modal: Ref<string>;
    safely: (action: () => unknown) => Promise<void>;
    fit: () => unknown;
  },
) {
  const { busy, modal, safely, fit } = options;
  const libraryModel = shallowRef<Model>();
  const renderModel = computed(() => libraryModel.value ?? store.model);
  const viewIndex = ref(0);
  const exportView = computed(
    () => libraryModel.value?.views[viewIndex.value] ?? store.view,
  );
  const preview = computed(() =>
    libraryModel.value
      ? "data:image/svg+xml;charset=utf-8," +
        encodeURIComponent(viewSvg(renderModel.value, exportView.value))
      : "",
  );
  function exportProject(model: Model) {
    viewIndex.value =
      model === store.model
        ? model.views.indexOf(store.view)
        : Math.max(
            0,
            model.views.findIndex((v) => v.nodes.length),
          );
    libraryModel.value = model;
    ack.value = exportSelected.value = false;
    modal.value = "export";
  }
  watch(modal, (value) => {
    if (value !== "export") libraryModel.value = undefined;
  });
  const imported = ref<ImportResult>();
  const report = ref<ProcessingResults["analyze"]>();
  const analysisRoot = ref<string>();
  const exportFormat = ref<
    "exchange" | "archi" | "json" | "svg" | "png" | "zip"
  >("exchange");
  const copyStatus = ref("");
  watch([exportFormat, modal], () => {
    copyStatus.value = "";
  });
  async function copyImage() {
    const format = exportFormat.value;
    if (busy.value || (format !== "png" && format !== "svg")) return;
    busy.value = true;
    copyStatus.value = "";
    try {
      await safely(async () => {
        try {
          await copyView(renderModel.value, exportView.value, format);
        } catch (error) {
          if (error instanceof DOMException && error.name === "NotAllowedError")
            throw Error(
              "Clipboard access was denied. Allow clipboard access in your browser or download the view instead.",
            );
          throw error;
        }
        copyStatus.value =
          format === "svg"
            ? "SVG markup copied to clipboard."
            : "PNG image copied to clipboard.";
      });
    } finally {
      busy.value = false;
    }
  }
  const ack = ref(false),
    exportSelected = ref(false);
  const requiresExportAck = computed(
    () =>
      !!renderModel.value.source ||
      renderModel.value.views.some(
        (v) =>
          v.presentation?.enabled ||
          v.nodes.some(
            (n) =>
              n.imageData ||
              n.locked ||
              n.collapsed ||
              ["shape", "text", "viewReference"].includes(n.kind),
          ) ||
          v.connections.some((c) => !v.nodes.some((n) => n.id === c.source)),
      ),
  );
  async function chooseFile(fallback: () => void) {
    if (busy.value) return;
    await safely(async () => {
      const file = await chooseModelFile(fallback);
      if (file) await readFile(file);
    });
  }
  async function openFile(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file && !busy.value) await readFile(file);
  }
  async function readFile(f: File) {
    busy.value = true;
    await safely(async () => {
      if (f.size > 20 * 1024 * 1024)
        throw Error("Choose a file smaller than 20 MB.");
      if (f.name.toLowerCase().endsWith(".json")) {
        const model = modelSchema.parse(JSON.parse(await f.text()));
        imported.value = {
          model,
          summary: {
            elements: model.elements.length,
            relationships: model.relationships.length,
            views: model.views.length,
          },
          issues: [
            "Editor JSON preserves presentation and routing settings. Import replaces the current model.",
          ],
        };
      } else
        imported.value = await work({
          type: "import",
          input: new Uint8Array(await f.arrayBuffer()),
        });
      modal.value = "import";
    });
    busy.value = false;
  }
  function acceptImport() {
    if (!imported.value) return;
    const next = imported.value.model;
    if (busy.value) return;
    busy.value = true;
    void safely(async () => {
      await store.startProject(next);
      modal.value = "";
      void nextTick(fit);
    }).finally(() => (busy.value = false));
  }
  async function exportModel() {
    if (busy.value) return;
    busy.value = true;
    await safely(async () => {
      const format = exportFormat.value;
      const model = renderModel.value,
        view = exportView.value;
      const acknowledgeLoss = ack.value,
        selected = exportSelected.value;
      const extensions = {
        json: ".json",
        svg: ".svg",
        png: ".png",
        zip: ".zip",
        archi: ".archimate",
        exchange: ".xml",
      };
      const mimes = {
        json: "application/json",
        svg: "image/svg+xml",
        png: "image/png",
        zip: "application/zip",
        archi: "application/xml",
        exchange: "application/xml",
      };
      const name = `${model.name}${format === "zip" ? ".archimate" : ""}${extensions[format]}`;
      const saved = await saveLocalFile(
        name,
        mimes[format],
        extensions[format],
        async () => {
          if (format === "json") return JSON.stringify(model, null, 2);
          if (format === "svg") return viewSvg(model, view);
          if (format === "png") return exportPng(model, view);
          if (format === "zip")
            return new Uint8Array(
              await work({ type: "zip", model, acknowledgeLoss }),
            );
          const result = await work({
            type: "export",
            model,
            format,
            acknowledgeLoss,
            viewIds: selected ? [view.id] : undefined,
          });
          return result.xml;
        },
      );
      if (saved) modal.value = libraryModel.value ? "cloud" : "";
    });
    busy.value = false;
  }
  async function exportOriginal() {
    if (busy.value || !renderModel.value.source) return;
    const source = renderModel.value.source;
    const extension = source.format === "archi" ? ".archimate" : ".xml";
    busy.value = true;
    await safely(() =>
      saveLocalFile(
        `original-source${extension}`,
        "application/xml",
        extension,
        () => source.xml,
      ),
    );
    busy.value = false;
  }
  async function analysis(
    root?: string,
    direction: "incoming" | "outgoing" = "outgoing",
  ) {
    busy.value = true;
    await safely(async () => {
      analysisRoot.value = root;
      report.value = await work({
        type: "analyze",
        model: store.model,
        elementId: root,
        direction,
      });
      modal.value = "analysis";
    });
    busy.value = false;
  }
  return {
    exportProject,
    preview,
    viewIndex,
    renderModel,
    libraryModel,
    copyImage,
    copyStatus,
    imported,
    report,
    analysisRoot,
    exportFormat,
    ack,
    exportSelected,
    requiresExportAck,
    nativeSave: supportsFileSave(),
    chooseFile,
    exportOriginal,
    openFile,
    acceptImport,
    exportModel,
    analysis,
  };
}
