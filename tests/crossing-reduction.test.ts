import { instantiateExample } from "../packages/examples/src/index.js";
import { beforeAll, expect, it } from "vitest";
import {
  automaticCrossingFixture,
  crossingFixture,
  sharedSideFixture,
  sharedRunsFixture,
  tightRunsFixture,
  crowdedRequirementFixture,
  mixedTurnsFixture,
} from "../fixtures/crossings.js";
import {
  countRouteCrossings,
  reduceCrossings,
} from "../packages/core/src/crossing-reduction.js";
import { initializeRouter, routeView } from "../packages/core/src/router.js";
import {
  attachmentPoint,
  connectionPath,
  crosses,
} from "../packages/core/src/routing-geometry.js";
import {
  editedRoute,
  moveSegment,
  routeEditIssue,
} from "../packages/core/src/route-editing.js";
import { crossingGaps } from "../packages/diagram/src/crossings.js";
import type { View } from "../packages/core/src/model.js";

beforeAll(() => initializeRouter());

function crossings(view: View) {
  return [
    ...crossingGaps(
      view.connections.map((c) => ({ id: c.id, points: c.routing!.resolved! })),
    ).values(),
  ].flat().length;
}

it("moves automatic endpoints to eliminate a crossing and keeps the new path editable", () => {
  const view = automaticCrossingFixture().views[0];
  const result = routeView(view);
  const [edge, vertical] = result.connections;
  const path = edge.routing!.resolved!;
  expect(crossings(result)).toBe(0);
  expect(vertical.routing!.resolved).toHaveLength(2);
  expect(edge.routing!.source).toBeUndefined();
  expect(edge.routing!.target).toBeUndefined();
  expect(attachmentPoint(result, edge, "source")).toMatchObject(path[0]);
  expect(attachmentPoint(result, edge, "target")).toMatchObject(path.at(-1)!);
  expect(path[0].y).not.toBe(240);
  expect(edge.bendpoints).toEqual(path.slice(1, -1));
  expect(routeView(result)).toEqual(result);
  const shifted = moveSegment(path, 1, { x: 300, y: path[1].y - 20 });
  expect(routeEditIssue(result, edge, shifted)).toBeUndefined();
  edge.routing = editedRoute(result, edge, shifted);
  expect(routeView(result).connections[0].routing!.resolved).toEqual(shifted);
});

it("routes around a manual connector while keeping the named port and explicit side", () => {
  const view = crossingFixture().views[0];
  expect(crossings(view)).toBe(1);
  view.nodes[0].ports = [
    { id: "out", name: "out", side: "right", offset: 0.5 },
  ];
  view.connections[0].routing = {
    mode: "automatic",
    style: "orthogonal",
    points: [],
    source: { mode: "port", portId: "out" },
    target: { mode: "side", side: "left" },
  };
  const result = routeView(view);
  expect(crossings(result)).toBe(0);
  const path = result.connections[0].routing!.resolved!;
  expect(path[0]).toMatchObject({ x: 100, y: 240 });
  expect(path.at(-1)).toMatchObject({ x: 500, y: 240 });
  expect(result.connections[1].routing!.resolved).toMatchObject(
    view.connections[1].routing!.resolved!,
  );
});

it("leaves a direct path alone when the crossing disappears", () => {
  const result = routeView(automaticCrossingFixture().views[0]);
  result.connections.pop();
  expect(routeView(result).connections[0].routing!.resolved).toMatchObject([
    { x: 100, y: 240 },
    { x: 500, y: 240 },
  ]);
});

