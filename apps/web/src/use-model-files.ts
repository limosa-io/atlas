import { computed, nextTick, ref, type Ref } from "vue";
import type { ImportResult } from "../../../packages/adapters/src/index.js";
import { modelSchema } from "../../../packages/core/src/model.js";
import type { ProcessingResults } from "../../../packages/processing/src/index.js";
import { download, exportPng, viewSvg } from "./export";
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
  const renderModel = computed(() => store.model);
  const imported = ref<ImportResult>();
  const report = ref<ProcessingResults["analyze"]>();
  const exportFormat = ref<
    "exchange" | "archi" | "json" | "svg" | "png" | "zip"
  >("exchange");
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
  async function openFile(event: Event) {
    const f = (event.target as HTMLInputElement).files?.[0];
    if (!f) return;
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
    (event.target as HTMLInputElement).value = "";
  }
  function acceptImport() {
    if (!imported.value) return;
    store.replace(imported.value.model);
    modal.value = "";
    void nextTick(fit);
  }
  async function exportModel() {
    busy.value = true;
    await safely(async () => {
      if (exportFormat.value === "json")
        download(
          JSON.stringify(store.model, null, 2),
          "application/json",
          `${store.model.name}.json`,
        );
      else if (exportFormat.value === "svg")
        download(
          viewSvg(store.model, store.view),
          "image/svg+xml",
          `${store.model.name}.svg`,
        );
      else if (exportFormat.value === "png")
        await exportPng(store.model, store.view);
      else if (exportFormat.value === "zip") {
        const bytes = await work({
          type: "zip",
          model: store.model,
          acknowledgeLoss: ack.value,
        });
        download(
          new Uint8Array(bytes),
          "application/zip",
          `${store.model.name}.archimate.zip`,
        );
      } else {
        const r = await work({
          type: "export",
          model: store.model,
          format: exportFormat.value,
          acknowledgeLoss: ack.value,
          viewIds: exportSelected.value ? [store.view.id] : undefined,
        });
        download(
          r.xml,
          "application/xml",
          `${store.model.name}.${exportFormat.value === "archi" ? "archimate" : "xml"}`,
        );
      }
      modal.value = "";
    });
    busy.value = false;
  }
  async function analysis(
    root?: string,
    direction: "incoming" | "outgoing" = "outgoing",
  ) {
    busy.value = true;
    await safely(async () => {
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
    imported,
    report,
    exportFormat,
    ack,
    exportSelected,
    requiresExportAck,
    openFile,
    acceptImport,
    exportModel,
    analysis,
  };
}
