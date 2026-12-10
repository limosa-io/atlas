import {
  uid,
  type Attachment,
  type DiagramConnection,
  type Point,
  type Routing,
  type View,
} from "./schemas.js";
import { absolutePosition } from "./nesting.js";
export const sides = ["left", "right", "top", "bottom"] as const;
export const vectors = {
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
};
export function routeIntent(c: DiagramConnection): Routing {
  return (
    c.routing ?? {
      mode: c.bendpoints.length ? "manual" : "automatic",
      style: "orthogonal",
      points: c.bendpoints.map((p, i) => ({ ...p, id: `legacy-${i}` })),
    }
  );
}
export function attachmentPoint(
  view: View,
  c: DiagramConnection,
  end: "source" | "target",
) {
  const n = view.nodes.find((n) => n.id === c[end]);
  if (!n) {
    const edge = view.connections.find((e) => e.id === c[end]);
    const p = edge?.routing?.resolved?.length
      ? pathLabel(edge.routing.resolved)
      : { x: 0, y: 0 };
    return { ...p, side: "right" as const };
  }
  const pos = absolutePosition(view, n.id);
  const other = view.nodes.find(
    (n) => n.id === c[end === "source" ? "target" : "source"],
  );
  const op = other ? absolutePosition(view, other.id) : pos;
  const a = c.routing?.[end];
  const port =
    a?.mode === "port" ? n.ports?.find((p) => p.id === a.portId) : undefined;
  const dx = op.x + (other?.width ?? 0) / 2 - pos.x - n.width / 2,
    dy = op.y + (other?.height ?? 0) / 2 - pos.y - n.height / 2;
  const side =
    port?.side ??
    (a?.mode === "side"
      ? a.side
      : c.source === c.target
        ? end === "source"
          ? "right"
          : "top"
        : Math.abs(dx) / n.width >= Math.abs(dy) / n.height
          ? dx >= 0
            ? "right"
            : "left"
          : dy >= 0
            ? "bottom"
            : "top");
  const t = port?.offset ?? 0.5;
  return {
    x: pos.x + (side === "left" ? 0 : side === "right" ? n.width : n.width * t),
    y:
      pos.y +
      (side === "top" ? 0 : side === "bottom" ? n.height : n.height * t),
    side,
  };
}
export function absolutePins(view: View, r: Routing): Point[] {
  return r.points.map((p) => {
    const origin = p.frameId
      ? absolutePosition(view, p.frameId)
      : { x: 0, y: 0 };
    return { x: p.x + origin.x, y: p.y + origin.y };
  });
}
export function connectionPath(view: View, c: DiagramConnection): Point[] {
  if (c.routing?.resolved?.length) return c.routing.resolved;
  const a = attachmentPoint(view, c, "source"),
    b = attachmentPoint(view, c, "target");
  const pins = absolutePins(view, routeIntent(c));
  return pins.length || routeIntent(c).mode === "manual"
    ? [{ x: a.x, y: a.y }, ...pins, { x: b.x, y: b.y }]
    : [a, { x: (a.x + b.x) / 2, y: a.y }, { x: (a.x + b.x) / 2, y: b.y }, b];
}
export function pathLabel(points: Point[], label?: Routing["label"]): Point {
  const lengths = points
    .slice(1)
    .map((p, i) => Math.hypot(p.x - points[i].x, p.y - points[i].y));
  let distance = lengths.reduce((a, b) => a + b, 0) * (label?.t ?? 0.5);
  for (let i = 0; i < lengths.length; i++) {
    if (distance <= lengths[i] || i === lengths.length - 1) {
      const t = lengths[i] ? distance / lengths[i] : 0;
      return {
        x: points[i].x + (points[i + 1].x - points[i].x) * t + (label?.dx ?? 0),
        y: points[i].y + (points[i + 1].y - points[i].y) * t + (label?.dy ?? 0),
      };
    }
    distance -= lengths[i];
  }
  return points[0] ?? { x: 0, y: 0 };
}
export const svgPath = (points: Point[]) =>
  points.map((p, i) => `${i ? "L" : "M"}${p.x},${p.y}`).join(" ");