it.each(["chosen", "automatic"])(
  "untangles parallel turns at a shared box with %s sides",
  (mode) => {
    const view = sharedSideFixture().views[0];
    if (mode === "automatic") {
      Object.assign(view.nodes[2], { x: 720, width: 100, height: 400 });
      for (const c of view.connections) c.routing = undefined;
    }
    const routed = routeView(view);
    expect(crossings(routed)).toBe(0);
    for (const edge of routed.connections) {
      const path = edge.routing!.resolved!;
      expect(path).toHaveLength(3);
      expect(attachmentPoint(routed, edge, "source")).toEqual({
        ...path[0],
        side: "bottom",
      });
      expect(attachmentPoint(routed, edge, "target")).toEqual({
        ...path[2],
        side: "left",
      });
      expect(routeEditIssue(routed, edge, path)).toBeUndefined();
    }
    const heights = routed.connections.map((c) => c.routing!.resolved![2].y);
    expect(new Set(heights).size).toBe(4);
    expect(heights[3]).toBe(Math.min(...heights));
    expect(routeView(routed)).toEqual(routed);
  },
);

it("orders a return route with incoming turns despite tight lanes at its far end", () => {
  const result = routeView(mixedTurnsFixture().views[0]);
  expect(crossings(result)).toBe(0);
  const incoming = result.connections.slice(0, 4);
  for (const edge of incoming) expect(edge.routing!.resolved).toHaveLength(3);
  const outgoing = result.connections[4].routing!.resolved!;
  expect(outgoing[0].x).toBe(648);
  expect(
    new Set([
      ...incoming.map((edge) => edge.routing!.resolved!.at(-1)!.y),
      outgoing[0].y,
    ]).size,
  ).toBe(5);
  expect(routeView(result)).toEqual(result);
});

it("swaps just the two upper slots when the dashed line runs left of the outcome", () => {
  const view = routeView(mixedTurnsFixture().views[0]);
  view.connections = view.connections.slice(0, 5);
  const [near, back] = view.connections.slice(3);
  near.routing!.resolved = [
    { x: 564, y: 488 },
    { x: 564, y: 810 },
    { x: 648, y: 810 },
  ];
  back.routing!.resolved = [
    { x: 648, y: 797 },
    { x: 436, y: 797 },
    { x: 436, y: 119 },
    { x: 486, y: 119 },
  ];
  const parallel = structuredClone(view.connections.slice(0, 3));
  expect(crossings(view)).toBe(1);
  reduceCrossings(view);
  expect(crossings(view)).toBe(0);
  expect(near.routing!.resolved!.at(-1)).toEqual({ x: 648, y: 797 });
  expect(back.routing!.resolved![0]).toEqual({ x: 648, y: 810 });
  expect(view.connections.slice(0, 3)).toEqual(parallel);
});

it("moves a neighbouring route to clear the Cloud migration overview", () => {
  const view = instantiateExample("cloud-migration").views[0];
  const result = routeView(view);
  expect(crossings(result)).toBe(0);
  expect(result.nodes).toEqual(view.nodes);
  for (const c of result.connections) {
    expect(c.routing!.status).toBe("ok");
    expect(routeEditIssue(result, c, c.routing!.resolved!)).toBeUndefined();
  }
  const intoTarget = result.connections.filter(
    (c) => c.target === "overview-target",
  );
  expect(intoTarget).toHaveLength(2);
  const endpoints = intoTarget.map((c) => c.routing!.resolved!.at(-1)!);
  expect(
    Math.hypot(
      endpoints[0].x - endpoints[1].x,
      endpoints[0].y - endpoints[1].y,
    ),
  ).toBeGreaterThanOrEqual(24);
  expect(routeView(result)).toEqual(result);
});

