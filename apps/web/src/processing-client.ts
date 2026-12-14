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
    data.type === "inventoryRead" ||
      data.type === "import" ||
      data.type === "review"
      ? { ...data, input: data.input }
      : plain(data),
    data.type === "layout" ? 15000 : 30000,
    data.type === "layout"
      ? "Layout exceeded 15 seconds. The view is unchanged; try a smaller selection."
      : "Operation timed out. The current model is unchanged.",
    data.type === "review",
  );
}
export const disposeProcessing = client.dispose;
