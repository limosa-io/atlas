import { denseFixture } from "../fixtures/crossings.js";
import { initializeRouter, routeView } from "../packages/core/src/router.js";
import { expect, it } from "vitest";
import ELK from "elkjs/lib/elk.bundled.js";
import { layoutView } from "../packages/core/src/layout.js";
import { sampleModel } from "../packages/core/src/sample.js";
import { processOperation } from "../packages/processing/src/index.js";
const engine = new ELK();
it("places layer bands independently of relationship direction and preserves identity", async () => {
  const model = sampleModel();
  const types = [
    "Capability",
    "BusinessActor",
    "ApplicationComponent",
    "Node",
    "Equipment",
    "Goal",
    "WorkPackage",
    "Location",
    "Unknown",
  ];
  model.elements.forEach((e, i) => (e.type = types[i]));
  const input = structuredClone(model.views[0]);
  const view = await processOperation(
    {
      type: "layout",
      view: input,
      strategy: "archimate",
      elements: model.elements,
    },
    { layoutEngine: () => engine },
  );
  const n = view.nodes;
  expect(n[0].y).toBeLessThan(n[1].y);
  expect(n[1].y).toBeLessThan(n[2].y);
  expect(n[2].y).toBeLessThan(n[3].y);
  expect(n[3].y).toBe(n[4].y);
  expect(n[6].y).toBeGreaterThan(n[3].y);
  expect(n[7].y).toBeGreaterThan(n[6].y);
  expect(n[5].x).toBeGreaterThan(
    Math.max(...n.filter((_, i) => i !== 5).map((n) => n.x + n.width)),
  );
  expect(n.map((n) => [n.id, n.elementId])).toEqual(
    input.nodes.map((n) => [n.id, n.elementId]),
  );
  expect(model.views[0]).toEqual(input);
  expect(view.connections).toEqual(input.connections);
});
it("keeps locked and unselected siblings fixed and resizes nested containers", async () => {
  const m = sampleModel(),
    v = m.views[0];
  v.nodes[0].locked = true;
  v.nodes[2].parentId = v.nodes[1].id;
  v.nodes[3].parentId = v.nodes[1].id;
  const result = await layoutView(
    v,
    engine,
    "RIGHT",
    [v.nodes[0].id, v.nodes[1].id],
    "archimate",
    m.elements,
  );
  expect(result.nodes[0]).toEqual(v.nodes[0]);
  expect(result.nodes.slice(4)).toEqual(v.nodes.slice(4));
  expect(result.nodes[2].parentId).toBe(v.nodes[1].id);
  expect(result.nodes[1].height).toBeGreaterThan(
    result.nodes[3].y + result.nodes[3].height,
  );
});
it("grid accommodates differently sized nodes and flow supports both directions", async () => {
  const m = sampleModel(),
    v = m.views[0];
  v.nodes[0].width = 500;
  v.nodes[1].height = 300;
  const grid = await layoutView(v, engine, "RIGHT", undefined, "grid");
  expect(grid.nodes[1].x).toBeGreaterThan(grid.nodes[0].x + 500);
  expect(grid.nodes[3].y).toBeGreaterThan(grid.nodes[1].y + 300);
  const horizontal = await layoutView(v, engine, "RIGHT");
  const vertical = await layoutView(v, engine, "DOWN");
  expect(horizontal.nodes.map((n) => [n.x, n.y])).not.toEqual(
    vertical.nodes.map((n) => [n.x, n.y]),
  );
});
it("optionally resets all connection routing without mutating the source", async () => {
  const model = sampleModel();
  const view = model.views[0];
  view.connections[0].routing = {
    mode: "guided",
    style: "polyline",
    points: [{ id: "pin", x: 100, y: 120 }],
    source: { mode: "side", side: "right" },
    target: { mode: "port", portId: "in" },
    label: { t: 0.4, dx: 4, dy: 8 },
    containerPolicy: "avoid",
    resolved: [
      { x: 1, y: 2 },
      { x: 3, y: 4 },
    ],
    signature: "old",
    status: "conflict",
    message: "old",
  };
  view.connections[1].routing = {
    mode: "manual",
    style: "orthogonal",
    points: [{ id: "bend", x: 20, y: 30 }],
  };
  view.connections[2].routing = undefined;
  view.connections[2].bendpoints = [{ x: 40, y: 60 }];
  const before = structuredClone(view);
  const preserved = await processOperation(
    { type: "layout", view, strategy: "grid" },
    { layoutEngine: () => engine },
  );
  expect(preserved.connections[0].routing).toMatchObject({
    source: before.connections[0].routing!.source,
    target: before.connections[0].routing!.target,
  });
  expect(preserved.connections[0].routing?.mode).toBe("guided");
  expect(preserved.connections[0].routing?.style).toBe("polyline");
  expect(preserved.connections[0].routing?.points).toEqual(
    before.connections[0].routing?.points,
  );
  expect(preserved.connections.slice(1)).toEqual(before.connections.slice(1));
  const kept = await processOperation(
    {
      type: "layout",
      view,
      strategy: "grid",
      automaticRouting: true,
      preservePoints: true,
    },
    { layoutEngine: () => engine },
  );
  for (const [i, edge] of kept.connections.slice(0, 2).entries()) {
    const original = before.connections[i].routing!;
    expect(edge.routing).toMatchObject({
      mode: original.mode,
      style: original.style,
      points: original.points,
      source: { mode: "auto" },
      target: { mode: "auto" },
    });
    expect(edge.routing?.resolved).toBeUndefined();
    expect(edge.routing?.signature).toBeUndefined();
  }
  expect(kept.connections[2].routing).toMatchObject({
    mode: "manual",
    points: [{ x: 40, y: 60 }],
  });
  const reset = await processOperation(
    { type: "layout", view, strategy: "grid", automaticRouting: true },
    { layoutEngine: () => engine },
  );
  expect(reset.connections.map((c) => c.id)).toEqual(
    before.connections.map((c) => c.id),
  );
  for (const c of reset.connections) {
    expect(c.routing?.mode).toBe("automatic");
    expect(c.routing?.style).toBe("orthogonal");
    expect(c.routing?.source).toEqual({ mode: "auto" });
    expect(c.routing?.target).toEqual({ mode: "auto" });
    expect(c.routing?.points).toEqual([]);
    expect(c.bendpoints).toEqual([]);
    expect(c.routing?.resolved).toBeUndefined();
    expect(c.routing?.signature).toBeUndefined();
    expect(c.routing?.status).toBeUndefined();
  }
  expect(reset.connections[0].routing).toMatchObject({
    style: "orthogonal",
    label: before.connections[0].routing!.label,
    containerPolicy: "avoid",
  });
  expect(view).toEqual(before);
});

it.each([12, 14, 18])(
  "avoids fallback routes on dense layer layout %i",
  async (seed) => {
    await initializeRouter();
    const model = denseFixture(seed);
    const request = {
      type: "layout",
      strategy: "archimate",
      view: model.views[0],
      elements: model.elements,
      automaticRouting: true,
    } as const;
    const before = structuredClone(request.view);
    const view = await processOperation(request, {
      layoutEngine: () => engine,
      routeLayout: async (v) => routeView(v),
    });
    expect(
      routeView(view).connections.every((c) => c.routing?.status === "ok"),
    ).toBe(true);
    expect(view.nodes.map((n) => n.id)).toEqual(before.nodes.map((n) => n.id));
    expect(new Set(view.nodes.map((n) => n.y)).size).toBe(1);
    expect(request.view).toEqual(before);
  },
);
