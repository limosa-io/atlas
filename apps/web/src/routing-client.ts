import type { Model } from "../../../packages/core/src/model.js";
import { plain } from "./snapshot";
import { createWorkerClient } from "./worker-client";
const client = createWorkerClient(
  () =>
    new Worker(new URL("./routing-worker.ts", import.meta.url), {
      type: "module",
    }),
);
export function cancelRouting() {
  client.cancel("Routing cancelled.");
}
export function routeInWorker(model: Model): Promise<Model> {
  if (client.hasPending()) cancelRouting();
  return client.request(
    { model: plain(model) },
    10000,
    "Routing exceeded 10 seconds. Previous geometry is retained; try routing a smaller view.",
    true,
  );
}
