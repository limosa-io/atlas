import {
  uid,
  type Point,
  type View,
  type DiagramConnection,
  type Routing,
} from "./schemas.js";
import { absolutePosition } from "./nesting.js";
import {
  insertRoutePoints,
  moveRoutePoint,
  attachmentPoint,
  connectionPath,
  absolutePins,
  crosses,
  routeIntent,
} from "./routing-geometry.js";

const same = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) < 0.001 && Math.abs(a.y - b.y) < 0.001;
/** Remove zero-length and redundant collinear legs, including backtracking. */
export function simplifyRoute(input: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of input) {
    if (out.length && same(out.at(-1)!, p)) continue;
    out.push({ ...p });
    while (out.length >= 3) {
      const [a, b, c] = out.slice(-3);
      if (!((a.x === b.x && b.x === c.x) || (a.y === b.y && b.y === c.y)))
        break;
      out.splice(out.length - 2, 1);
      if (same(out.at(-1)!, out.at(-2)!)) out.pop();
    }
  }
  return out;
}
const stub = (a: Point, b: Point) => {
  const l = Math.hypot(b.x - a.x, b.y - a.y),
    d = Math.min(20, l / 3);
  return { x: a.x + ((b.x - a.x) * d) / l, y: a.y + ((b.y - a.y) * d) / l };
};
/** Move an existing segment, replacing its bends rather than accumulating pins. */
export function moveSegment(
  path: Point[],
  index: number,
  position: Point,
  orthogonal = true,
): Point[] {
  const a = path[index],
    b = path[index + 1];
  if (!a || !b || same(a, b)) return path;
  const horizontal = a.y === b.y,
    vertical = a.x === b.x;
  if (!orthogonal || (!horizontal && !vertical)) {
    // Polyline midpoint dragging creates a bend without detaching either endpoint.
    return [
      ...path.slice(0, index + 1),
      { ...position },
      ...path.slice(index + 1),
    ];
  }
  const shift = (p: Point) =>
    horizontal ? { x: p.x, y: position.y } : { x: position.x, y: p.y };
  const first = index === 0,
    last = index === path.length - 2;
  const start = first ? stub(a, b) : a,
    end = last ? stub(b, a) : b;
  return simplifyRoute([
    ...path.slice(0, index),
    ...(first ? [a, start] : []),
    shift(start),
    shift(end),
    ...(last ? [end, b] : []),
    ...path.slice(index + 2),
  ]);
}
/** Adjacent bends follow the moved corner; endpoint escape directions stay fixed. */
export function moveBend(
  path: Point[],
  index: number,
  point: Point,
  orthogonal = true,
): Point[] {
  if (index <= 0 || index >= path.length - 1) return path;
  if (!orthogonal)
    return path.map((p, i) => (i === index ? { ...point } : { ...p }));
  const a = path[index - 1],
    p = path[index],
    b = path[index + 1];
  if ((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y)) {
    // A point inserted on a straight leg creates a local dogleg, leaving its
    // neighbours fixed instead of translating the entire segment.
    const horizontal = a.y === p.y;
    const left = horizontal
      ? { x: (a.x + p.x) / 2, y: a.y }
      : { x: a.x, y: (a.y + p.y) / 2 };
    const right = horizontal
      ? { x: (p.x + b.x) / 2, y: b.y }
      : { x: b.x, y: (p.y + b.y) / 2 };
    return simplifyRoute([
      ...path.slice(0, index),
      left,
      horizontal ? { x: left.x, y: point.y } : { x: point.x, y: left.y },
      point,
      horizontal ? { x: right.x, y: point.y } : { x: point.x, y: right.y },
      right,
      ...path.slice(index + 1),
    ]);
  }
  const before = a.y === p.y ? { x: a.x, y: point.y } : { x: point.x, y: a.y };
  const after = b.y === p.y ? { x: b.x, y: point.y } : { x: point.x, y: b.y };
  const left = index === 1 ? stub(a, p) : undefined;
  const right = index === path.length - 2 ? stub(b, p) : undefined;
  return simplifyRoute([
    ...path.slice(0, index - 1),
    ...(left
      ? [
          a,
          left,
          a.y === p.y ? { x: left.x, y: point.y } : { x: point.x, y: left.y },
        ]
      : [before]),
    point,
    ...(right
      ? [
          b.y === p.y ? { x: right.x, y: point.y } : { x: point.x, y: right.y },
          right,
          b,
        ]
      : [after]),
    ...path.slice(index + 2),
  ]);
}
export function routeEditIssue(
  view: View,
  c: DiagramConnection,
  path: Point[],
): string | undefined {
  if (
    path.length < 2 ||
    path.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))
  )
    return "The route is incomplete.";
  if (
    routeIntent(c).style === "orthogonal" &&
    path.slice(1).some((b, i) => path[i].x !== b.x && path[i].y !== b.y)
  )
    return "Keep connector segments horizontal or vertical.";
  if (
    !same(path[0], attachmentPoint(view, c, "source")) ||
    !same(path.at(-1)!, attachmentPoint(view, c, "target"))
  )
    return "Reconnect endpoints by dragging the connector end onto a box.";
  const permeable = new Set([c.source, c.target]);
  for (const id of [c.source, c.target]) {
    let n = view.nodes.find((n) => n.id === id);
    while (n?.parentId) {
      permeable.add(n.parentId);
      n = view.nodes.find((parent) => parent.id === n!.parentId);
    }
  }
  const boxes = view.nodes.map((n) => ({
    ...absolutePosition(view, n.id),
    id: n.id,
    width: n.width,
    height:
      (c.routing?.containerPolicy !== "avoid" || permeable.has(n.id)) &&
      view.nodes.some((child) => child.parentId === n.id)
        ? Math.min(40, n.height)
        : n.height,
  }));
  if (
    path
      .slice(1)
      .some((b, i) =>
        boxes.some((box) =>
          crosses(
            path[i],
            b,
            box,
            box.id === c.source || box.id === c.target ? 0 : 9.9,
          ),
        ),
      )
  )
    return "This route crosses a box or its clearance. Move it into free space.";
  // Reject self intersections instead of persisting an accidental loop.
  for (let i = 0; i < path.length - 1; i++)
    for (let j = i + 2; j < path.length - 1; j++) {
      const a = path[i],
        b = path[i + 1],
        c = path[j],
        d = path[j + 1];
      const cross = (p: Point, q: Point, r: Point) =>
        (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
      if (
        Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) <=
          Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) &&
        Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y)) <=
          Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y)) &&
        cross(a, b, c) * cross(a, b, d) <= 0 &&
        cross(c, d, a) * cross(c, d, b) <= 0
      )
        return "This route folds over itself. Move the segment away from the crossing.";
    }
}
/** Preserve the exact accepted preview, while keeping guided obstacle routing on later moves. */
export function editedRoute(
  view: View,
  c: DiagramConnection,
  input: Point[],
): Routing {
  const path = simplifyRoute(input),
    issue = routeEditIssue(view, c, path);
  if (issue) throw Error(issue);
  const r = structuredClone(routeIntent(c));
  const previousBends = simplifyRoute(connectionPath(view, c)).slice(1, -1);
  const inserted = absolutePins(view, r).filter(
    (p) => !previousBends.some((b) => same(p, b)),
  );
  const pins = pathWithPins(path, inserted).slice(1, -1);
  const frameIds = new Set(r.points.map((p) => p.frameId));
  const frameId = frameIds.size === 1 ? r.points[0]?.frameId : undefined;
  const origin = frameId ? absolutePosition(view, frameId) : { x: 0, y: 0 };
  r.points = pins.map((p) => ({
    id: uid(),
    x: p.x - origin.x,
    y: p.y - origin.y,
    ...(frameId ? { frameId } : {}),
  }));
  r.mode = r.mode === "manual" ? "manual" : "guided";
  r.resolved = path;
  r.status = "ok";
  r.message = undefined;
  r.signature = JSON.stringify([
    attachmentPoint(view, c, "source"),
    attachmentPoint(view, c, "target"),
    r.mode,
    r.style,
    pins,
  ]);
  return r;
}

