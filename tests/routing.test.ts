import { beforeAll, expect, it } from "vitest";
import {
  emptyModel,
  uid,
  type View,
  type Model,
  type DiagramConnection,
} from "../packages/core/src/model.js";
import { removeShortJogs } from "../packages/core/src/route-cleanup.js";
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
import { sampleModel } from "../packages/core/src/sample.js";
import { layoutView } from "../packages/core/src/layout.js";
import {
  fixture,
  parallelLaneFixture,
  shortJogFixture,
} from "../fixtures/routing.js";

it.each(["grid", "archimate"] as const)(
  "routes the sample across narrow %s layout gaps",
  async (strategy) => {
    const model = sampleModel();
    const view = await layoutView(
      model.views[0],
      {
        layout: async () => {
          throw Error("Unexpected ELK call");
        },
      },
      "RIGHT",
      undefined,
      strategy,
      model.elements,
      true,
    );
    const result = routeView(view);
    for (const c of result.connections) {
      expect(c.routing?.status).toBe("ok");
      expect(c.routing?.resolved).toHaveLength(2);
    }
  },
);

it("finds another exit around a blocked side and respects fixed ports", () => {
  const view = fixture().views[0];
  view.nodes[2].x = 110;
  view.nodes[1].ports = [{ id: "in", name: "in", side: "left", offset: 0.5 }];
  view.connections[0].routing = {
    mode: "automatic",
    style: "orthogonal",
    points: [],
    target: { mode: "port", portId: "in" },
  };
  const result = routeView(view);
  const edge = result.connections[0];
  const path = edge.routing!.resolved!;
  expect(edge.routing!.status).toBe("ok");
  expect(path.at(-1)).toEqual({ x: 500, y: 140 });
  expect(attachmentPoint(result, edge, "source")).toMatchObject(path[0]);
  expect(
    path.slice(1).some((p, i) => crosses(path[i], p, view.nodes[2], 15.9)),
  ).toBe(false);
  expect(routeView(result).connections[0].routing?.resolved).toEqual(path);
  view.nodes[0].ports = [
    { id: "out", name: "out", side: "right", offset: 0.5 },
  ];
  view.connections[0].routing!.source = { mode: "port", portId: "out" };
  expect(routeView(view).connections[0].routing?.status).toBe("conflict");
});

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

it("routes the screenshot's service overview through clear channels with perpendicular endpoints", async () => {
  const { instantiateExample } =
    await import("../packages/examples/src/index.js");
  const view = instantiateExample("identity-and-access-management").views[0];
  const routed = routeView(view);
  for (const c of routed.connections) {
    expect(c.routing?.status, c.id).toBe("ok");
    const path = c.routing!.resolved!;
    for (const end of ["source", "target"] as const) {
      const a = attachmentPoint(routed, c, end);
      const p = end === "source" ? path[1] : path.at(-2)!;
      expect(a.side === "top" || a.side === "bottom" ? p.x : p.y).toBe(
        a.side === "top" || a.side === "bottom" ? a.x : a.y,
      );
      expect(
        a.side === "top"
          ? p.y < a.y
          : a.side === "bottom"
            ? p.y > a.y
            : a.side === "left"
              ? p.x < a.x
              : p.x > a.x,
      ).toBe(true);
    }
    for (let i = 1; i < path.length; i++) {
      expect(path[i].x === path[i - 1].x || path[i].y === path[i - 1].y).toBe(
        true,
      );
      for (const n of view.nodes) {
        expect(
          crosses(
            path[i - 1],
            path[i],
            n,
            n.id === c.source || n.id === c.target ? 0 : 9.9,
          ),
          `${c.id} crosses ${n.id}`,
        ).toBe(false);
      }
    }
  }
  expect(routeView(routed).connections.map((c) => c.routing?.resolved)).toEqual(
    routed.connections.map((c) => c.routing?.resolved),
  );
});

it("uses distinct lanes for parallel connectors in a shared solve", () => {
  const v = fixture().views[0];
  v.nodes = v.nodes.slice(0, 2);
  v.connections.push({ ...structuredClone(v.connections[0]), id: "parallel" });
  const paths = routeView(v).connections.map((c) => c.routing!.resolved);
  expect(paths[0]).not.toEqual(paths[1]);
});

