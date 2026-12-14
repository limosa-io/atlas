import { computed, shallowRef, nextTick, ref, watch, type Ref } from "vue";

import type { ImportResult } from "../../../packages/adapters/src/index.js";
import { slideLayout } from "../../../packages/diagram/src/slide.js";
import { viewDrawing } from "../../../packages/diagram/src/svg.js";
import {
  label,
  referenceData,
  type Model,
  type View,
} from "../../../packages/core/src/model.js";
import type { ProcessingResults } from "../../../packages/processing/src/index.js";
import { copyView, exportPng, viewSvg } from "./export";
import {
  chooseModelFile,
  saveLocalFile,
  supportsFileSave,
} from "./local-files";
import { work } from "./processing-client";
import type { useEditor } from "./store";
function processName(name: string) {
  return name.replace(/\.xml$/i, "").replace(/\.bpmn2?$/i, "") || "Process";
}
export function useModelFiles(
  store: ReturnType<typeof useEditor>,
  options: {
    processSvg: () => Promise<string> | undefined;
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
    () =>
      renderModel.value.views[viewIndex.value] ?? renderModel.value.views[0],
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
  const inventory =
    shallowRef<
      Extract<ProcessingResults["review"], { kind: "native" }>["inventory"]
    >();
  const pending =
    shallowRef<
      Extract<ProcessingResults["review"], { kind: "reference" }>["reference"]
    >();
  watch(modal, (m) => {
    if (m !== "native") inventory.value = undefined;
    if (m !== "references") pending.value = undefined;
  });
  const imported = ref<ImportResult>();
  const mapping =
    ref<Extract<ProcessingResults["review"], { kind: "mapping" }>>();
  const modelId = ref("");
  const choices = computed(
    () => inventory.value?.models.filter((x) => x.archimate) ?? [],
  );
  const connectorsDirty = ref(false);
  let original: File | undefined;
  watch(modal, (m) => {
    if (m !== "native" && m !== "mapping" && m !== "import")
      original = undefined;
    if (m !== "mapping" && m !== "import") mapping.value = undefined;
    if (m !== "import") imported.value = undefined;
  });
  async function previewImport() {
    if (!original || busy.value) return;
    const dialog = modal.value;
    const file = original;
    busy.value = true;
    await safely(async () => {
      const review = await work({
        type: "review",
        name: file.name,
        input: new Uint8Array(await file.arrayBuffer()),
        connectors:
          dialog === "import"
            ? JSON.parse(JSON.stringify(imported.value?.connectors ?? []))
            : undefined,
        modelId: dialog === "native" ? modelId.value : undefined,
        mapping: mapping.value
          ? JSON.parse(JSON.stringify(mapping.value.mapping))
          : undefined,
      });
      if (
        modal.value !== dialog ||
        file !== original ||
        review.kind !== "model"
      )
        return;
      connectorsDirty.value = false;
      imported.value = review.result;
      modal.value = "import";
    });
    busy.value = false;
  }
  const report = ref<ProcessingResults["analyze"]>();
  const analysisRoot = ref<string>();
  const exportFormat = ref<
    | "exchange"
    | "archi"
    | "json"
    | "svg"
    | "png"
    | "pptx"
    | "zip"
    | "migration"
    | "bpmn"
  >("exchange");
  const processes = computed(
    () =>
      renderModel.value.references?.filter((r) => r.format === "bpmn") ?? [],
  );
  const processId = ref<string>();
  const activeProcess = computed(() =>
    libraryModel.value ? undefined : store.bpmn,
  );
  function imageSource() {
    if (!activeProcess.value)
      return viewSvg(renderModel.value, exportView.value);
    const svg = options.processSvg();
    if (!svg) throw Error("Wait for the BPMN editor to open.");
    return svg;
  }
  function editProcess(id: string, page: string) {
    store.openBpmn(id, page);
    modal.value = "";
  }
  watch(modal, (m) => {
    if (m !== "export") return;
    if (!libraryModel.value) {
      viewIndex.value = store.model.views.indexOf(store.view);
      exportSelected.value = false;
    }
    processId.value = activeProcess.value?.id ?? processes.value[0]?.id;
    if (activeProcess.value) {
      exportFormat.value = "bpmn";
      exportSelected.value = false;
    } else if (exportFormat.value === "bpmn") exportFormat.value = "exchange";
  });
  const slideTitle = ref("");
  const slideTheme = ref<NonNullable<View["diagramTheme"]>>("standard");
  watch([modal, exportView], () => {
    if (modal.value !== "export") return;
    slideTitle.value = Array.from(label(exportView.value).replace(/\s+/g, " "))
      .slice(0, 100)
      .join("");
    slideTheme.value = exportView.value.diagramTheme ?? "standard";
  });
  const drawing = computed(() =>
    viewDrawing(
      renderModel.value,
      {
        ...exportView.value,
        diagramTheme: slideTheme.value,
      },
      true,
    ),
  );
  const slide = computed(() => {
    const context = document.createElement("canvas").getContext("2d");
    if (context) context.font = "bold 40px Arial, sans-serif";
    return slideLayout(
      drawing.value,
      slideTitle.value,
      context?.measureText(slideTitle.value.trim()).width,
    );
  });
  const slidePreview = computed(
    () =>
      "data:image/svg+xml;charset=utf-8," +
      encodeURIComponent(slide.value.preview),
  );
  const copyStatus = ref("");
  watch([exportFormat, modal, viewIndex], () => {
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
          await copyView(imageSource(), format);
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
      !!renderModel.value.catalog?.fields.length ||
      !!renderModel.value.catalog?.filters.length ||
      !!renderModel.value.catalog?.templates.length ||
      renderModel.value.elements.some((e) => e.detailViewId) ||
      !!renderModel.value.references?.length ||
      !!renderModel.value.migrationMetadata ||
      !!renderModel.value.source ||
      renderModel.value.views.some(
        (v) =>
          v.diagramTheme === "presentation" ||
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
    if (busy.value) return;
    busy.value = true;
    await safely(async () => {
      if (f.size > (/\.xmam?$/i.test(f.name) ? 128 : 20) * 1024 * 1024)
        throw Error(
          "Choose a file up to 20 MB, or up to 128 MB for native Bizzdesign inspection.",
        );
      const review = await work({
        type: "review",
        name: f.name,
        input: new Uint8Array(await f.arrayBuffer()),
      });
      if (review.kind === "model" && review.result.connectors?.length)
        original = f;
      if (review.kind === "mapping") {
        original = f;
        mapping.value = review;
        modal.value = "mapping";
        return;
      }
      if (review.kind === "native") {
        original = f;
        modelId.value =
          review.inventory.models.find((x) => x.archimate)?.id ?? "";
        inventory.value = review.inventory;
        modal.value = "native";
        return;
      }
      if (review.kind === "reference") {
        pending.value = review.reference;
        modal.value = "references";
        return;
      }
      connectorsDirty.value = false;
      imported.value = review.result;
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
      if (format === "pptx") {
        const layout = slide.value;
        const viewName = label(view) || model.name;
        if (
          await saveLocalFile(
            viewName + ".pptx",
            "application/vnd.openxmlformats-officedocument.presentationml.presentation",
            ".pptx",
            async () => {
              const { exportPowerPoint } = await import("./powerpoint");
              return exportPowerPoint(layout, viewName);
            },
          )
        )
          modal.value = libraryModel.value ? "cloud" : "";
        return;
      }
      if (format === "bpmn") {
        const r = processes.value.find((item) => item.id === processId.value);
        if (!r) throw Error("Select a BPMN document to export.");
        if (
          await saveLocalFile(
            processName(r.name) + ".bpmn",
            "application/xml",
            ".bpmn",
            () =>
              Uint8Array.from(atob(referenceData(r)), (c) => c.charCodeAt(0)),
          )
        )
          modal.value = libraryModel.value ? "cloud" : "";
        return;
      }
      const extensions = {
        json: ".json",
        svg: ".svg",
        png: ".png",
        migration: ".zip",
        zip: ".zip",
        archi: ".archimate",
        exchange: ".xml",
      };
      const mimes = {
        json: "application/json",
        svg: "image/svg+xml",
        png: "image/png",
        migration: "application/zip",
        zip: "application/zip",
        archi: "application/xml",
        exchange: "application/xml",
      };
      const base =
        activeProcess.value && (format === "svg" || format === "png")
          ? processName(activeProcess.value.name)
          : model.name;
      const name = `${base}${format === "zip" ? ".archimate" : ""}${extensions[format]}`;
      const saved = await saveLocalFile(
        name,
        mimes[format],
        extensions[format],
        async () => {
          if (format === "json") return JSON.stringify(model, null, 2);
          if (format === "svg") return imageSource();
          if (format === "png") return exportPng(imageSource());
          if (format === "migration")
            return new Uint8Array(
              await work({ type: "migration", model, acknowledgeLoss }),
            );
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
    function originalExtension(source: NonNullable<Model["source"]>) {
      switch (source.format) {
        case "leanix":
          return ".xlsx";
        case "qea":
          return /\.qeax$/i.test(source.name ?? "") ? ".qeax" : ".qea";
        case "bizzdesign":
          return /\.xmam$/i.test(source.name ?? "") ? ".xmam" : ".xma";
        case "sparx":
          return source.archive?.startsWith("UEs") ? ".zip" : ".xml";
        default:
          return source.archive
            ? ".zip"
            : source.format === "archi"
              ? ".archimate"
              : ".xml";
      }
    }
    const extension = originalExtension(source);
    busy.value = true;
    await safely(() =>
      saveLocalFile(
        `original-source${extension}`,
        extension === ".zip"
          ? "application/zip"
          : extension === ".xlsx"
            ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            : extension.startsWith(".qea")
              ? "application/octet-stream"
              : "application/xml",
        extension,
        () =>
          source.archive
            ? Uint8Array.from(atob(source.archive), (c) => c.charCodeAt(0))
            : source.xml,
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
    processes,
    processId,
    activeProcess,
    editProcess,
    exportProject,
    preview,
    viewIndex,
    renderModel,
    libraryModel,
    copyImage,
    copyStatus,
    connectorsDirty,
    reviseMapping: () => {
      modal.value = "mapping";
    },
    readFile,
    previewImport,
    modelId,
    choices,
    mapping,
    inventory,
    pending,
    imported,
    report,
    analysisRoot,
    exportFormat,
    slideTitle,
    slideTheme,
    slidePreview,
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
