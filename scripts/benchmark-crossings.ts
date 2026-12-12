import { countRouteCrossings } from "../packages/core/src/crossing-reduction.js";
import { initializeRouter, routeView } from "../packages/core/src/router.js";
import { denseFixture } from "../fixtures/crossings.js";
import { type View } from "../packages/core/src/model.js";
import {
  examples,
  instantiateExample,
} from "../packages/examples/src/index.js";
import { crossingGaps } from "../packages/diagram/src/crossings.js";

function measure(group: string, views: View[]) {
  let crossings = 0,
    bridges = 0,
    length = 0,
    bends = 0,
    conflicts = 0,
    ms = 0;
  for (const view of views) {
    const start = performance.now();
    const result = routeView(view);
    ms += performance.now() - start;
    const paths = result.connections.map((c) => ({
      id: c.id,
      points: c.routing?.resolved ?? [],
    }));
    crossings += countRouteCrossings(paths.map((p) => p.points));
    bridges += [...crossingGaps(paths).values()].flat().length;
    conflicts += result.connections.filter(
      (c) => c.routing?.status === "conflict",
    ).length;
    for (const { points } of paths) {
      bends += Math.max(0, points.length - 2);
      for (let i = 1; i < points.length; i++)
        length += Math.hypot(
          points[i].x - points[i - 1].x,
          points[i].y - points[i - 1].y,
        );
    }
  }
  console.log({
    group,
    views: views.length,
    crossings,
    bridges,
    length: Math.round(length),
    bends,
    conflicts,
    ms: Math.round(ms),
  });
}
await initializeRouter();
measure(
  "catalog",
  examples.flatMap((x) => instantiateExample(x.id).views),
);
measure(
  "dense",
  Array.from({ length: 12 }, (_, i) => denseFixture(10 + i).views[0]),
);
measure(
  "additional",
  Array.from({ length: 30 }, (_, i) => denseFixture(100 + i).views[0]),
);