it("keeps unsolved top/bottom previews perpendicular to box borders", () => {
  const v = fixture().views[0];
  v.nodes[1].x = 300;
  v.nodes[1].y = 400;
  const c = v.connections[0];
  c.routing = {
    mode: "automatic",
    style: "orthogonal",
    points: [],
    source: { mode: "side", side: "bottom" },
    target: { mode: "side", side: "top" },
  };
  const path = connectionPath(v, c);
  expect(path[1].x).toBe(path[0].x);
  expect(path[1].y).toBeGreaterThan(path[0].y);
  expect(path.at(-2)!.x).toBe(path.at(-1)!.x);
  expect(path.at(-2)!.y).toBeLessThan(path.at(-1)!.y);
});

it("spaces all incident endpoints by destination order, including incoming and fixed-side connectors", async () => {
  const { fanFixture } = await import("../fixtures/fan-routing.js");
  const view = fanFixture().views[0];
  const reversed = view.connections[1];
  [reversed.source, reversed.target] = [reversed.target, reversed.source];
  reversed.routing!.target = reversed.routing!.source;
  reversed.routing!.source = undefined;
  const result = routeView(view);
  const positions = result.connections.map(
    (c, i) => attachmentPoint(result, c, i === 1 ? "target" : "source").y,
  );
  expect(positions).toEqual([226, 250, 274]);
  expect(result.connections.every((c) => c.routing?.status === "ok")).toBe(
    true,
  );
  const shuffled = { ...view, connections: [...view.connections].reverse() };
  for (const c of view.connections) {
    const end = c.id === reversed.id ? "target" : "source";
    expect(attachmentPoint(shuffled, c, end)).toEqual(
      attachmentPoint(view, c, end),
    );
  }
});

it("reserves named ports and compresses a crowded side without corner collisions", async () => {
  const { fanFixture } = await import("../fixtures/fan-routing.js");
  const view = fanFixture().views[0];
  view.nodes[0].ports = [
    { id: "fixed", name: "Fixed", side: "right", offset: 0.5 },
  ];
  view.connections[1].routing!.source = { mode: "port", portId: "fixed" };
  const positions = view.connections.map(
    (c) => attachmentPoint(view, c, "source").y,
  );
  expect(positions[1]).toBe(250);
  expect(Math.abs(positions[0] - 250)).toBeGreaterThanOrEqual(24);
  expect(Math.abs(positions[2] - 250)).toBeGreaterThanOrEqual(24);
  for (let i = 3; i < 12; i++)
    view.connections.push({
      ...structuredClone(view.connections[0]),
      id: `extra-${i}`,
    });
  const crowded = view.connections
    .map((c) => attachmentPoint(view, c, "source").y)
    .sort((a, b) => a - b);
  expect(new Set(crowded).size).toBe(12);
  expect(crowded[0]).toBeGreaterThanOrEqual(196);
  expect(crowded.at(-1)).toBeLessThanOrEqual(304.00001);
  const restored = routeView(view);
  expect(restored.connections.every((c) => c.routing?.status === "ok")).toBe(
    true,
  );
});

it("aligns slightly offset facing nodes horizontally or vertically without bends", () => {
  for (const vertical of [false, true]) {
    const v = fixture().views[0];
    v.nodes = v.nodes.slice(0, 2);
    v.nodes[1].y += 7;
    if (vertical)
      for (const n of v.nodes) {
        [n.x, n.y] = [n.y, n.x];
        [n.width, n.height] = [n.height, n.width];
      }
    const c = routeView(v).connections[0];
    expect(c.routing?.status).toBe("ok");
    expect(c.routing?.resolved).toHaveLength(2);
    const path = c.routing!.resolved!;
    expect(vertical ? path[0].x : path[0].y).toBe(
      vertical ? path[1].x : path[1].y,
    );
  }
});

