import { createRequire } from "node:module";
import type { ELK } from "elkjs/lib/elk-api.js";
const Elk = createRequire(import.meta.url)(
  "elkjs/lib/elk.bundled.js",
) as new () => ELK;
import { parentPort, workerData } from "node:worker_threads";
import {
  initializeRouter,
  routeModel,
  routeView,
} from "../../../packages/core/src/router.js";
import {
  processOperation,
  type ProcessingRequest,
} from "../../../packages/processing/src/index.js";
try {
  const result = await processOperation(workerData as ProcessingRequest, {
    layoutEngine: () => new Elk(),
    routeLayout: async (view) => {
      await initializeRouter();
      return routeView(view);
    },
    route: async (model) => {
      await initializeRouter();
      return routeModel(model);
    },
  });
  parentPort!.postMessage({ result });
} catch (error) {
  parentPort!.postMessage({ error: (error as Error).message });
}
