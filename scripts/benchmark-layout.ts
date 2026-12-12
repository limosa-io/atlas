import { createRequire } from "node:module";
import type { ELK } from "elkjs/lib/elk-api.js";
import { layoutView } from "../packages/core/src/layout.js";
import { initializeRouter, routeView } from "../packages/core/src/router.js";
import { countRouteCrossings } from "../packages/core/src/crossing-reduction.js";
import { denseFixture } from "../fixtures/crossings.js";
import {
  examples,
  instantiateExample,
} from "../packages/examples/src/index.js";
await initializeRouter();
const Elk = createRequire(import.meta.url)(
  "elkjs/lib/elk.bundled.js",
) as new () => ELK;
const engine = new Elk();
const baseline = process.argv.includes("--baseline");
for (const models of [
  examples.map((e) => instantiateExample(e.id)),
  Array.from({ length: 12 }, (_, i) => denseFixture(10 + i)),
]) {
  for (const strategy of ["flow", "grid", "archimate"] as const) {
    let red = 0,
      cross = 0,
      bends = 0,
      views = 0,
      ms = performance.now();
    for (const m of models)
      for (const v of m.views) {
        const a = await layoutView(
          v,
          engine,
          "RIGHT",
          undefined,
          strategy,
          m.elements,
          true,
          baseline ? undefined : routeView,
        );
        const paths = routeView(a).connections;
        const conflicts = paths.filter((c) => c.routing?.status === "conflict");
        if (conflicts.length && process.env.DETAIL)
          console.log(
            strategy,
            m.name,
            v.id,
            conflicts.length,
            conflicts[0].routing?.message,
          );
        red += conflicts.length;
        cross += countRouteCrossings(
          paths.map((c) => c.routing?.resolved ?? []),
        );
        bends += paths.reduce(
          (sum, c) => sum + Math.max(0, (c.routing?.resolved?.length ?? 0) - 2),
          0,
        );
        views++;
      }
    console.log({
      baseline,
      strategy,
      views,
      red,
      cross,
      bends,
      ms: Math.round(performance.now() - ms),
    });
  }
}