it("keeps straightening clear of obstacles and respects fixed ports", () => {
  const v = fixture().views[0];
  v.nodes[1].y += 8;
  expect(routeView(v).connections[0].routing!.resolved!.length).toBeGreaterThan(
    2,
  );
  v.nodes.pop();
  v.nodes[0].ports = [
    { id: "fixed-a", name: "Fixed", side: "right", offset: 0.4 },
  ];
  v.connections[0].routing = {
    mode: "automatic",
    style: "orthogonal",
    points: [],
    source: { mode: "port", portId: "fixed-a" },
  };
  let path = routeView(v).connections[0].routing!.resolved!;
  expect(path).toHaveLength(2);
  expect(path[0].y).toBe(132);
  expect(path[1].y).toBe(132);
  v.nodes[1].ports = [
    { id: "fixed-b", name: "Fixed", side: "left", offset: 0.5 },
  ];
  v.connections[0].routing!.target = { mode: "port", portId: "fixed-b" };
  path = routeView(v).connections[0].routing!.resolved!;
  expect(path.length).toBeGreaterThan(2);
  expect(path[0].y).toBe(132);
  expect(path.at(-1)!.y).toBe(148);
});

it("straightens separate parallel connections without losing marker spacing", () => {
  const v = fixture().views[0];
  v.nodes = v.nodes.slice(0, 2);
  v.nodes[1].y += 6;
  v.connections.push({ ...structuredClone(v.connections[0]), id: "second" });
  const result = routeView(v);
  const paths = result.connections.map((c) => c.routing!.resolved!);
  expect(paths.every((p) => p.length === 2)).toBe(true);
  expect(Math.abs(paths[0][0].y - paths[1][0].y)).toBeGreaterThanOrEqual(24);
});

it("prefers straight routes after horizontal and vertical auto layout with unequal sizes", async () => {
  const { default: ELK } = await import("elkjs/lib/elk.bundled.js");
  const { layoutView } = await import("../packages/core/src/layout.js");
  for (const direction of ["RIGHT", "DOWN"] as const) {
    const v = fixture().views[0];
    v.nodes = v.nodes.slice(0, 2);
    v.nodes[0].width = 193;
    v.nodes[1].height = 117;
    const arranged = await layoutView(v, new ELK(), direction);
    const c = routeView(arranged).connections[0];
    expect(c.routing?.status).toBe("ok");
    expect(c.routing?.resolved).toHaveLength(2);
  }
});

it.each(["left", "right", "top", "bottom"] as const)(
  "leaves marker clearance before bends at fixed %s endpoints",
  (side) => {
    const v = fixture().views[0];
    v.nodes = v.nodes.slice(0, 2);
    v.nodes[1].y = 350;
    for (const n of v.nodes)
      n.ports = [{ id: "fixed", name: "fixed", side, offset: 0.5 }];
    v.connections[0].routing = {
      mode: "automatic",
      style: "orthogonal",
      source: { mode: "port", portId: "fixed" },
      target: { mode: "port", portId: "fixed" },
      points: [],
    };
    const result = routeView(v);
    const c = result.connections[0];
    expect(c.routing?.status).toBe("ok");
    const path = c.routing!.resolved!;
    expect(path.length).toBeGreaterThan(2);
    for (const [a, b] of [
      [path[0], path[1]],
      [path.at(-1)!, path.at(-2)!],
    ])
      expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThanOrEqual(32);
    expect(attachmentPoint(result, c, "source")).toMatchObject(path[0]);
    expect(attachmentPoint(result, c, "target")).toMatchObject(path.at(-1)!);
  },
);

