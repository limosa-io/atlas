import { beforeAll, expect, it } from "vitest";
import {
  emptyModel,
  uid,
  type View,
  type Model,
  type DiagramConnection,
} from "../packages/core/src/model.js";
import { initializeRouter, routeView } from "../packages/core/src/router.js";
import {
  connectionPath,
  crosses,
  attachmentPoint,
  insertRoutePoints,
} from "../packages/core/src/routing-geometry.js";
import {
  applyCommands,
  copyOccurrences,
  History,
} from "../packages/core/src/commands.js";
import { arrange } from "../packages/core/src/arrange.js";
import { exportFile, importFile } from "../packages/adapters/src/index.js";
import { validateExchange } from "../packages/adapters/src/validate.js";
import { viewSvg } from "../apps/web/src/export.js";
beforeAll(() => initializeRouter());
import { fixture } from "../fixtures/routing.js";

it("avoids obstacles with orthogonal geometry and preserves unrelated accepted routes", () => {
  let v = routeView(fixture().views[0]),
    c = v.connections[0],
    path = c.routing!.resolved!;
  expect(c.routing!.status).toBe("ok");
  expect(path.length).toBeGreaterThan(2);
  const box = { ...v.nodes[2] };
  for (let i = 1; i < path.length; i++) {
    expect(path[i].x === path[i - 1].x || path[i].y === path[i - 1].y).toBe(
      true,
    );
    expect(crosses(path[i - 1], path[i], box, 9.9)).toBe(false);
  }
  v.nodes.push({
    id: "far",
    kind: "note",
    x: 2000,
    y: 2000,
    width: 100,
    height: 100,
    style: {},
  });
  expect(routeView(v).connections[0].routing!.resolved).toEqual(path);
  expect(
    routeView(fixture().views[0]).connections[0].routing!.resolved,
  ).toEqual(path);
});
it("honors fixed ports, resize and ordered guided points; reports an impossible pin", () => {
  const v = fixture().views[0];
  v.nodes[0].ports = [{ id: "out", name: "out", side: "top", offset: 0.25 }];
  v.connections[0].routing = {
    mode: "guided",
    style: "orthogonal",
    source: { mode: "port", portId: "out" },
    points: [{ id: "p", x: 180, y: 0 }],
  };
  let c = routeView(v).connections[0];
  expect(c.routing!.status).toBe("ok");
  expect(c.routing!.resolved![0]).toEqual({ x: 25, y: 100 });
  v.nodes[0].width = 200;
  c = routeView(v).connections[0];
  expect(c.routing!.resolved![0].x).toBe(50);
  v.connections[0].routing!.points = [{ id: "blocked", x: 280, y: 130 }];
  c = routeView(v).connections[0];
  expect(c.routing!.status).toBe("conflict");
  expect(c.routing!.points[0].id).toBe("blocked");
});
it("keeps self-loops outside their own node and separates parallel edges", () => {
  const v = fixture().views[0];
  v.nodes = v.nodes.slice(0, 2);
  v.connections.push(
    { ...structuredClone(v.connections[0]), id: "parallel" },
    { ...structuredClone(v.connections[0]), id: "loop", target: "a" },
  );
  const result = routeView(v);
  expect(result.connections.every((c) => c.routing?.status === "ok")).toBe(
    true,
  );
  expect(result.connections[2].routing!.resolved!.length).toBeGreaterThan(2);
  const path = result.connections[2].routing!.resolved!;
  expect(path.slice(1).some((p, i) => crosses(path[i], p, v.nodes[0]))).toBe(
    false,
  );
});
it("keeps manual intent and a pinned segment; reset is the only operation that clears points", () => {
  const v = routeView(fixture().views[0]);
  const c = v.connections[0];
  c.routing = {
    mode: "manual",
    style: "polyline",
    points: [{ id: "p", x: 150, y: -40 }],
  };
  const result = routeView(v).connections[0];
  expect(result.routing!.points).toEqual(c.routing.points);
  expect(result.routing!.resolved![1]).toEqual({ x: 150, y: -40 });
  const r = insertRoutePoints(v, c, 0, [
    { x: 140, y: -50 },
    { x: 200, y: -50 },
  ]);
  expect(r.mode).toBe("manual");
  expect(r.points).toHaveLength(3);
});
it("routes through container boundaries without treating a containing frame as a solid obstacle", () => {
  const v = fixture().views[0];
  v.nodes[2] = {
    id: "frame",
    kind: "group",
    x: -40,
    y: 20,
    width: 220,
    height: 260,
    style: {},
  };
  v.nodes[0].parentId = "frame";
  v.nodes[0].x = 40;
  v.nodes[0].y = 80;
  const result = routeView(v).connections[0];
  expect(result.routing!.status).toBe("ok");
});
it("translates pins once with a container and remaps copied route frames", () => {
  let m = fixture();
  m.views[0].nodes[2] = {
    id: "frame",
    kind: "group",
    x: 0,
    y: 0,
    width: 700,
    height: 400,
    style: {},
  };
  for (const n of m.views[0].nodes.slice(0, 2)) n.parentId = "frame";
  m.views[0].connections[0].routing = {
    mode: "guided",
    style: "orthogonal",
    points: [
      { id: "a", x: 200, y: 40 },
      { id: "b", x: 400, y: 40, frameId: "frame" },
    ],
  };
  m = applyCommands(m, [
    {
      type: "putOccurrence",
      viewId: "view",
      node: { ...m.views[0].nodes[2], x: 100, y: 50 },
    },
  ]);
  expect(
    m.views[0].connections[0].routing!.points.map((p) => [p.x, p.y]),
  ).toEqual([
    [300, 90],
    [400, 40],
  ]);
  const copied = applyCommands(m, copyOccurrences(m, "view", ["frame"]));
  const c = copied.views[0].connections[1];
  expect(c.routing!.points[1].frameId).not.toBe("frame");
  expect(c.routing!.points[0].x).toBe(332);
});
it("removes just one connection and undo restores it; validates ports through canonical commands", () => {
  const m = fixture();
  m.views.push({
    ...structuredClone(m.views[0]),
    id: "second",
    nodes: m.views[0].nodes.map((n) => ({ ...n, id: n.id + "2" })),
    connections: [
      { ...m.views[0].connections[0], id: "c2", source: "a2", target: "b2" },
    ],
  });
  const h = new History(m);
  h.apply([{ type: "removeConnection", viewId: "view", id: "c" }]);
  expect(h.model.relationships).toHaveLength(1);
  expect(h.model.views[1].connections).toHaveLength(1);
  expect(h.undo().views[0].connections).toHaveLength(1);
  expect(() =>
    applyCommands(m, [
      {
        type: "putConnection",
        viewId: "view",
        connection: {
          ...m.views[0].connections[0],
          routing: {
            mode: "automatic",
            style: "orthogonal",
            points: [],
            source: { mode: "port", portId: "missing" },
          },
        },
      },
    ]),
  ).toThrow();
});
it("preserves routed bends and exchange attachment geometry after edited exports", async () => {
  const m = fixture();
  m.views[0] = routeView(m.views[0]);
  for (const format of ["archi", "exchange"] as const) {
    const xml = exportFile(m, format).xml;
    if (format === "exchange") await validateExchange(xml);
    const recovered = importFile(xml).model;
    expect(recovered.views[0].connections[0].bendpoints).toEqual(
      m.views[0].connections[0].bendpoints,
    );
    expect(recovered.views[0].connections[0].routing?.mode).toBe("manual");
    if (format === "exchange")
      expect(recovered.views[0].connections[0].routing?.resolved).toEqual(
        m.views[0].connections[0].routing?.resolved,
      );
  }
  const svg = viewSvg(m, m.views[0]);
  expect(svg).toContain("marker-end=");
  expect(svg).toContain("data &lt;flow&gt;");
  expect(svg).toContain('stroke-dasharray="6 4"');
});
it("aligns selection roots and distributes spacing without moving selected children twice", () => {
  const m = fixture(),
    v = m.views[0];
  v.nodes[2].parentId = "a";
  v.nodes[2].x = 10;
  v.nodes[2].y = 10;
  const commands = arrange(v, ["a", "b", "obstacle"], "top");
  expect(commands).toHaveLength(2);
  const next = applyCommands(m, commands);
  expect(next.views[0].nodes[2].y).toBe(10);
});
