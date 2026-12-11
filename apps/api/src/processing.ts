import { Worker } from "node:worker_threads";
import type {
  ProcessingRequest,
  ProcessingResult,
} from "../../../packages/processing/src/index.js";
import { processingLimitsSchema } from "./config.js";
import { processingGate } from "./processing-gate.js";
let gate: ReturnType<typeof processingGate> | undefined;
export async function processModel<T extends ProcessingRequest>(
  data: T,
): Promise<ProcessingResult<T>> {
  // Read after dotenv startup, not during module loading. Limits are process-wide.
  if (!gate) {
    const limits = processingLimitsSchema.parse(process.env);
    gate = processingGate(limits.MODEL_WORKERS, limits.MODEL_QUEUE_LIMIT);
  }
  const release = await gate.acquire();
  let worker: Worker | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const compiled = import.meta.url.endsWith(".js");
    const entry = new URL(
      compiled ? "./processing-worker.js" : "./processing-worker.ts",
      import.meta.url,
    );
    worker = compiled
      ? new Worker(entry, { workerData: data })
      : new Worker(
          `(async()=>{const {tsImport}=await import('tsx/esm/api');await tsImport(${JSON.stringify(entry.href)},${JSON.stringify(import.meta.url)});})()`,
          { eval: true, workerData: data },
        );
    return await new Promise<ProcessingResult<T>>((resolve, reject) => {
      timer = setTimeout(
        () =>
          reject(
            Error("Model processing exceeded 30 seconds. Try a smaller model."),
          ),
        30000,
      );
      worker!.once("message", (m) =>
        m.error ? reject(Error(m.error)) : resolve(m.result),
      );
      worker!.once("error", reject);
      worker!.once("exit", () =>
        reject(Error("Model worker exited without a result.")),
      );
    });
  } finally {
    if (timer) clearTimeout(timer);
    // Do not admit another model until the old worker has relinquished memory.
    try {
      await worker?.terminate();
    } finally {
      release();
    }
  }
}