it("reattaches conflicted cached routes after moving and resizing their endpoints", () => {
  const model = fixture();
  const view = routeView(model.views[0]);
  const c = view.connections[0];
  const old = structuredClone(c.routing!.resolved!);
  c.routing!.mode = "guided";
  c.routing!.points = [{ id: "blocked", x: 280, y: 130 }];
  view.nodes[0].y += 120;
  view.nodes[1].width += 100;
  view.nodes[1].x += 80;
  const result = routeView(view);
  const failed = result.connections[0];
  expect(failed.routing!.status).toBe("conflict");
  const path = failed.routing!.resolved!;
  for (const [end, point] of [
    ["source", path[0]],
    ["target", path.at(-1)!],
  ] as const) {
    const expected = attachmentPoint(result, failed, end);
    expect(point).toEqual({ x: expected.x, y: expected.y });
  }
  expect(path.slice(1, -1)).not.toEqual(old.slice(1, -1));
  expect(
    path.slice(1).every((p, i) => p.x === path[i].x || p.y === path[i].y),
  ).toBe(true);
  expect(failed.routing!.message).toContain("Best-effort");
  expect(
    path.slice(1).some((p, i) => crosses(path[i], p, result.nodes[2], 0)),
  ).toBe(false);
  expect(failed.routing!.points).toEqual(c.routing!.points);

  // Recovery may load an older saved conflict without running the router.
  failed.routing!.resolved = old;
  const recoveredPath = connectionPath(result, failed);
  expect(recoveredPath[0]).toEqual(path[0]);
  expect(recoveredPath.at(-1)).toEqual(path.at(-1));
  expect(failed.routing!.resolved).toEqual(old);
});

it("reattaches failed automatic solves when an endpoint is covered by a shape", () => {
  const v = routeView(fixture().views[0]);
  v.nodes[0].x = 250;
  v.nodes[0].y = 100;
  const result = routeView(v);
  const c = result.connections[0];
  expect(c.routing!.status).toBe("conflict");
  const source = attachmentPoint(result, c, "source");
  const target = attachmentPoint(result, c, "target");
  expect(c.routing!.resolved![0]).toEqual({ x: source.x, y: source.y });
  expect(c.routing!.resolved!.at(-1)).toEqual({ x: target.x, y: target.y });
});

it("relaxes clearance while keeping a guided point near a shape, then restores strict routing", () => {
  const view = fixture().views[0];
  const c = view.connections[0];
  c.routing = {
    mode: "guided",
    style: "orthogonal",
    points: [{ id: "tight", x: 225, y: 130 }],
  };
  const result = routeView(view);
  const relaxed = result.connections[0].routing!;
  expect(relaxed.status).toBe("conflict");
  expect(relaxed.message).toContain("reduced shape and marker clearance");
  const path = relaxed.resolved!;
  expect(
    path.slice(1).some((p, i) => crosses(path[i], p, view.nodes[2], 0)),
  ).toBe(false);
  expect(
    path.slice(1).some((p, i) => {
      const a = path[i];
      return (
        (a.x === 225 &&
          p.x === 225 &&
          Math.min(a.y, p.y) <= 130 &&
          Math.max(a.y, p.y) >= 130) ||
        (a.y === 130 &&
          p.y === 130 &&
          Math.min(a.x, p.x) <= 225 &&
          Math.max(a.x, p.x) >= 225)
      );
    }),
  ).toBe(true);
  expect(relaxed.points).toEqual(c.routing.points);
  result.nodes[2].y += 500;
  const repaired = routeView(result).connections[0].routing!;
  expect(repaired.status).toBe("ok");
  expect(repaired.message).toBeUndefined();
  expect(repaired.points).toEqual(c.routing.points);
});

it("routes overlapping endpoint boxes deterministically even when crossings are unavoidable", () => {
  const view = fixture().views[0];
  view.nodes[1].x = 40;
  view.nodes[1].y = 120;
  view.nodes = view.nodes.slice(0, 2);
  const result = routeView(view);
  const r = result.connections[0].routing!;
  expect(r.status).toBe("conflict");
  expect(r.message).toContain("unavoidable shape crossings");
  expect(r.resolved!.length).toBeGreaterThanOrEqual(2);
  expect(
    r
      .resolved!.slice(1)
      .every((p, i) => p.x === r.resolved![i].x || p.y === r.resolved![i].y),
  ).toBe(true);
  expect(routeView(result).connections[0].routing!.resolved).toEqual(
    r.resolved,
  );
});

