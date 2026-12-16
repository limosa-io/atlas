import type {
  ProcessingRequest,
  ProcessingResult,
} from "../../../packages/processing/src/index.js";
import { plain } from "./snapshot";
import { createWorkerClient } from "./worker-client";
const client = createWorkerClient(
  () => new Worker(new URL("./worker.ts", import.meta.url), { type: "module" }),
);
export function work<T extends ProcessingRequest>(
  data: T,
): Promise<ProcessingResult<T>> {
  return client.request(
    data.type === "companion" ||
      data.type === "inventoryRead" ||
      data.type === "import" ||
      data.type === "review"
      ? { ...data, input: data.input }
      : data.type === "nativeExport"
        ? nativeRequest(data)
        : plain(data),
    data.type === "layout"
      ? 15000
      : data.type === "nativeExport" || data.type === "review"
        ? 120000
        : 30000,
    data.type === "layout"
      ? "Layout exceeded 15 seconds. The view is unchanged; try a smaller selection."
      : "Operation timed out. The current model is unchanged.",
    data.type === "review",
  );
}
// XML strings and templates can be much larger than the project. Let
// structured clone handle them directly instead of JSON-encoding them twice.
function nativeRequest(
  data: Extract<ProcessingRequest, { type: "nativeExport" }>,
) {
  const { source, ...content } = data.model;
  const model = plain(content);
  if (!source) return { ...data, model };
  const { xml, ...metadata } = source;
  return { ...data, model: { ...model, source: { ...plain(metadata), xml } } };
}
export const disposeProcessing = client.dispose;
