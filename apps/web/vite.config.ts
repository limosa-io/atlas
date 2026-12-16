import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { resolve } from "node:path";
export default defineConfig({
  root: resolve("apps/web"),
  envDir: false,
  plugins: [vue()],
  worker: {
    format: "es",
    plugins: () => [{
      name: "preserve-dynamic-adapter-exports",
      transform(code, id) {
        // Dynamically called exports must not be specialized to exportZip's
        // static call of exportFile(model, "archi").
        if (id.replaceAll("\\", "/").endsWith("/packages/adapters/src/index.ts"))
          return { code, map: null, moduleSideEffects: "no-treeshake" as const };
      },
    }],
  },
  optimizeDeps: {
    // Avoid reloading an open export when Vite first discovers worker imports.
    include: [
      "papaparse",
      "@xmldom/xmldom",
      "pptxgenjs",
      "elkjs/lib/elk-api.js",
      "saxes",
      "fflate",
      "sql.js",
    ],
    exclude: ["libxml2-wasm", "libavoid-js"],
  },
  server: {
    port: 5183,
    strictPort: true,
    proxy: {
      "/api": "http://localhost:3001",
      "/mcp": "http://localhost:3001",
      "/.well-known": "http://localhost:3001",
      "/oauth": "http://localhost:3001",
    },
  },
  build: { target: "esnext", outDir: resolve("dist/web"), emptyOutDir: true },
});