it("shifts aligned automatic endpoints to a clear straight lane before adding bends", () => {
  const view = fixture().views[0];
  const [a, b, obstacle] = view.nodes;
  a.height = b.height = 200;
  obstacle.y = 185;
  obstacle.height = 40;
  const routed = routeView(view);
  const c = routed.connections[0];
  expect(c.routing?.status).toBe("ok");
  expect(c.routing?.resolved).toEqual([
    { x: 100, y: 153 },
    { x: 500, y: 153 },
  ]);
  expect(attachmentPoint(view, view.connections[0], "source").y).toBe(153);
  expect(routeView(routed).connections[0].routing?.resolved).toEqual(
    c.routing?.resolved,
  );
  a.ports = [{ id: "p", name: "Fixed", side: "right", offset: 0.5 }];
  view.connections[0].routing = {
    mode: "automatic",
    style: "orthogonal",
    points: [],
    source: { mode: "port", portId: "p" },
  };
  const fixed = routeView(view).connections[0].routing!.resolved!;
  expect(fixed[0]).toEqual({ x: 100, y: 200 });
  expect(fixed.length).toBeGreaterThan(2);
});

it.each([false, true])(
  "removes a four-unit step without moving either port (rotated %s)",
  (rotate) => {
    const view = shortJogFixture().views[0];
    if (rotate)
      for (const node of view.nodes) {
        [node.x, node.y] = [node.y, node.x];
        [node.width, node.height] = [node.height, node.width];
        node.ports![0].side = "right";
      }
    const expected = [
      [50, 80],
      [50, 292],
      [128, 292],
      [128, 260],
    ].map(([x, y]) => (rotate ? { x: y, y: x } : { x, y }));
    for (const reverse of [false, true]) {
      const original = view.connections[0];
      const intent = original.routing!;
      if (reverse) {
        [original.source, original.target] = [original.target, original.source];
        [intent.source, intent.target] = [intent.target, intent.source];
        expected.reverse();
      }
      const result = routeView(view);
      const edge = result.connections[0];
      expect(edge.routing?.resolved).toEqual(expected);
      expect(edge.bendpoints).toEqual(expected.slice(1, -1));
      expect(routeView(result).connections[0]).toEqual(edge);
    }
  },
);

it("retains a short step when constrained by a guided checkpoint", () => {
  const view = shortJogFixture().views[0];
  const routing = view.connections[0].routing!;
  routing.mode = "guided";
  routing.points = [{ id: "hold", x: 46, y: 150 }];
  const edge = routeView(view).connections[0];
  expect(edge.routing?.status).toBe("ok");
  expect(edge.routing?.resolved?.some((p) => p.x === 46)).toBe(true);
});

it("keeps a short jog when straightening would crowd a box or a parallel line", () => {
  const view = shortJogFixture().views[0];
  const edge = view.connections[0];
  const path = [
    { x: 50, y: 80 },
    { x: 50, y: 130 },
    { x: 46, y: 130 },
    { x: 46, y: 292 },
    { x: 128, y: 292 },
    { x: 128, y: 260 },
  ];
  edge.routing!.status = "ok";
  edge.routing!.resolved = structuredClone(path);
  const box = { id: "nearby", x: 58, y: 170, width: 10, height: 20 };
  removeShortJogs(view, [...view.nodes, box], 10);
  expect(edge.routing!.resolved).toEqual(path);
  view.connections.push({
    ...edge,
    id: "parallel",
    routing: {
      mode: "manual",
      style: "orthogonal",
      points: [],
      resolved: [
        { x: 56, y: 180 },
        { x: 56, y: 230 },
      ],
    },
  });
  removeShortJogs(view, view.nodes, 10);
  expect(edge.routing!.resolved).toEqual(path);
  view.connections.pop();
  removeShortJogs(view, view.nodes, 10);
  expect(edge.routing!.resolved).toHaveLength(4);
});