it.each([7, 8] as const)(
  "untangles %i turns even with a tight crossing or compressed slots",
  (count) => {
    const result = routeView(crowdedRequirementFixture(count).views[0]);
    const paths = result.connections.map((c) => c.routing!.resolved!);
    expect(countRouteCrossings(paths)).toBeLessThanOrEqual(1);
    const legs = result.connections.slice(0, count).map((c) => {
      const path = c.routing!.resolved!;
      const [attachment, bend] =
        c.source === "requirement" ? path : path.slice().reverse();
      expect(attachment.x).toBe(184);
      expect(bend.y).toBe(attachment.y);
      expect(attachment.x - bend.x).toBeGreaterThanOrEqual(32);
      return [attachment, bend];
    });
    // From top to bottom the first six incoming legs must turn at
    // increasing distance from the left edge, with no inversions.
    const turns = legs
      .slice(0, 6)
      .sort(([a], [b]) => a.y - b.y)
      .map(([, bend]) => bend.x);
    expect(turns).toEqual([...turns].sort((a, b) => b - a));
    expect(new Set(legs.map(([a]) => a.y)).size).toBe(count);
    expect(routeView(result)).toEqual(result);
  },
);

it.each([1, 2])("separates shared runs in crowded view %i", (seed) => {
  const view = sharedRunsFixture(seed).views[0];
  const result = routeView(view);
  expect(result.nodes).toEqual(view.nodes);
  for (const [index, edge] of result.connections.entries()) {
    const path = edge.routing!.resolved!;
    expect(edge.routing!.status).toBe("ok");
    expect(routeEditIssue(result, edge, path)).toBeUndefined();
    expect(edge.bendpoints).toEqual(path.slice(1, -1));
    for (const other of result.connections.slice(0, index)) {
      const points = other.routing!.resolved!;
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1],
          b = path[i];
        const axis = a.x === b.x ? "x" : "y";
        const along = axis === "x" ? "y" : "x";
        for (let j = 1; j < points.length; j++) {
          const c = points[j - 1],
            d = points[j];
          if (a[axis] !== c[axis] || a[axis] !== d[axis]) continue;
          const start = Math.max(
            Math.min(a[along], b[along]),
            Math.min(c[along], d[along]),
          );
          const end = Math.min(
            Math.max(a[along], b[along]),
            Math.max(c[along], d[along]),
          );
          expect(end, edge.id + " overlaps " + other.id).toBeLessThanOrEqual(
            start,
          );
        }
      }
    }
  }
  expect(routeView(result)).toEqual(result);
});

it("slides a straight automatic line away from a manual line", () => {
  const view = crossingFixture().views[0];
  const [manual, automatic] = view.connections;
  automatic.source = manual.source;
  automatic.target = manual.target;
  automatic.routing = {
    mode: "automatic",
    style: "orthogonal",
    status: "ok",
    points: [],
    resolved: structuredClone(manual.routing!.resolved),
  };
  const saved = structuredClone(manual);
  reduceCrossings(view);
  expect(manual).toEqual(saved);
  const [a, b] = automatic.routing.resolved!;
  expect(a.y).toBe(b.y);
  expect(Math.abs(a.y - 240)).toBeGreaterThanOrEqual(8);
});

it.each([false, true])(
  "separates fallback runs in an 18-unit gap (vertical %s)",
  (vertical) => {
    const result = routeView(tightRunsFixture(vertical).views[0]);
    const axis = vertical ? "x" : "y";
    const lanes = result.connections
      .map((edge) => {
        const path = connectionPath(result, edge);
        expect(edge.routing!.status).toBe("conflict");
        expect(edge.routing!.message).toContain("Best-effort");
        expect(edge.routing!.signature).toBeUndefined();
        expect(path).toEqual(edge.routing!.resolved);
        expect(edge.bendpoints).toEqual(path.slice(1, -1));
        expect(path[1][axis]).toEqual(path[2][axis]);
        for (let i = 1; i < path.length; i++)
          expect(
            result.nodes.some((box) => crosses(path[i - 1], path[i], box)),
          ).toBe(false);
        return path[1][axis];
      })
      .sort((a, b) => a - b);
    for (let i = 1; i < lanes.length; i++)
      expect(lanes[i] - lanes[i - 1]).toBeGreaterThanOrEqual(4);
    expect(routeView(result)).toEqual(result);
  },
);
