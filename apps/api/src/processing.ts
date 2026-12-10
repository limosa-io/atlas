import { Worker } from "node:worker_threads";
import type {
  ProcessingRequest,
  ProcessingResult,
} from "../../../packages/processing/src/index.js";
let active = 0;
const queue: Array<() => void> = [];
export async function processModel<T extends ProcessingRequest>(
  data: T,
): Promise<ProcessingResult<T>> {
  if (active >= 2) {
    if (queue.length >= 20)
      throw Object.assign(
        Error("Model processing is busy. Try again shortly."),
        { statusCode: 503 },
      );
    await new Promise<void>((r) => queue.push(r));
  }
  active++;
  return new Promise<ProcessingResult<T>>((resolve, reject) => {
    const compiled = import.meta.url.endsWith(".js");
    const entry = new URL(
      compiled ? "./processing-worker.js" : "./processing-worker.ts",
      import.meta.url,
    );
    const worker = compiled
      ? new Worker(entry, { workerData: data })
      : new Worker(
          `(async()=>{const {tsImport}=await import('tsx/esm/api');await tsImport(${JSON.stringify(entry.href)},${JSON.stringify(import.meta.url)});})()`,
          { eval: true, workerData: data },
        );
    const timer = setTimeout(() => {
      reject(
        Error("Model processing exceeded 30 seconds. Try a smaller model."),
      );
      void worker.terminate();
    }, 30000);
    worker.once("message", (m) => {
      m.error ? reject(Error(m.error)) : resolve(m.result);
      void worker.terminate();
    });
    worker.once("error", reject);
    worker.once("exit", (code) => {
      clearTimeout(timer);
      active--;
      queue.shift()?.();
      if (code !== 0) reject(Error("Model worker exited."));
    });
  });
}
