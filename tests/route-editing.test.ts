import { insertRoutePoints } from "../packages/core/src/routing-geometry.js";
import { describe, it, expect, beforeAll } from "vitest";
import {
  moveSegment,
  moveBend,
  simplifyRoute,
  editedRoute,
  routeEditIssue,
} from "../packages/core/src/route-editing.js";
import { initializeRouter, routeView } from "../packages/core/src/router.js";
import { fixture } from "../fixtures/routing.js";
import type { Point } from "../packages/core/src/model.js";
const orthogonal = (p: Point[]) =>
  p.slice(1).every((b, i) => p[i].x === b.x || p[i].y === b.y);
describe("local connector editing", () => {
  beforeAll(() => initializeRouter());
  it("moves a middle segment without retaining its old bends or growing the path", () => {
    const path = [
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 40, y: 100 },
      { x: 100, y: 100 },
    ];
    const moved = moveSegment(path, 1, { x: 60, y: 50 });
    expect(moved).toEqual([
      { x: 0, y: 0 },
      { x: 60, y: 0 },
      { x: 60, y: 100 },
      { x: 100, y: 100 },
    ]);
    expect(moveSegment(moved, 1, { x: 70, y: 50 })).toHaveLength(4);
    expect(path[1].x).toBe(40);
  });
  it("preserves both endpoint escape directions when splitting a straight segment", () => {
    const p = moveSegment(
      [
        { x: 0, y: 0 },
        { x: 120, y: 0 },
      ],
      0,
      { x: 60, y: 40 },
    );
    expect(p).toEqual([
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 40 },
      { x: 100, y: 40 },
      { x: 100, y: 0 },
      { x: 120, y: 0 },
    ]);
    expect(orthogonal(p)).toBe(true);
    expect(moveSegment(p, 2, { x: 60, y: 0 })).toEqual([
      { x: 0, y: 0 },
      { x: 120, y: 0 },
    ]);
  });
  it("moves corners and their neighbours while retaining fixed endpoints", () => {
    const path = [
      { x: 0, y: 0 },
      { x: 50, y: 0 },
      { x: 50, y: 100 },
      { x: 100, y: 100 },
    ];
    for (const i of [1, 2]) {
      const p = moveBend(path, i, { x: 70, y: 30 });
      expect(orthogonal(p)).toBe(true);
      expect(p[0]).toEqual(path[0]);
      expect(p.at(-1)).toEqual(path.at(-1));
      expect(p).toContainEqual({ x: 70, y: 30 });
    }
  });
  it("normalizes duplicate and redundant corners", () => {
    expect(
      simplifyRoute([
        { x: 0, y: 0 },
        { x: 20, y: 0 },
        { x: 20, y: 0 },
        { x: 40, y: 0 },
        { x: 40, y: 40 },
      ]),
    ).toEqual([
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      { x: 40, y: 40 },
    ]);
  });
  it("keeps the accepted preview exactly through routing and repeated edits", () => {
    const view = routeView(fixture().views[0]);
    const c = view.connections[0];
    const path = c.routing!.resolved!;
    const index = path.findIndex(
      (a, i) => i > 0 && i < path.length - 2 && a.y === path[i + 1].y,
    );
    expect(index).toBeGreaterThan(0);
    // Either side of the obstacle is valid. Drag farther into the same lane.
    const shift = path[index].y < view.nodes[2].y ? -20 : 20;
    const next = moveSegment(path, index, { x: 0, y: path[index].y + shift });
    const edited = { ...c, routing: editedRoute(view, c, next) };
    const routed = routeView({ ...view, connections: [edited] }).connections[0];
    expect(routed.routing!.status).toBe("ok");
    expect(routed.routing!.resolved).toEqual(next);
    const moved = moveSegment(next, index, { x: 0, y: next[index].y + shift });
    const second = editedRoute(view, routed, moved);
    expect(second.points).toHaveLength(next.length - 2);
    expect(
      routeView({ ...view, connections: [{ ...routed, routing: second }] })
        .connections[0].routing!.resolved,
    ).toEqual(moved);
  });
  it("rejects obstacle crossings, diagonals and loops without mutating the old route", () => {
    const view = fixture().views[0],
      c = view.connections[0];
    expect(
      routeEditIssue(view, c, [
        { x: 100, y: 140 },
        { x: 500, y: 140 },
      ]),
    ).toMatch(/box/);
    expect(() =>
      editedRoute(view, c, [
        { x: 100, y: 140 },
        { x: 500, y: 150 },
      ]),
    ).toThrow(/horizontal/);
    const empty = {
      ...view,
      nodes: [],
      connections: [
        {
          ...c,
          id: "s",
          routing: {
            mode: "manual" as const,
            style: "orthogonal" as const,
            points: [],
            resolved: [
              { x: 0, y: 0 },
              { x: 0, y: 0 },
            ],
          },
        },
        {
          ...c,
          id: "t",
          routing: {
            mode: "manual" as const,
            style: "orthogonal" as const,
            points: [],
            resolved: [
              { x: 50, y: -10 },
              { x: 50, y: -10 },
            ],
          },
        },
      ],
    };
    expect(
      routeEditIssue(empty, { ...c, source: "s", target: "t" }, [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 50, y: 100 },
        { x: 50, y: -10 },
      ]),
    ).toMatch(/folds/);
    expect(c.routing).toBeUndefined();
  });
});

it("orders inserted constraints along a segment even when clicks arrive out of order", () => {
  const view = fixture().views[0],
    base = view.connections[0];
  const path = [
    { x: 100, y: 140 },
    { x: 160, y: 140 },
    { x: 160, y: 250 },
    { x: 440, y: 250 },
    { x: 440, y: 140 },
    { x: 500, y: 140 },
  ];
  const connection = {
    ...base,
    routing: {
      mode: "guided" as const,
      style: "orthogonal" as const,
      points: [],
      resolved: path,
    },
  };
  const first = insertRoutePoints(view, connection, 2, [{ x: 300, y: 250 }]);
  first.resolved = path;
  const second = insertRoutePoints(view, { ...base, routing: first }, 2, [
    { x: 350, y: 250 },
  ]);
  second.resolved = path;
  const third = insertRoutePoints(view, { ...base, routing: second }, 2, [
    { x: 250, y: 250 },
  ]);
  expect(third.points.map((p) => p.x)).toEqual([250, 300, 350]);
});
