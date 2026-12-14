import type {
  exportFile,
  exportZip,
  importFile,
  ImportResult,
} from "../../adapters/src/index.js";
import { applyCommands, type Command } from "../../core/src/commands.js";
import { layoutView, type LayoutStrategy } from "../../core/src/layout.js";
import {
  modelSchema,
  analyze,
  type Model,
  type View,
} from "../../core/src/model.js";

import type { inspectNative } from "../../adapters/src/bizzdesign.js";
import type { ReferenceDocument } from "../../core/src/model.js";
import type { Mapping } from "../../adapters/src/leanix.js";
export type Review =
  | { kind: "mapping"; mapping: Mapping; rows: number }
  | { kind: "native"; inventory: ReturnType<typeof inspectNative> }
  | { kind: "reference"; reference: ReferenceDocument }
  | { kind: "model"; result: ImportResult };
export type ProcessingRequest =
  | { type: "inventoryRead"; input: Uint8Array }
  | { type: "inventoryWrite"; rows: string[][]; excel: boolean }
  | {
      type: "review";
      input: Uint8Array;
      name: string;
      modelId?: string;
      mapping?: Mapping;
      connectors?: ImportResult["connectors"];
    }
  | { type: "migration"; model: Model; acknowledgeLoss: boolean }
  | { type: "import"; input: string | Uint8Array }
  | {
      type: "export";
      model: Model;
      format: "exchange" | "archi";
      acknowledgeLoss?: boolean;
      viewIds?: string[];
    }
  | { type: "zip"; model: Model; acknowledgeLoss?: boolean }
  | {
      type: "analyze";
      model: Model;
      elementId?: string;
      direction?: "incoming" | "outgoing";
    }
  | {
      type: "layout";
      view: View;
      direction?: string;
      ids?: string[];
      strategy?: LayoutStrategy;
      automaticRouting?: boolean;
      preservePoints?: boolean;
      elements?: Model["elements"];
    }
  | { type: "routeCommands"; model: Model; commands: Command[] }
  | { type: "route"; model: Model };
export interface ProcessingResults {
  inventoryRead: Model;
  inventoryWrite: Uint8Array;
  review: Review;
  migration: Uint8Array;
  import: ImportResult;
  export: ReturnType<typeof exportFile>;
  zip: Uint8Array;
  analyze: ReturnType<typeof analyze>;
  layout: View;
  routeCommands: Model;
  route: Model;
}
export type ProcessingResult<T extends ProcessingRequest> =
  ProcessingResults[T["type"]];
export interface ProcessingRuntime {
  sqliteWasm?: string;
  layoutEngine?: () => Parameters<typeof layoutView>[1];
  routeLayout?: (view: View) => Promise<View>;
  route?: (model: Model) => Promise<Model>;
  importValidation?: { success?: string; failurePrefix: string };
}
export function processOperation<T extends ProcessingRequest>(
  request: T,
  runtime?: ProcessingRuntime,
): Promise<ProcessingResult<T>>;
export async function processOperation(
  request: ProcessingRequest,
  runtime: ProcessingRuntime = {},
): Promise<ProcessingResults[keyof ProcessingResults]> {
  switch (request.type) {
    case "inventoryRead":
      return (await import("../../adapters/src/inventory.js")).readInventory(
        request.input,
      );
    case "inventoryWrite":
      return (await import("../../adapters/src/inventory.js")).inventoryFile(
        request.rows,
        request.excel,
      );
    case "review": {
      const { input, name } = request;
      const head = new TextDecoder().decode(input.subarray(0, 4096));
      const { readReference, detect } =
        await import("../../adapters/src/detect.js");
      const { MAX, extract } = await import("../../adapters/src/archive.js");
      const { encoded } = await import("../../adapters/src/xml.js");
      const issues: string[] = [];
      const source = { name, assets: {}, issues, xml: "" };
      if (/<MM_Document\b/.test(head)) {
        const { inspectNative, convertNative } =
          await import("../../adapters/src/bizzdesign.js");
        const inventory = inspectNative(input);
        if (!request.modelId) return { kind: "native", inventory };
        const model = convertNative(inventory, request.modelId, issues);
        if (input.length > MAX)
          issues.push(
            "Keep the original package. It exceeds the 20 MB recovery limit.",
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
        });
        result.selections = inventory.models
          .filter((x) => x.archimate)
          .map((x) => ({ id: x.id, name: x.name || x.type }));
        return { kind: "model", result };
      }
      if (input.length > MAX) throw Error("Choose a file up to 20 MB.");
      if (head.trimStart().startsWith("{")) {
        const model = modelSchema.parse(
          JSON.parse(new TextDecoder().decode(input)),
        );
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
            issues: [
              "Editor JSON preserves presentation and routing settings.",
            ],
            diagnostics: [],
          },
        };
      }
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
      if (input[0] === 208 && input[1] === 207)
        throw Error(
          "For Access projects, export Sparx native XML or ArchiMate Exchange XML.",
        );
      if (input[0] === 80 && input[1] === 75) {
        const files = extract(input);
        if (files["xl/workbook.xml"]) {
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
            if (!runtime.layoutEngine)
              throw Error("Layout engine unavailable.");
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
        }
      }
      if (
        input[0] === 137 ||
        (!(input[0] === 80 && input[1] === 75) &&
          ["svg", "bpmn"].includes(detect(new TextDecoder().decode(input))))
      )
        return { kind: "reference", reference: readReference(input, name) };
      const result = await processOperation({ type: "import", input }, runtime);
      if (result.provenance) result.provenance.name = name;
      if (result.model.source) {
        result.model.source.name = name;
        if (result.format === "sparx" && !result.model.source.archive)
          result.model.source.archive = encoded(input);
      }
      return {
        kind: "model",
        result: await mapped(result, request.connectors),
      };
    }
    case "migration": {
      const { packMigration } = await import("../../adapters/src/archive.js");
      const { xml } = await processOperation(
        {
          type: "export",
          model: request.model,
          format: "exchange",
          acknowledgeLoss: request.acknowledgeLoss,
        },
        runtime,
      );
      return packMigration(xml, request.model);
    }
    case "import": {
      const { importFile } = await import("../../adapters/src/index.js");
      const result = importFile(request.input);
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
      return result;
    }
    case "export": {
      const { exportFile } = await import("../../adapters/src/index.js");
      const result = exportFile(
        request.model,
        request.format,
        request.acknowledgeLoss,
        request.viewIds,
      );
      if (request.format === "exchange") {
        const { validateExchange } =
          await import("../../adapters/src/validate.js");
        await validateExchange(result.xml);
      }
      return result;
    }
    case "zip": {
      const { exportZip } = await import("../../adapters/src/index.js");
      return exportZip(request.model, request.acknowledgeLoss);
    }
    case "analyze":
      return analyze(request.model, request.elementId, request.direction);
    case "layout": {
      if (!runtime.layoutEngine)
        throw Error("Layout is unavailable in this runtime.");
      return layoutView(
        request.view,
        runtime.layoutEngine(),
        request.direction,
        request.ids,
        request.strategy,
        request.elements,
        request.automaticRouting,
        runtime.routeLayout,
        request.preservePoints,
      );
    }
    case "routeCommands":
    case "route": {
      if (!runtime.route)
        throw Error("Routing is unavailable in this runtime.");
      return runtime.route(
        request.type === "routeCommands"
          ? applyCommands(request.model, request.commands)
          : request.model,
      );
    }
    default:
      throw Error("Unknown processing operation.");
  }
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