/** Insert existing constraints into their geometric order without changing the line. */
export function pathWithPins(path: Point[], pins: Point[]): Point[] {
  const result: Point[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i],
      b = path[i + 1],
      length = Math.hypot(b.x - a.x, b.y - a.y);
    result.push(a);
    result.push(
      ...pins
        .filter(
          (p) =>
            !same(a, p) &&
            !same(b, p) &&
            Math.abs(
              Math.hypot(p.x - a.x, p.y - a.y) +
                Math.hypot(b.x - p.x, b.y - p.y) -
                length,
            ) < 0.001,
        )
        .sort(
          (p, q) =>
            Math.hypot(p.x - a.x, p.y - a.y) - Math.hypot(q.x - a.x, q.y - a.y),
        )
        .filter((p, i, all) => !i || !same(p, all[i - 1])),
    );
  }
  if (path.length) result.push(path.at(-1)!);
  return result;
}

export function nearestRoutePoint(points: Point[], p: Point) {
  let best = { distance: Infinity, index: 0, point: p };
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i],
      b = points[i + 1],
      dx = b.x - a.x,
      dy = b.y - a.y,
      l = dx * dx + dy * dy;
    if (!l) continue;
    const t = Math.max(
      0,
      Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l),
    );
    const point = { x: a.x + t * dx, y: a.y + t * dy },
      distance = Math.hypot(p.x - point.x, p.y - point.y);
    if (distance < best.distance) best = { distance, index: i, point };
  }
  return best;
}
export function editRoutePoint(
  view: View,
  connection: DiagramConnection,
  event: { kind: "insert" | "point"; index: number; point: Point },
): Routing | undefined {
  if (event.kind === "point") {
    const intent = routeIntent(connection);
    return Number.isFinite(event.point.x)
      ? moveRoutePoint(view, connection, event.index, event.point)
      : {
          ...intent,
          points: intent.points.filter((_, i) => i !== event.index),
          resolved: undefined,
          signature: undefined,
        };
  }
  const path = connectionPath(view, connection);
  const existing = absolutePins(view, routeIntent(connection));
  if (
    [path[0], path.at(-1)!, ...existing].some(
      (p) => Math.hypot(p.x - event.point.x, p.y - event.point.y) < 1,
    )
  )
    return;
  const routing = insertRoutePoints(view, connection, event.index, [
    event.point,
  ]);
  // Inserting a constraint on the line must not change its geometry.
  routing.resolved = path;
  routing.signature = JSON.stringify([
    attachmentPoint(view, connection, "source"),
    attachmentPoint(view, connection, "target"),
    routing.mode,
    routing.style,
    absolutePins(view, routing),
  ]);
  routing.status = connection.routing?.status ?? "ok";
  return routing;
}
