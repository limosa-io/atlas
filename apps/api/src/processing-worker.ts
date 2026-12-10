import { parentPort, workerData } from "node:worker_threads";
import {
  initializeRouter,
  routeModel,
} from "../../../packages/core/src/router.js";
import {
  processOperation,
  type ProcessingRequest,
} from "../../../packages/processing/src/index.js";
try {
  const result = await processOperation(workerData as ProcessingRequest, {
    route: async (model) => {
      await initializeRouter();
      return routeModel(model);
    },
  });
  parentPort!.postMessage({ result });
} catch (error) {
  parentPort!.postMessage({ error: (error as Error).message });
}