it.each([false, true])(
  "uses a single elbow for offset boxes without crossings (reverse %s)",
  (reverse) => {
    const view = fixture().views[0];
    view.nodes.pop();
    view.nodes[1].y = 300;
    const edge = view.connections[0];
    if (reverse) [edge.source, edge.target] = [edge.target, edge.source];
    const result = routeView(view);
    const c = result.connections[0];
    expect(c.routing?.resolved).toHaveLength(3);
    expect(c.routing?.status).toBe("ok");
    expect(c.bendpoints).toEqual(c.routing!.resolved!.slice(1, -1));
    expect(attachmentPoint(result, c, "source")).toMatchObject(
      c.routing!.resolved![0],
    );
    expect(attachmentPoint(result, c, "target")).toMatchObject(
      c.routing!.resolved!.at(-1)!,
    );
    expect(routeView(result)).toEqual(result);
  },
);

it("changes the free end to save a bend while keeping a named source port", () => {
  const view = fixture().views[0];
  view.nodes.pop();
  view.nodes[1].y = 300;
  view.nodes[0].ports = [
    { id: "out", name: "Output", side: "right", offset: 0.25 },
  ];
  view.connections[0].routing = {
    mode: "automatic",
    style: "orthogonal",
    points: [],
    source: { mode: "port", portId: "out" },
  };
  const result = routeView(view);
  expect(result.connections[0].routing?.resolved).toEqual([
    { x: 100, y: 120 },
    { x: 550, y: 120 },
    { x: 550, y: 300 },
  ]);
  view.connections[0].routing.target = { mode: "side", side: "left" };
  const fixed = routeView(view);
  expect(fixed.connections[0].routing?.resolved).toHaveLength(4);
  expect(attachmentPoint(fixed, fixed.connections[0], "target").side).toBe(
    "left",
  );
});

it.each([false, true])(
  "aligns three parallel lanes beside a fourth turn (vertical %s)",
  (vertical) => {
    const view = parallelLaneFixture(vertical).views[0];
    const result = routeView(view);
    const axis = vertical ? "x" : "y";
    const lanes = result.connections.slice(0, 3);
    for (const edge of lanes) {
      const path = edge.routing!.resolved!;
      expect(edge.routing?.status).toBe("ok");
      expect(path).toHaveLength(2);
      expect(path[0][axis]).toBe(path[1][axis]);
      expect(edge.bendpoints).toEqual([]);
      expect(attachmentPoint(result, edge, "source")).toMatchObject(path[0]);
      expect(attachmentPoint(result, edge, "target")).toMatchObject(path[1]);
    }
    expect(lanes.map((edge) => edge.routing!.resolved![0][axis])).toEqual([
      132, 148, 164,
    ]);
    expect(result.connections[3].routing!.resolved!.at(-1)![axis]).toBe(116);
    expect(routeView(result)).toEqual(result);
  },
);

it("aligns parallel routes around a reserved port without moving it", () => {
  const view = parallelLaneFixture().views[0];
  view.nodes[0].ports = [
    { id: "lock", side: "right", name: "pin", offset: 0.6 },
  ];
  view.connections[1].routing!.source = { mode: "port", portId: "lock" };
  const result = routeView(view);
  expect(result.connections[1].routing!.resolved).toEqual([
    { x: 200, y: 148 },
    { x: 298, y: 148 },
  ]);
  expect(
    result.connections
      .slice(0, 3)
      .every((c) => c.routing?.resolved?.length === 2),
  ).toBe(true);
});

it("uses the overlapping span of offset boxes but leaves room for obstacles", () => {
  const view = parallelLaneFixture().views[0];
  view.connections.pop();
  view.nodes.pop();
  view.nodes[1].y += 12;
  const aligned = routeView(view);
  expect(
    aligned.connections.map((c) => c.routing!.resolved!.map((p) => p.y)),
  ).toEqual([
    [128, 128],
    [146, 146],
    [164, 164],
  ]);
  const block = {
    id: "block",
    kind: "note" as const,
    x: 244,
    y: 110,
    width: 16,
    height: 72,
    style: {},
  };
  view.nodes.push(block);
  for (const edge of routeView(view).connections) {
    const path = edge.routing!.resolved!;
    expect(path.length).toBeGreaterThan(2);
    expect(path.slice(1).some((p, i) => crosses(path[i], p, block, 9.9))).toBe(
      false,
    );
  }
});
