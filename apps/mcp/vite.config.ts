import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import { resolve } from "node:path";
export default defineConfig({
  root: resolve("apps/mcp"),
  envDir: false,
  plugins: [
    vue(),
    {
      name: "inline-mcp-app",
      enforce: "post",
      generateBundle(_options, bundle) {
        const html = bundle["index.html"];
        if (!html || html.type !== "asset") return;
        let source = String(html.source);
        for (const [name, item] of Object.entries(bundle)) {
          if (item.type === "chunk") {
            source = source.replace(
              /<script type="module"[^>]*src="[^"]+"[^>]*><\/script>/,
              () =>
                `<script type="module">${item.code.replace(/<\/script/gi, "<\\/script")}</script>`,
            );
            delete bundle[name];
          } else if (name.endsWith(".css")) {
            source = source.replace(
              /<link rel="stylesheet"[^>]*>/,
              () => `<style>${item.source}</style>`,
            );
            delete bundle[name];
          }
        }
        html.source = source;
      },
    },
  ],
  build: {
    outDir: resolve("dist/mcp"),
    emptyOutDir: true,
    cssCodeSplit: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});
