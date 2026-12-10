import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { resolve } from "node:path";
export default defineConfig({
  root: resolve("apps/web"),
  envDir: false,
  plugins: [vue()],
  worker: { format: "es" },
  optimizeDeps: { exclude: ["libxml2-wasm", "libavoid-js"] },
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
