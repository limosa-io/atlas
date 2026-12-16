import { extensions } from "./extensions.js";
import { readProject } from "../../adapters/src/project.js";
import {
  resolveDiagramSelection,
  nativeLanguage,
  selectableModels,
} from "../../adapters/src/native-selection.js";
import type { ImportResult } from "../../adapters/src/index.js";
import { layoutView } from "../../core/src/layout.js";
import type {
  ProcessingRequest,
  ProcessingRuntime,
  Review,
  processOperation as Process,
} from "./index.js";
import { registry } from "./registry.js";
import { manifests } from "./manifests.js";
import type { FormatPlugin } from "../../format-sdk/src/index.js";
type Request = Extract<ProcessingRequest, { type: "review" }>;
export interface ImportContext {
  request: Request;
  runtime: ProcessingRuntime;
  processOperation: typeof Process;
  files: Record<string, Uint8Array>;
}
type Plugin = FormatPlugin<ImportContext, Review>;
const xmlModel: Plugin["inspect"] = async ({
  request,
  runtime,
  processOperation,
}) => {
  const { input, name } = request;
  const { encoded } = await import("../../adapters/src/xml.js");
  const { importFile } = await import("../../adapters/src/index.js");
  const result = importFile(input);
  // Atlas archives already carry their own source metadata and current graph.
  if (result.format === "migration") return { kind: "model", result };
  if (result.model.source?.format === "exchange") {
    const messages = runtime.importValidation ?? {
      failurePrefix: "XSD validation: ",
    };
    try {
      const { validateExchange } =
        await import("../../adapters/src/validate.js");
      await validateExchange(result.model.source.xml);
      if (messages.success) result.issues.push(messages.success);
    } catch (error) {
      const message = messages.failurePrefix + (error as Error).message;
      result.issues.push(message);
      result.diagnostics?.push({ severity: "warning", message });
    }
  }

  if (name && result.provenance) result.provenance.name = name;
  if (result.model.source) {
    if (name) result.model.source.name = name;
    if (result.format === "sparx" && !result.model.source.archive)
      result.model.source.archive = encoded(input);
  }
  return {
    kind: "model",
    result: await mapped(result, request.connectors),
  };
};

