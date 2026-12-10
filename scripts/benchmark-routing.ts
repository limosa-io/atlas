import { cpus } from "node:os";
import { writeFileSync } from "node:fs";
import { initializeRouter, routeView } from "../packages/core/src/router.js";
import { emptyModel, type View } from "../packages/core/src/model.js";
await initializeRouter();
const results = [];
for (const count of [50, 300, 1000]) {
  const view: View = emptyModel().views[0];
  const columns = 20;
  for (let i = 0; i < count; i++)
    view.nodes.push({
      id: `n${i}`,
      kind: "element",
      x: (i % columns) * 200,
      y: Math.floor(i / columns) * 140,
      width: 100,
      height: 70,
      style: {},
    });
  for (let i = 0; i < count; i++)
    for (const target of [i % columns < columns - 1 ? i + 1 : -1, i + columns])
      if (target >= 0 && target < count)
        view.connections.push({
          id: `c${i}-${target}`,
          relationshipId: "r",
          source: `n${i}`,
          target: `n${target}`,
          bendpoints: [],
          style: {},
        });
  const start = performance.now(),
    routed = routeView(view),
    full = performance.now() - start;
  const times = [];
  for (let i = 0; i < 5; i++) {
    const changed = structuredClone(routed);
    changed.nodes[Math.floor(count / 2)].x += 20 + i;
    const t = performance.now();
    routeView(changed);
    times.push(performance.now() - t);
  }
  results.push({
    nodes: count,
    edges: view.connections.length,
    fullMs: Math.round(full),
    affectedMs: times.map(Math.round),
    conflicts: routed.connections.filter(
      (c) => c.routing?.status === "conflict",
    ).length,
  });
  console.log(results.at(-1));
}
writeFileSync(
  "docs/routing-benchmark.json",
  JSON.stringify(
    {
      runtime: process.version,
      cpu: cpus()[0]?.model,
      engine: "libavoid-js 0.5.0",
      environment: "Node.js, not browser; five warm movement runs",
      results,
    },
    null,
    2,
  ) + "\n",
);
