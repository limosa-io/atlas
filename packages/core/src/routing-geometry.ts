import {
  uid,
  type Attachment,
  type DiagramConnection,
  type Point,
  type Routing,
  type View,
} from "./schemas.js";
import { absolutePosition } from "./nesting.js";
// Largest selected marker (12 × 2.5) plus a short visible tail.
export const markerClearance = 32;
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
/** Explicit rerouting always releases both ends. Ordinary edits keep their intent. */
export function rerouteConnection(
  c: DiagramConnection,
  {
    preservePoints = false,
    orthogonal = false,
  }: { preservePoints?: boolean; orthogonal?: boolean } = {},
): DiagramConnection {
  const intent = routeIntent(c);
  const keep =
    preservePoints && (intent.mode !== "automatic" || intent.points.length > 0);
  return {
    ...c,
    bendpoints: keep ? c.bendpoints : [],
    routing: {
      ...intent,
      source: { mode: "auto" },
      target: { mode: "auto" },
      mode: keep ? intent.mode : "automatic",
      style: orthogonal && !keep ? "orthogonal" : intent.style,
      points: keep ? intent.points : [],
      resolved: undefined,
      signature: undefined,
      status: undefined,
      message: undefined,
    },
  };
}
/** Drop route constraints when a connector is attached to a different occurrence. */
export function automaticReconnectionRouting(c: DiagramConnection): Routing {
  return {
    ...routeIntent(c),
    mode: "automatic",
    points: [],
    resolved: undefined,
    signature: undefined,
    status: undefined,
    message: undefined,
  };
}
// The crossing pass may have selected a different side or slot. Use that
// boundary point for handles and subsequent edits while it still fits the box.
// New automatic solves deliberately start from the scene's default allocation.
function resolvedAttachment(
  view: View,
  c: DiagramConnection,
  end: "source" | "target",
) {
  const r = c.routing;
  if (
    r?.status !== "ok" ||
    r.style !== "orthogonal" ||
    r[end]?.mode === "port" ||
    !r.resolved ||
    r.resolved.length < 2
  )
    return;
  const node = view.nodes.find((n) => n.id === c[end]);
  if (!node) return;
  const { x, y } = absolutePosition(view, node.id);
  const p = end === "source" ? r.resolved[0] : r.resolved.at(-1)!;
  const q = end === "source" ? r.resolved[1] : r.resolved.at(-2)!;
  if (p.x < x || p.x > x + node.width || p.y < y || p.y > y + node.height)
    return;
  const side = sides.find((side) => {
    const v = vectors[side];
    return v.x
      ? p.x === (v.x < 0 ? x : x + node.width) && (q.x - p.x) * v.x > 0
      : p.y === (v.y < 0 ? y : y + node.height) && (q.y - p.y) * v.y > 0;
  });
  if (side && (r[end]?.mode !== "side" || r[end].side === side))
    return { x: p.x, y: p.y, side };
}
function baseAttachmentPoint(
  view: View,
  c: DiagramConnection,
  end: "source" | "target",
) {
  if (c.routing?.mode === "guided" && c.routing.points.length) {
    const saved = resolvedAttachment(view, c, end);
    if (saved) return saved;
  }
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
  const automatic = routeIntent(c).mode === "automatic";
  const horizontalFacing =
    automatic &&
    other &&
    (op.x >= pos.x + n.width || pos.x >= op.x + other.width) &&
    Math.max(
      pos.y + Math.min(16, n.height / 4),
      op.y + Math.min(16, other.height / 4),
    ) <=
      Math.min(
        pos.y + n.height - Math.min(16, n.height / 4),
        op.y + other.height - Math.min(16, other.height / 4),
      );
  const verticalFacing =
    automatic &&
    other &&
    (op.y >= pos.y + n.height || pos.y >= op.y + other.height) &&
    Math.max(
      pos.x + Math.min(16, n.width / 4),
      op.x + Math.min(16, other.width / 4),
    ) <=
      Math.min(
        pos.x + n.width - Math.min(16, n.width / 4),
        op.x + other.width - Math.min(16, other.width / 4),
      );
  const side =
    port?.side ??
    (a?.mode === "side"
      ? a.side
      : c.source === c.target
        ? end === "source"
          ? "right"
          : "top"
        : horizontalFacing
          ? dx >= 0
            ? "right"
            : "left"
          : verticalFacing
            ? dy >= 0
              ? "bottom"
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
/** Allocate a separate boundary position to every movable endpoint on a side.
 * Order by the opposite shape's position to avoid unnecessary fan crossings.
 * Named ports and manual geometry reserve their positions instead of moving.
 */
function spacedAttachmentPoint(
  view: View,
  c: DiagramConnection,
  end: "source" | "target",
  incident: DiagramConnection[],
) {
  const base = baseAttachmentPoint(view, c, end);
  const node = view.nodes.find((n) => n.id === c[end]);
  const fixed = (edge: DiagramConnection, endpoint: "source" | "target") =>
    edge.routing?.[endpoint]?.mode === "port" ||
    routeIntent(edge).mode === "manual";
  if (!node || fixed(c, end)) return base;
  const vertical = base.side === "left" || base.side === "right";
  const origin = absolutePosition(view, node.id);
  const start = vertical ? origin.y : origin.x;
  const span = vertical ? node.height : node.width;
  const movable: { id: string; end: "source" | "target"; order: number }[] = [];
  const reserved: number[] = [];
  for (const edge of incident) {
    for (const endpoint of ["source", "target"] as const) {
      if (edge[endpoint] !== node.id) continue;
      const p = baseAttachmentPoint(view, edge, endpoint);
      if (p.side !== base.side) continue;
      if (fixed(edge, endpoint)) {
        reserved.push((vertical ? p.y : p.x) - start);
        continue;
      }
      const other = baseAttachmentPoint(
        view,
        edge,
        endpoint === "source" ? "target" : "source",
      );
      movable.push({
        id: edge.id,
        end: endpoint,
        order: vertical ? other.y : other.x,
      });
    }
  }
  movable.sort(
    (a, b) =>
      a.order - b.order ||
      a.id.localeCompare(b.id) ||
      a.end.localeCompare(b.end),
  );
  const index = movable.findIndex((p) => p.id === c.id && p.end === end);
  if (index < 0 || (movable.length === 1 && !reserved.length)) return base;
  reserved.sort((a, b) => a - b);
  const margin = Math.min(16, span / 4),
    low = margin,
    high = span - margin;
  const place = (gap: number, first: number) => {
    const result: number[] = [];
    for (let i = 0; i < movable.length; i++) {
      let value = i ? result[i - 1] + gap : first;
      for (const pin of reserved)
        if (value > pin - gap && value < pin + gap) value = pin + gap;
      if (value > high + 1e-6) return undefined;
      result.push(value);
    }
    return result;
  };
  // Prefer 24 model units between markers. Crowded/small shapes compress only
  // as much as necessary, never moving a named port or growing the shape.
  let gap = 24;
  if (!place(gap, low)) {
    let min = 0,
      max = gap;
    for (let i = 0; i < 24; i++) {
      const mid = (min + max) / 2;
      if (place(mid, low)) min = mid;
      else max = mid;
    }
    gap = min;
  }
  const positions =
    place(gap, Math.max(low, (span - (movable.length - 1) * gap) / 2)) ??
    place(gap, low)!;
  return {
    ...base,
    ...(vertical
      ? { y: start + positions[index] }
      : { x: start + positions[index] }),
  };
}
/** Cache only within one immutable routing scene. Neighbour spacing must
 * be recomputed after any change to a shape, port or incident connector. */
export function createAttachmentResolver(view: View, boxes: Box[]) {
  const adjacency = new Map<string, DiagramConnection[]>();
  for (const edge of view.connections) {
    for (const id of new Set([edge.source, edge.target])) {
      const edges = adjacency.get(id) ?? [];
      edges.push(edge);
      adjacency.set(id, edges);
    }
  }
  const incident = (id: string) => adjacency.get(id) ?? [];
  const cache = {
    source: new Map<string, ReturnType<typeof spacedAttachmentPoint>>(),
    target: new Map<string, ReturnType<typeof spacedAttachmentPoint>>(),
  };
  function spaced(edge: DiagramConnection, end: "source" | "target") {
    const saved = cache[end].get(edge.id);
    if (saved) return saved;
    const point = spacedAttachmentPoint(view, edge, end, incident(edge[end]));
    cache[end].set(edge.id, point);
    return point;
  }
  return (edge: DiagramConnection) =>
    attachmentPair(view, edge, spaced, incident, boxes);
}
export function attachmentPoint(
  view: View,
  c: DiagramConnection,
  end: "source" | "target",
) {
  if (c.routing?.mode === "automatic") {
    const saved = resolvedAttachment(view, c, end);
    if (saved) return saved;
  }
  return attachmentPair(
    view,
    c,
    (edge, side) => spacedAttachmentPoint(view, edge, side, view.connections),
    () => view.connections,
  )[end];
}
function attachmentObstacles(
  view: View,
  c: DiagramConnection,
  intent: Routing,
) {
  const permitted = new Set([c.source, c.target]);
  for (const id of [c.source, c.target]) {
    let node = view.nodes.find((n) => n.id === id);
    while (node?.parentId) {
      permitted.add(node.parentId);
      node = view.nodes.find((n) => n.id === node!.parentId);
    }
  }
  const containers = new Set(view.nodes.map((n) => n.parentId));
  return view.nodes
    .filter((n) => n.id !== c.source && n.id !== c.target)
    .map((n) => ({
      ...(n.parentId ? absolutePosition(view, n.id) : { x: n.x, y: n.y }),
      id: n.id,
      width: n.width,
      height:
        containers.has(n.id) &&
        (intent.containerPolicy !== "avoid" || permitted.has(n.id))
          ? Math.min(40, n.height)
          : n.height,
    }));
}

/** Prefer a common coordinate on facing sides when spacing and clearance allow it.
 * Each endpoint can use half the spare space beside its neighbours, so two
 * independently aligned connectors cannot consume the same spacing allowance.
 */
function attachmentPair(
  view: View,
  c: DiagramConnection,
  spaced: (
    edge: DiagramConnection,
    end: "source" | "target",
  ) => ReturnType<typeof spacedAttachmentPoint>,
  incident: (id: string) => DiagramConnection[],
  boxes?: Box[],
) {
  const a = spaced(c, "source"),
    b = spaced(c, "target");
  const original = { source: a, target: b };
  const intent = routeIntent(c);
  if (
    intent.mode !== "automatic" ||
    intent.points.length ||
    c.source === c.target
  )
    return original;
  const horizontal =
    (a.side === "right" && b.side === "left" && a.x < b.x) ||
    (a.side === "left" && b.side === "right" && a.x > b.x);
  const vertical =
    (a.side === "bottom" && b.side === "top" && a.y < b.y) ||
    (a.side === "top" && b.side === "bottom" && a.y > b.y);
  if (!horizontal && !vertical) return original;
  const axis = horizontal ? "y" : "x";
  if (
    a[axis] === b[axis] &&
    boxes &&
    !boxes.some(
      (box) =>
        box.id !== c.source &&
        box.id !== c.target &&
        crosses(a, b, box, markerClearance),
    )
  )
    return original;
  const range = (
    endpoint: "source" | "target",
    p: typeof a,
  ): [number, number] => {
    const node = view.nodes.find((n) => n.id === c[endpoint]);
    if (!node || intent[endpoint]?.mode === "port") return [p[axis], p[axis]];
    const pos = absolutePosition(view, node.id);
    const span = horizontal ? node.height : node.width;
    const margin = Math.min(16, span / 4);
    let low = pos[axis] + margin,
      high = pos[axis] + span - margin;
    for (const edge of incident(node.id)) {
      for (const side of ["source", "target"] as const) {
        if (edge[side] !== node.id || (edge.id === c.id && side === endpoint))
          continue;
        const other = spaced(edge, side);
        if (other.side !== p.side) continue;
        const distance = Math.abs(other[axis] - p[axis]);
        const gap = Math.min(24, distance);
        if (other[axis] < p[axis])
          low = Math.max(low, (other[axis] + p[axis] + gap) / 2);
        else high = Math.min(high, (other[axis] + p[axis] - gap) / 2);
      }
    }
    return [low, high];
  };
  const ar = range("source", a),
    br = range("target", b);
  const low = Math.max(ar[0], br[0]),
    high = Math.min(ar[1], br[1]);
  if (low > high) return original;
  const obstacles = (boxes ?? attachmentObstacles(view, c, intent)).filter(
    (box) =>
      box.id !== c.source &&
      box.id !== c.target &&
      (horizontal
        ? box.x < Math.max(a.x, b.x) + markerClearance &&
          box.x + box.width > Math.min(a.x, b.x) - markerClearance
        : box.y < Math.max(a.y, b.y) + markerClearance &&
          box.y + box.height > Math.min(a.y, b.y) - markerClearance),
  );
  const ideal = Math.max(low, Math.min(high, (a[axis] + b[axis]) / 2));
  const candidates = [
    ideal,
    low,
    high,
    ...obstacles.flatMap((n) => [
      n[axis] - markerClearance,
      n[axis] + (horizontal ? n.height : n.width) + markerClearance,
    ]),
  ]
    .filter((value) => value >= low && value <= high)
    .sort((x, y) => Math.abs(x - ideal) - Math.abs(y - ideal) || x - y);
  for (const value of candidates) {
    const source = { ...a, [axis]: value },
      target = { ...b, [axis]: value };
    if (!obstacles.some((box) => crosses(source, target, box, markerClearance)))
      return { source, target };
  }
  return original;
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
  if (c.routing?.resolved?.length && c.routing.status !== "conflict")
    return c.routing.resolved;
  const a = attachmentPoint(view, c, "source"),
    b = attachmentPoint(view, c, "target");
  // Failed solves can retain geometry from before a move/resize. Preserve
  // its bends, but never render obsolete endpoints as disconnected lines.
  if (
    c.routing?.status === "conflict" &&
    (c.routing.resolved?.length ?? 0) >= 2
  )
    return [
      { x: a.x, y: a.y },
      ...c.routing!.resolved!.slice(1, -1),
      { x: b.x, y: b.y },
    ];
  const pins = absolutePins(view, routeIntent(c));
  if (pins.length || routeIntent(c).mode === "manual")
    return [{ x: a.x, y: a.y }, ...pins, { x: b.x, y: b.y }];
  // Unsolved previews still leave and enter perpendicular to the chosen sides.
  // Only the router can establish obstacle clearance for the complete scene.
  const av = vectors[a.side],
    bv = vectors[b.side];
  const start = { x: a.x + av.x * 20, y: a.y + av.y * 20 };
  const end = { x: b.x + bv.x * 20, y: b.y + bv.y * 20 };
  const middle =
    av.x && bv.x
      ? [
          { x: (start.x + end.x) / 2, y: start.y },
          { x: (start.x + end.x) / 2, y: end.y },
        ]
      : av.y && bv.y
        ? [
            { x: start.x, y: (start.y + end.y) / 2 },
            { x: end.x, y: (start.y + end.y) / 2 },
          ]
        : av.x
          ? [{ x: end.x, y: start.y }]
          : [{ x: start.x, y: end.y }];
  return [a, start, ...middle, end, b];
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
