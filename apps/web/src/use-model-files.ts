import { currentData } from "../../../packages/adapters/src/structured.js";
import { presentation } from "./presentation-formats";
import { writers } from "../../../packages/processing/src/writers.js";
import { plain } from "./snapshot";
import { selectableModels } from "../../../packages/adapters/src/native-selection.js";
import { retainNative, nativeSource } from "./native-source";
import { computed, shallowRef, nextTick, ref, watch, type Ref } from "vue";

import type { ImportResult } from "../../../packages/adapters/src/index.js";
import { slideLayout } from "../../../packages/diagram/src/slide.js";
import { viewDrawing } from "../../../packages/diagram/src/svg.js";
import {
  label,
  usesProjectArchive,
  type Model,
  type View,
} from "../../../packages/core/src/model.js";
import type { ProcessingResults } from "../../../packages/processing/src/index.js";
import { copyView, viewSvg } from "./export";
import {
  chooseModelFile,
  saveLocalFile,
  supportsFileSave,
} from "./local-files";
import { work } from "./processing-client";
import type { useEditor } from "./store";
import { decoded } from "../../../packages/adapters/src/xml.js";

import { formats } from "../../../packages/processing/src/manifests.js";
function processName(name: string) {
  return (
    name.replace(/\.xml$/i, "").replace(/\.(bpmn2?|dmn)$/i, "") || "Process"
  );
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
      renderModel.value.views[viewIndex.value] ??
      renderModel.value.views[0] ??
      store.view,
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
    if (m !== "native" && m !== "import") inventory.value = undefined;
    if (m !== "references") pending.value = undefined;
  });
  const imported = ref<ImportResult>();
  const mapping =
    ref<Extract<ProcessingResults["review"], { kind: "mapping" }>>();
  const modelId = ref("");
  const additionalModels = ref<string[]>([]),
    companions = shallowRef<File[]>([]);
  const diagramIds = ref<string[]>([]);
  const typeMappings = ref<Record<string, string>>({});
  const improvements = ref({
    containment: false,
    snap: false,
    overlap: false,
    theme: false,
    route: false,
    overview: false,
  });
  watch(additionalModels, () => {
    if (!diagramIds.value.length || !inventory.value) return;
    const models = new Set([modelId.value, ...additionalModels.value]);
    const available = new Set(
      inventory.value.diagrams
        .filter((d) => models.has(d.modelId ?? ""))
        .map((d) => d.id),
    );
    diagramIds.value = diagramIds.value.filter((id) => available.has(id));
  });
  watch(modelId, () => {
    diagramIds.value = [];
    additionalModels.value = [];
  });
  const choices = computed(() =>
    inventory.value ? selectableModels(inventory.value) : [],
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
        typeMappings: { ...typeMappings.value },
        additionalModels: [...additionalModels.value],
        diagramIds: diagramIds.value.length ? [...diagramIds.value] : undefined,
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
      const m = review.result.model;
      if (dialog === "native") {
        for (const f of companions.value) {
          const name = f.webkitRelativePath || f.name;
          try {
            if (f.size > 20 * 1024 * 1024) throw Error("Over 20 MB");
            const r = await work({
              type: "companion",
              input: new Uint8Array(await f.arrayBuffer()),
              name,
            });
            (m.references ??= []).push(r);
            m.migrationReport?.push({
              id: r.id,
              name,
              model: m.id,
              notation: r.format,
              outcome: "Attached",
            });
          } catch (e) {
            m.migrationReport?.push({
              id: name,
              name,
              model: m.id,
              notation: "Unknown",
              outcome: "Skipped · " + (e as Error).message,
            });
          }
        }
        if (m.references?.length)
          review.result.issues.push(
            "Attachments saved with this project: " +
              m.references.map((r) => r.name).join(", "),
          );
        if (
          m.references &&
          (m.references.length > 498 ||
            m.references.reduce((n, r) => n + currentData(r).length, 0) >
              28000000)
        )
          throw Error(
            "Choose fewer companion documents. The combined limit is 20 MB.",
          );
      }
      if (modal.value !== dialog || original !== file) return;
      imported.value = review.result;
      modal.value = "import";
    });
    busy.value = false;
  }
  const report = ref<ProcessingResults["analyze"]>();
  const analysisRoot = ref<string>();
  const exportFormat = ref<keyof typeof formats>("exchange");
  const processes = computed(
    () =>
      renderModel.value.references?.filter((r) => r.format === "bpmn") ?? [],
  );
  const decisions = computed(
    () => renderModel.value.references?.filter((r) => r.format === "dmn") ?? [],
  );
  const decisionId = ref<string>();
  const processId = ref<string>();
  const activeProcess = computed(() =>
    libraryModel.value ? undefined : store.bpmn,
  );
  const exportOptions = computed(() => {
    const active = activeProcess.value;
    const model = renderModel.value;
    const diagram = active
      ? "Current BPMN diagram"
      : exportView.value.notation
        ? "Current diagram"
        : "ArchiMate view";
    return Object.entries(formats).flatMap(([id, [, , title]]) => {
      if (
        (!model.views.length &&
          !active &&
          ["svg", "png", "pdf", "pptx"].includes(id)) ||
        (id === "uml" && !model.views.some((v) => v.notation === "uml")) ||
        (id === "dmn" && !decisions.value.length) ||
        (id === "bpmn" && !processes.value.length) ||
        (id === "pptx" && active) ||
        (active?.format === "dmn" && ["pdf", "svg", "png"].includes(id))
      )
        return [];
      if (id === "migration")
        return [
          {
            id,
            label: title + " · " + "Full project",
          },
        ];
      return [
        {
          id,
          label:
            id === "svg" || id === "png" ? diagram + " as " + title : title,
        },
      ];
    });
  });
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
    processId.value =
      (activeProcess.value?.format === "bpmn"
        ? activeProcess.value.id
        : undefined) ?? processes.value[0]?.id;
    decisionId.value =
      (activeProcess.value?.format === "dmn"
        ? activeProcess.value.id
        : undefined) ?? decisions.value[0]?.id;
    if (activeProcess.value) {
      exportFormat.value =
        activeProcess.value.format === "dmn" ? "dmn" : "bpmn";
      exportSelected.value = false;
    } else if (renderModel.value.source?.format === "bizzdesign")
      exportFormat.value = "native";
    else if (!renderModel.value.views.length) exportFormat.value = "json";
    else if (exportView.value.notation === "uml") exportFormat.value = "uml";
    else if (exportView.value.notation === "generic")
      exportFormat.value = "json";
    else if (["bpmn", "dmn", "native", "uml"].includes(exportFormat.value))
      exportFormat.value = "exchange";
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
  const exportIssues = computed(() =>
    writers.analyze(exportFormat.value, renderModel.value, {
      documentId:
        exportFormat.value === "dmn" ? decisionId.value : processId.value,
    }),
  );
  watch(exportFormat, () => {
    ack.value = false;
  });
  const requiresExportAck = computed(
    () =>
      exportIssues.value.length > 0 ||
      (["archi", "exchange", "zip"].includes(exportFormat.value) &&
        hasLossyContent.value),
  );
  const hasLossyContent = computed(
    () =>
      usesProjectArchive(renderModel.value) ||
      [
        renderModel.value,
        ...renderModel.value.elements,
        ...renderModel.value.relationships,
      ].some((o) =>
        Object.values(o.properties).some((v) => typeof v !== "string"),
      ) ||
      !!renderModel.value.views.some((v) => v.notation) ||
      !!renderModel.value.catalog?.fields.length ||
      !!renderModel.value.catalog?.filters.length ||
      !!renderModel.value.catalog?.templates.length ||
      renderModel.value.elements.some((e) => e.detailViewId) ||
      !!renderModel.value.references?.length ||
      !!renderModel.value.migrationReport?.length ||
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
      diagramIds.value = [];
      typeMappings.value = {};
      companions.value = [];
      additionalModels.value = [];
      improvements.value = {
        containment: false,
        snap: false,
        overlap: false,
        theme: false,
        route: false,
        overview: false,
      };
      original = undefined;
      if (
        f.size >
        (/\.(xmam?|bk1|autosave|xml)$/i.test(f.name) ? 128 : 20) * 1024 * 1024
      )
        throw Error(
          "Choose a file up to 20 MB, or up to 128 MB for native Bizzdesign inspection.",
        );
      const request = {
        type: "review" as const,
        name: f.name,
        input: new Uint8Array(await f.arrayBuffer()),
      };
      let review = await work(request);
      if (review.kind === "choice") {
        const formatId = window.prompt(
          "Choose a format (" + review.choices.join(", ") + ")",
          review.choices[0],
        );
        if (!formatId) return;
        review = await work({ ...request, formatId });
        if (review.kind === "choice") throw Error("Select a matching format.");
      }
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
          review.inventory.models.find((x) => x.archimate)?.id ??
          review.inventory.models.find((x) =>
            ["UML", "BPMN", "DMN"].includes(x.notation ?? ""),
          )?.id ??
          selectableModels(review.inventory)[0]?.id ??
          "";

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
      if (
        next.source?.format === "bizzdesign" &&
        !next.source.xml &&
        original &&
        !next.source.localKey
      )
        next.source.localKey = await retainNative(original);
      const options = improvements.value;
      const commands =
        next.migrationReport && Object.values(options).some(Boolean)
          ? (
              await import("../../../packages/adapters/src/migration-review.js")
            ).improvements(JSON.parse(JSON.stringify(next)), options)
          : [];
      await store.startProject(next);
      if (commands.length) await store.apply(commands);
      const doc = next.references?.find(
        (r) => r.id === next.id && ["bpmn", "dmn"].includes(r.format),
      );
      if (doc) store.openBpmn(doc.id);
      if (commands.length || doc) await store.persist(true);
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
      if (format === "native") return;
      const doc =
        format === "bpmn"
          ? processes.value.find((r) => r.id === processId.value)
          : format === "dmn"
            ? decisions.value.find((r) => r.id === decisionId.value)
            : undefined;
      if ((format === "bpmn" || format === "dmn") && !doc)
        throw Error("Select a document to export.");
      const viewName = label(view) || model.name;
      const layout = format === "pptx" ? slide.value : undefined;
      const [extension, mime] = formats[format];
      const base =
        format === "pptx"
          ? viewName
          : doc
            ? processName(doc.name)
            : activeProcess.value && (format === "svg" || format === "png")
              ? processName(activeProcess.value.name)
              : model.name;
      const name = `${base}${format === "zip" ? ".archimate" : ""}${extension}`;
      const saved = await saveLocalFile(name, mime, extension, async () => {
        const render = presentation[format];
        if (render)
          return render({
            model: plain(model),
            image: imageSource,
            slide: layout,
            title: viewName,
          });
        const { data } = await work({
          type: "convert",
          format,
          model,
          options: {
            documentId: doc?.id,
            acknowledgeLoss,
            viewIds:
              selected && ["exchange", "archi"].includes(format)
                ? [view.id]
                : undefined,
          },
        });
        return typeof data === "string" ? data : new Uint8Array(data);
      });
      if (saved) modal.value = libraryModel.value ? "cloud" : "";
    });
    busy.value = false;
  }
  async function exportOriginal() {
    if (busy.value || !renderModel.value.source) return;
    const source = renderModel.value.source;
    function originalExtension(source: NonNullable<Model["source"]>) {
      switch (source.format) {
        case "uml":
          return ".xmi";
        case "visio":
          return ".vsdx";
        case "catalog":
          return source.name?.endsWith(".sql") ? ".sql" : ".csv";
        case "leanix":
          return ".xlsx";
        case "qea":
          return /\.qeax$/i.test(source.name ?? "") ? ".qeax" : ".qea";
        case "bizzdesign":
          return /includeMetaModels=["\']true/.test(
            source.xml.slice(0, 4096),
          ) || /\.xmam$/i.test(source.name ?? "")
            ? ".xmam"
            : ".xma";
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
            ? decoded(source.archive)
            : source.localKey
              ? nativeSource(renderModel.value).then((m) => m.source!.xml)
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
    exportView,
    typeMappings,
    additionalModels,
    companions,
    improvements,
    decisions,
    decisionId,
    diagramIds,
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
    exportOptions,
    slideTitle,
    slideTheme,
    slidePreview,
    ack,
    exportSelected,
    requiresExportAck,
    exportIssues,
    nativeSave: supportsFileSave(),
    chooseFile,
    exportOriginal,
    openFile,
    acceptImport,
    exportModel,
    analysis,
  };
}
