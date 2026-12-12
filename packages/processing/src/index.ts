import type {
  exportFile,
  exportZip,
  importFile,
  ImportResult,
} from "../../adapters/src/index.js";
import { applyCommands, type Command } from "../../core/src/commands.js";
import { layoutView, type LayoutStrategy } from "../../core/src/layout.js";
import { analyze, type Model, type View } from "../../core/src/model.js";

export type ProcessingRequest =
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
          result.issues.push(messages.failurePrefix + (error as Error).message);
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
