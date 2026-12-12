import {
  initializeRouter,
  routeModel,
  routeView,
} from "../../../packages/core/src/router.js";
// Keep the WASM replaceable and separately deployed (LGPL); Vite emits this asset.
import wasm from "../../../node_modules/libavoid-js/dist/libavoid.wasm?url";
self.onmessage = async ({ data }) => {
  try {
    await initializeRouter(wasm);
    if (data.warmup) {
      self.postMessage({ id: data.id });
      return;
    }
    self.postMessage({
      id: data.id,
      result: data.view ? routeView(data.view) : routeModel(data.model),
    });
  } catch (e) {
    self.postMessage({ id: data.id, error: (e as Error).message });
  }
};
