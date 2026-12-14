import sqliteWasm from "sql.js/dist/sql-wasm-browser.wasm?url";
import wasm from "../../../node_modules/libavoid-js/dist/libavoid.wasm?url";
import ELK from "elkjs/lib/elk-api.js";
import ElkWorker from "elkjs/lib/elk-worker.min.js?worker";
import {
  processOperation,
  type ProcessingRequest,
} from "../../../packages/processing/src/index.js";

// ELK needs a real Vite-managed worker when called inside another worker.
let layoutEngine: InstanceType<typeof ELK> | undefined;
self.onmessage = async ({
  data,
}: MessageEvent<ProcessingRequest & { id: number }>) => {
  try {
    const result = await processOperation(data, {
      sqliteWasm,
      layoutEngine: () =>
        (layoutEngine ??= new ELK({ workerFactory: () => new ElkWorker() })),
      routeLayout: async (view) => {
        const { initializeRouter, routeView } =
          await import("../../../packages/core/src/router.js");
        await initializeRouter(wasm);
        return routeView(view);
      },
      importValidation: {
        success: "Exchange XML passed the pinned XSD validation.",
        failurePrefix: "Exchange XSD validation: ",
      },
    });
    self.postMessage({ id: data.id, result });
  } catch (error) {
    self.postMessage({ id: data.id, error: (error as Error).message });
  }
};
