import type { Model, View } from "../../../packages/core/src/model.js";
import { plain } from "./snapshot";
import { createWorkerClient } from "./worker-client";
const routingClient = () =>
  createWorkerClient(
    () =>
      new Worker(new URL("./routing-worker.ts", import.meta.url), {
        type: "module",
      }),
  );
const client = routingClient();
// Speculative work must never cancel or delay a committed edit.
const previews = routingClient();
export function prepareRoutePreview() {
  if (previews.hasPending()) return;
  void previews
    .request({ warmup: true }, 10000, "Preview startup timed out", true)
    .catch(() => {}); // The next preview request can retry initialization.
}
export function previewRoutes(view: View) {
  return previews.request<View>({ view }, 10000, "Preview timed out", true);
}
export function routeDiagram(view: View) {
  return client.request<View>(
    { view },
    10000,
    "Diagram routing timed out",
    true,
  );
}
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
