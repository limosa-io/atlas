import { chromium } from "@playwright/test";
import { writeFile, mkdir } from "node:fs/promises";
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
});
const measurements = [];
try {
  for (const count of process.env.PROFILE ? [300] : [50, 300, 1000]) {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 960 },
    });
    await page.goto("http://localhost:5183");
    await page.waitForSelector(".archi-node");
    const session = await page.context().newCDPSession(page);
    if (process.env.PROFILE) {
      await session.send("Profiler.enable");
      await session.send("Profiler.start");
    }
    const result = await page.evaluate(async (count) => {
      const { useEditor, plain } = await import("/src/store.ts");
      const store = useEditor();
      const columns = Math.ceil(Math.sqrt(count));
      const model = {
        id: "benchmark",
        name: `Dense ${count}`,
        languageVersion: "3.2",
        properties: {},
        folders: [],
        elements: [],
        relationships: [],
        views: [
          {
            id: "v",
            labels: { en: "Dense view" },
            documentation: {},
            viewpoint: "",
            nodes: [],
            connections: [],
          },
        ],
      };
      const v = model.views[0];
      for (let i = 0; i < count; i++) {
        model.elements.push({
          id: `e${i}`,
          type: "ApplicationComponent",
          labels: { en: `Component ${i}` },
          documentation: {},
          properties: {},
        });
        v.nodes.push({
          id: `n${i}`,
          elementId: `e${i}`,
          kind: "element",
          x: (i % columns) * 240,
          y: Math.floor(i / columns) * 140,
          width: 180,
          height: 80,
          style: {},
        });
      }
      for (let i = 0; i < count; i++)
        for (const target of [i + 1, i + columns])
          if (target < count) {
            const id = `r${i}-${target}`;
            model.relationships.push({
              id,
              type: "Association",
              source: `e${i}`,
              target: `e${target}`,
              labels: { en: i % 10 === 0 ? `Dependency ${i}` : "" },
              documentation: {},
              properties: {},
            });
            v.connections.push({
              id: `c${id}`,
              relationshipId: id,
              source: `n${i}`,
              target: `n${target}`,
              bendpoints: [],
              style: {},
            });
          }
      const nextFrame = () =>
        new Promise((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        );
      const start = performance.now();
      store.replace(model);
      await nextFrame();
      const renderMs = performance.now() - start;
      const editStart = performance.now();
      let error;
      try {
        await store.apply([
          {
            type: "putOccurrence",
            viewId: "v",
            node: { ...plain(store.view.nodes[0]), x: 10 },
          },
        ]);
      } catch (e) {
        error = e.message;
      }
      await nextFrame();
      return {
        nodes: count,
        connections: v.connections.length,
        renderMs: Math.round(renderMs),
        editAndRoutingMs: Math.round(performance.now() - editStart),
        error: error ?? null,
        renderedNodes: document.querySelectorAll(".archi-node").length,
      };
    }, count);
    if (process.env.PROFILE) {
      const { profile } = await session.send("Profiler.stop");
      await writeFile("/tmp/archimate-profile.json", JSON.stringify(profile));
    }
    console.log(JSON.stringify(result));
    measurements.push(result);
    await page.close();
  }
  await mkdir("docs", { recursive: true });
  await writeFile(
    "docs/editor-benchmark.json",
    JSON.stringify(
      {
        date: new Date().toISOString(),
        browser: "Chromium, 1440x960, local development server",
        scenario:
          "Dense grid, two outgoing dependencies per node, labels on every tenth source; single geometry command, includes routing and rendering",
        measurements,
      },
      null,
      2,
    ) + "\n",
  );
} finally {
  await browser.close();
}
