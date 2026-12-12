import { instantiateExample } from "../packages/examples/src/index.js";
import { beforeAll, expect, it } from "vitest";
import {
  automaticCrossingFixture,
  crossingFixture,
  sharedSideFixture,
  crowdedRequirementFixture,
  mixedTurnsFixture,
} from "../fixtures/crossings.js";
import {
  countRouteCrossings,
  reduceCrossings,
} from "../packages/core/src/crossing-reduction.js";
import { initializeRouter, routeView } from "../packages/core/src/router.js";
import { attachmentPoint } from "../packages/core/src/routing-geometry.js";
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
