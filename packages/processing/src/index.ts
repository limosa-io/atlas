import { writers } from "./writers.js";
import type { ExportOptions, Warning } from "../../format-sdk/src/index.js";
import type {
  exportFile,
  exportZip,
  ImportResult,
} from "../../adapters/src/index.js";
import { applyCommands, type Command } from "../../core/src/commands.js";
import { layoutView, type LayoutStrategy } from "../../core/src/layout.js";
import { analyze, type Model, type View } from "../../core/src/model.js";

import type { inspectNative } from "../../adapters/src/bizzdesign.js";
import type { ReferenceDocument } from "../../core/src/model.js";
import type { Mapping } from "../../adapters/src/leanix.js";
export type Review =
  | { kind: "choice"; choices: string[] }
  | { kind: "mapping"; mapping: Mapping; rows: number }
  | { kind: "native"; inventory: ReturnType<typeof inspectNative> }
  | { kind: "reference"; reference: ReferenceDocument }
  | { kind: "model"; result: ImportResult };
import type {
  NativeOptions,
  NativeReview,
} from "../../adapters/src/native-writer.js";
export type ProcessingRequest =
  | { type: "nativeExport"; model: Model; options: NativeOptions }
  | { type: "convert"; format: string; model: Model; options: ExportOptions }
  | { type: "companion"; name: string; input: Uint8Array }
  | { type: "inventoryRead"; input: Uint8Array }
  | { type: "inventoryWrite"; rows: string[][]; excel: boolean }
  | {
      type: "review";
      formatId?: string;
      input: Uint8Array;
      name: string;
      modelId?: string;
      diagramIds?: string[];
      additionalModels?: string[];
      typeMappings?: Record<string, string>;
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
  nativeExport: NativeReview;
  convert: { data: string | Uint8Array; issues: Warning[] };
  companion: ReferenceDocument;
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
    case "nativeExport": {
      let result: NativeReview | undefined;
      await writers.write("native", request.model, {
        native: request.options,
        nativeReview: (r) => (result = r),
      });
      return result!;
    }
    case "convert":
      return writers.write(request.format, request.model, request.options);
    case "companion":
      return (await import("../../adapters/src/companions.js")).companion(
        request.input,
        request.name,
      );
    case "inventoryRead":
      return (await import("../../adapters/src/inventory.js")).readInventory(
        request.input,
      );
    case "inventoryWrite":
      return (await import("../../adapters/src/inventory.js")).inventoryFile(
        request.rows,
        request.excel,
      );
    case "review":
      return (await import("./review.js")).reviewImport(
        request,
        runtime,
        processOperation,
      );
    case "migration":
    case "zip":
      return (
        await writers.write(request.type, request.model, {
          acknowledgeLoss: request.acknowledgeLoss,
        })
      ).data as Uint8Array;
    case "import": {
      const review = await processOperation(
        {
          type: "review",
          input:
            typeof request.input === "string"
              ? new TextEncoder().encode(request.input)
              : request.input,
          name: "",
        },
        runtime,
      );
      if (review.kind !== "model")
        throw Error("This format requires interactive review.");
      return review.result;
    }
    case "export": {
      const issues: string[] = [];
      const { data } = await writers.write(request.format, request.model, {
        acknowledgeLoss: request.acknowledgeLoss,
        viewIds: request.viewIds,
        diagnostics: (list) => issues.push(...list),
      });
      return { xml: data as string, issues };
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