const documentImport: Plugin["inspect"] = async ({
  request: { input, name },
}) => {
  const { readReference } = await import("../../adapters/src/detect.js");
  return { kind: "reference", reference: readReference(input, name) };
};
const handlers: Record<string, Partial<Plugin>> = {
  exchange: { inspect: xmlModel },
  archi: { inspect: xmlModel },
  uml: { inspect: xmlModel },
  bluedolphin: { inspect: xmlModel },
  bpmn: { inspect: documentImport },
  dmn: { inspect: documentImport },
  svg: { inspect: documentImport },
  png: {
    detect: ({ bytes }) => (bytes[0] === 137 ? 90 : 0),
    inspect: documentImport,
  },
  migration: {
    detect: ({ entries }) => (entries.has("manifest.json") ? 100 : 0),
    inspect: xmlModel,
  },
  attachments: {
    detect: ({ entries }) =>
      entries.has("word/document.xml") || entries.has("ppt/presentation.xml")
        ? 90
        : 0,
    inspect: async ({ request: { input, name } }) => ({
      kind: "reference",
      reference: (await import("../../adapters/src/companions.js")).companion(
        input,
        name,
      ),
    }),
  },
  json: {
    detect: ({ head }) =>
      head.trimStart().startsWith("{") && !head.startsWith("{\\rtf") ? 90 : 0,
    inspect: async ({ request: { input, name } }) => {
      const model = readProject(JSON.parse(new TextDecoder().decode(input)));
      return {
        kind: "model",
        result: {
          format: "json",
          model,
          provenance: { name, modelId: model.id },
          summary: {
            elements: model.elements.length,
            relationships: model.relationships.length,
            views: model.views.length,
          },
          issues: ["Editor JSON preserves presentation and routing settings."],
          diagnostics: [],
        },
      };
    },
  },
  native: {
    detect: ({ head }) => (/<MM_Document\b/.test(head) ? 100 : 0),
    inspect: async ({ request, runtime, processOperation, files }) => {
      const { input, name } = request;
      const { MAX, extract } = await import("../../adapters/src/archive.js");
      const { encoded } = await import("../../adapters/src/xml.js");
      const issues: string[] = [];
      const source = { name, assets: {}, issues, xml: "" };

      if (Object.keys(files).length) {
        const { companion } = await import("../../adapters/src/companions.js");
        const packages = Object.entries(files).filter(([, data]) =>
          /<MM_Document\b/.test(
            new TextDecoder().decode(data.subarray(0, 4096)),
          ),
        );
        if (packages.length === 1 && !files["manifest.json"]) {
          const [path, bytes] = packages[0];
          const review = await reviewImport(
            { ...request, input: bytes, name: path },
            runtime,
            processOperation,
          );
          if (review.kind === "model") {
            const m = review.result.model;
            for (const [key, data] of Object.entries(files))
              if (key !== path && !key.endsWith("/")) {
                try {
                  const r = companion(data, key);
                  (m.references ??= []).push(r);
                  m.migrationReport?.push({
                    id: r.id,
                    name: key,
                    model: m.id,
                    notation: r.format,
                    outcome: "Attached",
                  });
                } catch {
                  m.migrationReport?.push({
                    id: key,
                    name: key,
                    model: m.id,
                    notation: "Unknown",
                    outcome: "Skipped · keep original ZIP",
                  });
                }
              }
            readProject(m);
          }
          return review;
        }
        throw Error("Expected one native model package.");
      }
      const { inspectNative, convertNative } =
        await import("../../adapters/src/bizzdesign.js");
      const inventory = inspectNative(input);
      if (!request.modelId) return { kind: "native", inventory };
      const ids = [
        ...new Set([request.modelId, ...(request.additionalModels ?? [])]),
      ];
      const converted = ids.map((id) =>
        convertNative(inventory, id, issues, request.typeMappings),
      );
      const nativeModels = converted.map((m, i) => {
        const notation = nativeLanguage(
          inventory.models.find((o) => o.id === ids[i])!,
        );
        return {
          id: ids[i],
          name: m.name,
          notation,
          items: [
            ...m.elements,
            ...m.relationships,
            ...m.views,
            ...(m.catalog?.folders ?? []),
          ].map((o) => o.id),
        };
      });
      const selectedDiagrams = resolveDiagramSelection(
        inventory,
        converted,
        request.diagramIds,
        issues,
      );
      const { nativeDocument } =
        await import("../../adapters/src/native-documents.js");
      for (const [i, m] of converted.entries()) {
        const { notation } = nativeModels[i];
        if (notation === "dmn" || notation === "bpmn") {
          m.references = [
            nativeDocument(m, notation === "dmn" ? "DMN" : "BPMN"),
          ];
          m.views = [];
          m.elements = [];
          m.relationships = [];
          delete m.catalog;
          issues.push(
            "Experimental " +
              notation.toUpperCase() +
              " conversion includes recognized graph elements only. Review control flow, grouping and decision logic against the original.",
          );
        }
      }
      const model = converted[0];
      model.models = nativeModels
        .filter((n) => !["bpmn", "dmn"].includes(n.notation))
        .map((n) => ({
          id: "model:" + n.id,
          name: n.name,
          language: n.notation,
          provenance: [
            { document: model.id, format: "bizzdesign", externalId: n.id },
          ],
        }));
      for (const [i, part] of converted.entries())
        for (const group of [part.elements, part.relationships, part.views])
          for (const o of group) o.modelId = "model:" + ids[i];
      for (const m of converted.slice(1)) {
        if (m.references) (model.references ??= []).push(...m.references);
        model.elements.push(...m.elements);
        model.relationships.push(...m.relationships);
        model.views.push(...m.views);
        if (m.catalog) {
          if (!model.catalog) model.catalog = m.catalog;
          else model.catalog.folders.push(...m.catalog.folders);
        }
      }
      model.migrationReport = (
        await import("../../adapters/src/migration-review.js")
      ).nativeOutcomes(inventory, model, ids, selectedDiagrams);
      if (input.length > MAX)
        issues.push(
          "The original package exceeds 20 MB and is stored on this device only.",
        );
      else
        source.xml = new TextDecoder("utf-8", { ignoreBOM: true }).decode(
          input,
        );
      const { finishImport } = await import("../../adapters/src/index.js");
      const result = finishImport(model, {
        ...source,
        format: "bizzdesign",
        modelId: request.modelId,
        nativeModels,
        typeMappings: request.typeMappings,
        selectedDiagrams,
      });
      result.selections = selectableModels(inventory).map((x) => ({
        id: x.id,
        name: x.name || x.type,
      }));
      return { kind: "model", result };
    },
  },
  inventory: {
    detect: ({ head, name }) =>
      /^\s*(?:--[^\n]*\n\s*)*INSERT\s+INTO\s+(objects|relationships|elements)\s*\(/i.test(
        head,
      ) ||
      /\.sql$/i.test(name) ||
      (/^(?=[^\n]*\bid\b)(?=[^\n]*\btype\b)(?=[^\n]*\bname\b)[^\n]*[,;\t]/.test(
        head,
      ) &&
        !head.trimStart().startsWith("<"))
        ? 70
        : 0,
    inspect: async ({ request: { input, name } }) => {
      const head = new TextDecoder().decode(input.subarray(0, 4096));
      const { encoded } = await import("../../adapters/src/xml.js");
      const issues: string[] = [];
      const source = { name, assets: {}, issues, xml: "" };
      const { companionFormat, companion, sqlCatalog, visio } =
        await import("../../adapters/src/companions.js");
      const { finishImport } = await import("../../adapters/src/index.js");
      if (
        /^\s*(?:--[^\n]*\n\s*)*INSERT\s+INTO\s+(objects|relationships|elements)\s*\(/i.test(
          head,
        ) ||
        /\.sql$/i.test(name)
      ) {
        issues.push(
          "Only literal inventory INSERT records are extracted. Other SQL is ignored.",
        );
        return {
          kind: "model",
          result: finishImport(sqlCatalog(new TextDecoder().decode(input)), {
            ...source,
            format: "catalog",
            archive: encoded(input),
          }),
        };
      }
      const { readInventory } = await import("../../adapters/src/inventory.js");
      return {
        kind: "model",
        result: finishImport(readInventory(input), {
          ...source,
          format: "catalog",
          archive: encoded(input),
        }),
      };
    },
  },
  sparx: {
    detect: ({ head }) => (head.startsWith("SQLite format 3\0") ? 90 : 0),
    inspect: async ({ request, runtime, processOperation, files }) => {
      const { input, name } = request;
      const head = new TextDecoder().decode(input.subarray(0, 4096));
      const { encoded } = await import("../../adapters/src/xml.js");
      const issues: string[] = [];
      const source = { name, assets: {}, issues, xml: "" };
      if (head.startsWith("SQLite format 3\0")) {
        const { sparxDatabase } = await import("../../adapters/src/sparx.js");
        const { finishImport } = await import("../../adapters/src/index.js");
        const connectors: NonNullable<ImportResult["connectors"]> = [];
        const model = await sparxDatabase(
          input,
          issues,
          runtime.sqliteWasm,
          connectors,
        );
        const result = {
          ...finishImport(model, {
            ...source,
            format: "qea",
            archive: encoded(input),
          }),
          connectors,
        };
        return {
          kind: "model",
          result: await mapped(result, request.connectors),
        };
      }
      return xmlModel({ request, runtime, processOperation, files });
    },
  },
  visio: {
    detect: ({ entries }) => (entries.has("visio/document.xml") ? 90 : 0),
    inspect: async ({ request: { input, name }, files }) => {
      const { encoded } = await import("../../adapters/src/xml.js");
      const issues: string[] = [];
      const source = { name, assets: {}, issues, xml: "" };
      const { companionFormat, companion, sqlCatalog, visio } =
        await import("../../adapters/src/companions.js");
      const { finishImport } = await import("../../adapters/src/index.js");
      issues.push(
        "Visio geometry is approximate. Review shape types, positions and connectors before using this diagram.",
      );
      return {
        kind: "model",
        result: finishImport(visio(files), {
          ...source,
          format: "visio",
          archive: encoded(input),
        }),
      };
    },
  },
  leanix: {
    detect: ({ entries }) => (entries.has("xl/workbook.xml") ? 90 : 0),
    inspect: async ({ request, runtime, files }) => {
      const { input, name } = request;
      const { encoded } = await import("../../adapters/src/xml.js");
      const issues: string[] = [];
      const source = { name, assets: {}, issues, xml: "" };
      const { readWorkbook, convertWorkbook } =
        await import("../../adapters/src/leanix.js");
      const book = readWorkbook(files);
      if (!request.mapping)
        return {
          kind: "mapping",
          mapping: book.mapping,
          rows: book.rows.length,
        };
      const m = convertWorkbook(book, request.mapping, issues);
      if (request.mapping.overview) {
        if (!runtime.layoutEngine) throw Error("Layout engine unavailable.");
        m.views[0] = await layoutView(m.views[0], runtime.layoutEngine());
      }
      const { finishImport } = await import("../../adapters/src/index.js");
      return {
        kind: "model",
        result: finishImport(m, {
          ...source,
          format: "leanix",
          archive: encoded(input),
        }),
      };
    },
  },
};
const readers = registry<ImportContext, Review>(
  manifests.map((manifest) => ({
    manifest,
    ...(handlers[manifest.id] ??
      extensions.find((p) => p.manifest.id === manifest.id)),
  })),
);
export async function reviewImport(
  request: Extract<ProcessingRequest, { type: "review" }>,
  runtime: ProcessingRuntime,
  processOperation: typeof Process,
): Promise<Review> {
  const { input, name } = request;
  const head = new TextDecoder().decode(input.subarray(0, 4096));
  const { detect } = await import("../../adapters/src/detect.js");
  const { MAX, extract } = await import("../../adapters/src/archive.js");

  if (input.length > MAX && !/<MM_Document\b/.test(head))
    throw Error("Choose a file up to 20 MB.");
  if (input[0] === 208 && input[1] === 207)
    throw Error(
      "For Access projects, export Sparx native XML or ArchiMate Exchange XML.",
    );

  const zip = input[0] === 80 && input[1] === 75;
  const files = zip ? extract(input) : {};
  let choices = readers.detect(name, input, new Set(Object.keys(files)));
  if (!choices.length) {
    if (zip) {
      const native = Object.values(files).some((data) =>
        /<MM_Document\b/.test(new TextDecoder().decode(data.subarray(0, 4096))),
      );
      choices = [native ? "native" : "archi"];
    } else {
      const { companionFormat } =
        await import("../../adapters/src/companions.js");
      choices = [
        companionFormat(input)
          ? "attachments"
          : detect(new TextDecoder().decode(input)),
      ];
    }
  }
  if (choices.length > 1 && !request.formatId)
    return { kind: "choice", choices };
  const id = request.formatId ?? choices[0];
  if (!choices.includes(id)) throw Error("Invalid format selection.");
  const review = await readers.inspect(id, {
    request,
    runtime,
    processOperation,
    files,
  });
  if (review.kind === "model" && id !== "json")
    review.result.model = readProject(review.result.model);
  return review;
}
async function mapped(result: ImportResult, edits: ImportResult["connectors"]) {
  if (!edits || !result.connectors) return result;
  const { mapConnectors } = await import("../../adapters/src/sparx.js");
  const { finishImport } = await import("../../adapters/src/index.js");
  const choices = new Map(edits.map((c) => [c.id, c]));
  for (const c of result.connectors) {
    const choice = choices.get(c.id);
    if (choice) {
      c.type = choice.type;
      c.reversed = choice.reversed;
    }
  }
  mapConnectors(result.model, result.connectors);
  const source = result.model.source!;
  const count = result.connectors.filter((c) => c.type).length;
  const issues = [
    "Mapped " +
      count +
      " additional connectors. Unmapped visible links remain annotations.",
  ];
  return {
    ...finishImport(result.model, { ...source, issues }),
    connectors: result.connectors,
  };
}