export function attachmentFromHandle(handle?: string | null): Attachment {
  if (!handle) return { mode: "auto" };
  const key = handle.replace(/^(source|target):/, "");
  return sides.includes(key as any)
    ? { mode: "side", side: key as (typeof sides)[number] }
    : { mode: "port", portId: key };
}
export function attachmentHandle(
  a: Attachment | undefined,
  end: "source" | "target",
): string | undefined {
  return a?.mode === "port"
    ? `${end}:${a.portId}`
    : a?.mode === "side"
      ? `${end}:${a.side}`
      : undefined;
}
export function moveRoutePoint(
  view: View,
  c: DiagramConnection,
  index: number,
  point: Point,
): Routing {
  const r = JSON.parse(JSON.stringify(routeIntent(c))) as Routing;
  const pin = r.points[index];
  if (!pin) return r;
  const o = pin.frameId ? absolutePosition(view, pin.frameId) : { x: 0, y: 0 };
  r.points[index] = { ...pin, x: point.x - o.x, y: point.y - o.y };
  r.mode = r.mode === "manual" ? "manual" : "guided";
  r.resolved = undefined;
  return r;
}
/** Insert constraints at their path order, keeping already pinned bends. */
export function insertRoutePoints(
  view: View,
  c: DiagramConnection,
  segment: number,
  points: Point[],
): Routing {
  const r = JSON.parse(JSON.stringify(routeIntent(c))) as Routing,
    path = connectionPath(view, c);
  const lengthAt = (p: Point) => {
    let d = 0,
      best = Infinity,
      at = 0;
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i],
        dx = b.x - a.x,
        dy = b.y - a.y,
        l = Math.hypot(dx, dy),
        t = l
          ? Math.max(
              0,
              Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (l * l)),
            )
          : 0,
        dist = Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t);
      if (dist < best) {
        best = dist;
        at = d + l * t;
      }
      d += l;
    }
    return at;
  };
  const before = points.length
    ? lengthAt(points[0])
    : path
        .slice(1, segment + 1)
        .reduce(
          (d, p, i) => d + Math.hypot(p.x - path[i].x, p.y - path[i].y),
          0,
        );
  let index = absolutePins(view, r).findIndex(
    (p) => lengthAt(p) > before + 0.01,
  );
  if (index < 0) index = r.points.length;
  r.points.splice(index, 0, ...points.map((p) => ({ ...p, id: uid() })));
  r.mode = r.mode === "manual" ? "manual" : "guided";
  r.resolved = undefined;
  return r;
}
export interface Box {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}
export function inside(p: Point, b: Box, margin = 0) {
  return (
    p.x > b.x - margin + 0.01 &&
    p.x < b.x + b.width + margin - 0.01 &&
    p.y > b.y - margin + 0.01 &&
    p.y < b.y + b.height + margin - 0.01
  );
}
export function crosses(a: Point, b: Point, r: Box, margin = 0) {
  // Slab intersection with the open rectangle (works for manual diagonals too).
  let lo = 0,
    hi = 1;
  for (const [p, d, min, max] of [
    [a.x, b.x - a.x, r.x - margin + 0.01, r.x + r.width + margin - 0.01],
    [a.y, b.y - a.y, r.y - margin + 0.01, r.y + r.height + margin - 0.01],
  ]) {
    if (Math.abs(d) < 1e-8) {
      if (p <= min || p >= max) return false;
    } else {
      const t1 = (min - p) / d,
        t2 = (max - p) / d;
      lo = Math.max(lo, Math.min(t1, t2));
      hi = Math.min(hi, Math.max(t1, t2));
      if (lo >= hi) return false;
    }
  }
  return lo < hi;
}
