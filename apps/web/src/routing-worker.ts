import {
  initializeRouter,
  routeModel,
} from "../../../packages/core/src/router.js";
// Keep the WASM replaceable and separately deployed (LGPL); Vite emits this asset.
import wasm from "../../../node_modules/libavoid-js/dist/libavoid.wasm?url";
self.onmessage = async ({ data }) => {
  try {
    await initializeRouter(wasm);
    self.postMessage({ id: data.id, result: routeModel(data.model) });
  } catch (e) {
    self.postMessage({ id: data.id, error: (e as Error).message });
  }
};
