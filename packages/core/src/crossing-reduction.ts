import { minimizeCrossings } from "./route-combinations.js";
import { openRoute, escapePoint } from "./open-lanes.js";
import type { DiagramConnection, Point, View } from "./schemas.js";
import { absolutePosition, isNestedConnection } from "./nesting.js";
import { hiddenNodes } from "./editor.js";
import {
  crosses,
  markerClearance,
  sides,
  vectors,
  type Box,
} from "./routing-geometry.js";
import { laneSpacing } from "./route-cleanup.js";

type End = Point & { side: (typeof sides)[number] };
function bounds(points: Point[]) {
  let left = Infinity,
    top = Infinity,
    right = -Infinity,
    bottom = -Infinity;
  for (const p of points) {
    left = Math.min(left, p.x);
    right = Math.max(right, p.x);
    top = Math.min(top, p.y);
    bottom = Math.max(bottom, p.y);
  }
  return { left, top, right, bottom };
}
type Line = {
  edge: DiagramConnection;
  points: Point[];
  bounds: ReturnType<typeof bounds>;
};
const distance = (a: Point, b: Point) =>
  Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// A real crossing lies inside both segments. Reject alternatives that
// disguise a crossing by touching a bend or sharing a parallel lane.
function intersections(
  path: Point[],
  other: Point[],
  mode: "all" | "visible" | "candidate",
  previous?: Point[],
  previousOther?: Point[],
  sharedLegs?: [number, number],
) {
  const strict = mode === "candidate";
  let count = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i],
      dx = b.x - a.x,
      dy = b.y - a.y;
    for (let j = 1; j < other.length; j++) {
      const c = other[j - 1],
        d = other[j],
        ex = d.x - c.x,
        ey = d.y - c.y;
      // Slot exchanges reuse the untouched points. An existing tight
      // approach at the far end must not veto an unrelated local fix.
      if (
        previous &&
        a === previous[i - 1] &&
        b === previous[i] &&
        (!previousOther ||
          (c === previousOther[j - 1] && d === previousOther[j]))
      )
        continue;
      const det = dx * ey - dy * ex;
      if (Math.abs(det) < 1e-8) {
        if (strict && (dx === 0 || dy === 0)) {
          const along = dx === 0 ? "y" : "x",
            across = along === "x" ? "y" : "x";
          const gap = Math.abs(a[across] - c[across]);
          if (gap >= laneSpacing) continue;
          const lo = Math.max(
            Math.min(a[along], b[along]),
            Math.min(c[along], d[along]),
          );
          const hi = Math.min(
            Math.max(a[along], b[along]),
            Math.max(c[along], d[along]),
          );
          if (lo >= hi) continue;
          if (!previous || gap === 0) return Infinity;
          // Reordering a full side reuses its existing (possibly compressed)
          // slots. This exemption applies only to the two boundary legs.
          if (sharedLegs?.[0] === i && sharedLegs[1] === j) continue;
          // An already tight parallel run may shrink, never expand.
          const covers = (old: Point[], k: number, p: Point) =>
            old[k - 1][across] === p[across] &&
            Math.min(old[k - 1][along], old[k][along]) <= lo &&
            Math.max(old[k - 1][along], old[k][along]) >= hi;
          if (
            !covers(previous, i, a) ||
            (previousOther && !covers(previousOther, j, c))
          )
            return Infinity;
        }
        continue;
      }
      const u = ((c.x - a.x) * ey - (c.y - a.y) * ex) / det;
      const v = ((c.x - a.x) * dy - (c.y - a.y) * dx) / det;
      if (u < 0 || v < 0 || u > 1 || v > 1) continue;
      if (
        mode !== "all" &&
        (Math.min(u, 1 - u) * distance(a, b) <= 10 ||
          Math.min(v, 1 - v) * Math.hypot(ex, ey) <= 10)
      ) {
        if (strict) {
          // Extending or shortening the opposite end of the run does not
          // change a crossing already close to its stationary bend.
          if (!previous) return Infinity;
          const x = a.x + u * dx,
            y = a.y + u * dy;
          const clearance = (p: Point, q: Point) =>
            Math.min(
              Math.hypot(p.x - x, p.y - y),
              Math.hypot(q.x - x, q.y - y),
            );
          const preserved = (
            p: Point,
            q: Point,
            old: Point[] | undefined,
            k: number,
          ) => {
            if (!old) return true;
            const start = old[k - 1],
              end = old[k];
            return (
              ((start.x === end.x &&
                x === start.x &&
                (y - start.y) * (y - end.y) < 0) ||
                (start.y === end.y &&
                  y === start.y &&
                  (x - start.x) * (x - end.x) < 0)) &&
              clearance(p, q) >= Math.min(10, clearance(start, end))
            );
          };
          if (
            !preserved(a, b, previous, i) ||
            !preserved(c, d, previousOther, j)
          )
            return Infinity;
          count++;
        }
        continue;
      }
      if (u > 0 && u < 1 && v > 0 && v < 1) count++;
    }
  }
  return count;
}

/** Interior intersections including those too close to a bend for a bridge. */
export function countRouteCrossings(paths: Point[][]) {
  let count = 0;
  for (let i = 0; i < paths.length; i++)
    for (let j = 0; j < i; j++)
      count += intersections(paths[i], paths[j], "all");
  return count;
}

function attachments(
  line: Line,
  end: "source" | "target",
  box: Box,
  others: Line[],
) {
  const { edge, points } = line;
  const p = end === "source" ? points[0] : points.at(-1)!;
  const q = end === "source" ? points[1] : points.at(-2)!;
  const side =
    q.x > p.x ? "right" : q.x < p.x ? "left" : q.y > p.y ? "bottom" : "top";

  const occupied: Point[] = [];
  for (const other of others) {
    if (other.edge.source === box.id) occupied.push(other.points[0]);
    if (other.edge.target === box.id) occupied.push(other.points.at(-1)!);
  }
  return availableSlots(edge, end, box, { ...p, side }, occupied);
}

function availableSlots(
  edge: DiagramConnection,
  end: "source" | "target",
  box: Box,
  p: End,
  occupied: Point[],
) {
  const result = [p];
  const intent = edge.routing?.[end];
  if (intent && intent.mode !== "auto") return result;
  for (const side of sides) {
    const normal = vectors[side];
    const span = normal.x ? box.height : box.width;
    const margin = Math.min(16, span / 4);
    // Keep the existing point first. Try the centre and free slots on either side.
    for (const t of [span / 2, margin, span - margin]) {
      const point = {
        side,
        x: box.x + (normal.x ? (normal.x > 0 ? box.width : 0) : t),
        y: box.y + (normal.y ? (normal.y > 0 ? box.height : 0) : t),
      };
      if (
        distance(p, point) < 0.01 ||
        occupied.some((o) => Math.hypot(o.x - point.x, o.y - point.y) < 24)
      )
        continue;
      result.push(point);
    }
  }
  return result;
}

// A failed libavoid solve has no reliable first/last segment. Start with
// the allocated sides, including explicit ports, before trying vacant slots.
export function retryAutomaticRoute(
  edge: DiagramConnection,
  ends: { source: End; target: End },
  boxes: Box[],
  occupied: Map<string, Point[]>,
  budget: { cells: number },
) {
  // Moving the connector cannot resolve overlapping shapes.
  for (const box of boxes) {
    if (box.id !== edge.source && box.id !== edge.target) continue;
    if (
      boxes.some(
        (other) =>
          other !== box &&
          box.x < other.x + other.width &&
          box.x + box.width > other.x &&
          box.y < other.y + other.height &&
          box.y + box.height > other.y,
      )
    )
      return;
  }
  const { source: a, target: b } = ends;
  const facing = (p: End, q: End) => {
    const v = vectors[p.side];
    return (q.x - p.x) * v.x + (q.y - p.y) * v.y >= markerClearance;
  };
  // Opposing shape buffers may overlap even when the straight run
  // has room for a marker and never enters either shape.
  if (
    (a.x === b.x || a.y === b.y) &&
    facing(a, b) &&
    facing(b, a) &&
    clearPath([a, b], edge, boxes)
  )
    return [a, b];

  if (budget.cells <= 0) return;
  const slots = (end: "source" | "target") => {
    const box = boxes.find((b) => b.id === edge[end])!;
    return availableSlots(
      edge,
      end,
      box,
      ends[end],
      occupied.get(box.id) ?? [],
    ).filter(
      (p) =>
        !boxes.some(
          (other) => other !== box && crosses(p, escapePoint(p), other, 16),
        ),
    );
  };
  const path = openRoute(
    slots("source"),
    slots("target"),
    boxes,
    [],
    Infinity,
    budget,
  );
  if (path && clearPath(path, edge, boxes)) return path;
}

function cost(points: Point[], bendCost = 20) {
  let score = (points.length - 2) * bendCost;
  for (let i = 1; i < points.length; i++)
    score += distance(points[i - 1], points[i]);
  return score;
}

function clearPath(
  path: Point[],
  edge: DiagramConnection,
  boxes: Box[],
  previous?: Point[],
) {
  const relaxed = edge.routing?.status === "conflict";
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1],
      b = path[i];
    const unchanged = previous && a === previous[i - 1] && b === previous[i];
    if (
      !unchanged &&
      ((a.x !== b.x && a.y !== b.y) || distance(a, b) < (relaxed ? 2 : 12))
    )
      return false;
    if (!unchanged) {
      // Orthogonal segments intersect an open rectangle exactly when their
      // bounds overlap it. Avoid the general diagonal slab test in this loop.
      const left = Math.min(a.x, b.x),
        right = Math.max(a.x, b.x);
      const top = Math.min(a.y, b.y),
        bottom = Math.max(a.y, b.y);
      for (const box of boxes) {
        const margin =
          (relaxed ||
          (box.id === edge.source && i === 1) ||
          (box.id === edge.target && i === path.length - 1)
            ? 0
            : 16) - 0.01;
        if (
          right > box.x - margin &&
          left < box.x + box.width + margin &&
          bottom > box.y - margin &&
          top < box.y + box.height + margin
        )
          return false;
      }
    }
    for (let j = 1; j < i - 1; j++) {
      if (
        unchanged &&
        path[j - 1] === previous[j - 1] &&
        path[j] === previous[j]
      )
        continue;
      if (intersections([a, b], [path[j - 1], path[j]], "candidate"))
        return false;
    }
  }
  return true;
}

function accept(line: Line, path: Point[]) {
  const r = line.edge.routing!;
  line.points = path.map(({ x, y }) => ({ x, y }));
  line.bounds = bounds(line.points);
  r.resolved = line.points;
  r.signature =
    r.status === "conflict"
      ? undefined
      : JSON.stringify([
          line.points[0],
          line.points.at(-1),
          r.mode,
          r.style,
          [],
        ]);
  line.edge.bendpoints = line.points.slice(1, -1);
}

// At a shared side, the innermost turn must take the first slot in
// the direction of travel. Reassign the occupied slots together so
// a full side can be untangled without a vacant intermediate position.
function orderTurns(eligible: Line[], lines: Line[], boxes: Box[]) {
  type Turn = {
    line: Line;
    end: "source" | "target";
    axis: "x" | "y";
    direction: number;
  };
  const groups = new Map<string, Turn[]>();
  for (const line of eligible) {
    const { edge, points } = line;
    if (points.length < 3) continue;
    for (const end of ["source", "target"] as const) {
      if (edge.routing![end]?.mode === "port") continue;
      const [p, q, r] = end === "source" ? points : points.slice(-3).reverse();
      const axis = p.x === q.x ? "x" : "y";
      const direction = Math.sign(q[axis] - r[axis]);
      const key = JSON.stringify([
        edge[end],
        axis,
        Math.sign(q.x - p.x || q.y - p.y),
        direction,
      ]);
      const group = groups.get(key) ?? [];
      group.push({ line, end, axis, direction });
      groups.set(key, group);
    }
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue;
    const { axis, direction } = group[0];
    const turns = group
      .map(({ line, end }) => {
        const path =
          end === "source"
            ? line.points.slice()
            : line.points.slice().reverse();
        return { line, end, path, depth: distance(path[0], path[1]) };
      })
      .sort(
        (a, b) =>
          a.depth - b.depth || direction * (a.path[0][axis] - b.path[0][axis]),
      );
    const slots = turns
      .map((t) => t.path[0][axis])
      .sort((a, b) => direction * (a - b));
    const changes = new Map<Line, Point[]>();
    for (const [i, { line, end, path }] of turns.entries()) {
      if (path[0][axis] === slots[i]) continue;
      path[0] = { ...path[0], [axis]: slots[i] };
      path[1] = { ...path[1], [axis]: slots[i] };
      if (direction * (slots[i] - path[2][axis]) <= 0) {
        changes.clear();
        break;
      }
      changes.set(line, end === "source" ? path : path.reverse());
    }
    if (!changes.size) continue;
    const node = group[0].line.edge[group[0].end];
    const terminal = (l: Line) =>
      l.edge.source === node
        ? 1
        : l.edge.target === node
          ? l.points.length - 1
          : -1;
    let before = 0,
      after = 0;
    for (const [line, path] of changes) {
      if (
        (path[1] !== line.points[1] &&
          distance(path[0], path[1]) < markerClearance) ||
        (path.at(-2) !== line.points.at(-2) &&
          distance(path.at(-1)!, path.at(-2)!) < markerClearance) ||
        !clearPath(path, line.edge, boxes, line.points)
      ) {
        after = Infinity;
        break;
      }
      for (const other of lines) {
        if (
          other === line ||
          (changes.has(other) && other.edge.id < line.edge.id)
        )
          continue;
        const next = changes.get(other);
        before += intersections(line.points, other.points, "all", path, next);
        after += intersections(
          path,
          next ?? other.points,
          "candidate",
          line.points,
          next && other.points,
          [terminal(line), terminal(other)],
        );
        if (!Number.isFinite(after)) break;
      }
      if (!Number.isFinite(after)) break;
    }
    if (after < before) for (const [line, path] of changes) accept(line, path);
  }
}

// Compact a disposable trial path in place. Escape stubs and channel
// coordinates often coincide. Avoid cloning points for every rejected trial.
function compact(path: Point[]) {
  let n = 0;
  for (const p of path) {
    while (n >= 2) {
      const a = path[n - 2],
        b = path[n - 1];
      if (!((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y)))
        break;
      n--;
    }
    if (!n || p.x !== path[n - 1].x || p.y !== path[n - 1].y) path[n++] = p;
  }
  path.length = n;
  return path;
}

function crossings(
  line: Line,
  lines: Line[],
  skip?: Line,
  visibleOnly = false,
) {
  let hits = 0;
  const { left, right, top, bottom } = line.bounds;
  for (const other of lines) {
    const b = other.bounds;
    if (
      line === other ||
      other === skip ||
      b.left > right ||
      b.right < left ||
      b.top > bottom ||
      b.bottom < top
    )
      continue;
    hits += intersections(
      line.points,
      other.points,
      visibleOnly ? "visible" : "all",
    );
  }
  return hits;
}

type Candidate = { hits: number; cost: number; points: Point[] };
function search(
  line: Line,
  lines: Line[],
  boxes: Box[],
  budget: number,
  hits: number,
  {
    movable,
    simplify = false,
  }: { movable?: Set<Line>; simplify?: boolean } = {},
) {
  const best: Candidate = { hits, cost: Infinity, points: line.points };
  const blocked = new Map<Line, Candidate>();
  let tried = 0;
  const others = lines.filter((o) => o !== line);
  const source = boxes.find((b) => b.id === line.edge.source)!;
  const target = boxes.find((b) => b.id === line.edge.target)!;
  const free = (p: End, own: Box) => {
    const exit = escapePoint(p);
    return (
      !boxes.some((box) => box !== own && crosses(p, exit, box, 16)) &&
      !others.some(
        (o) =>
          !movable?.has(o) &&
          intersections([p, exit], o.points, "candidate") >= hits,
      )
    );
  };
  const starts = attachments(line, "source", source, others).filter((p) =>
    free(p, source),
  );
  const ends = attachments(line, "target", target, others).filter((p) =>
    free(p, target),
  );
  if (!starts.length || !ends.length) return { best, blocked, tried };
  const maxCost = 2 * cost(line.points) + 320;
  // A simpler route must earn any extra distance by removing bends.
  // Prefer existing slots and centred attachments when both are clear.
  const penalty = (points: Point[]) => cost(points, 100);
  const originalCost = penalty(line.points);
  const preference = (p: End, current: Point, box: Box) =>
    distance(p, current) === 0
      ? 0
      : vectors[p.side].x
        ? Math.abs(p.y - box.y - box.height / 2)
        : Math.abs(p.x - box.x - box.width / 2);

  function consider(s: End, t: End, points: Point[]) {
    if (tried >= budget) return;
    const path = compact(points);
    if (path.length < 2) return;
    tried++;
    if (
      simplify &&
      (path.length >= line.points.length || penalty(path) > originalCost)
    )
      return;
    const score = simplify
      ? penalty(path) +
        1.1 *
          (preference(s, line.points[0], source) +
            preference(t, line.points.at(-1)!, target))
      : cost(path);
    if (score > maxCost || (!best.hits && score >= best.cost)) return;
    const outward = (end: End, p: Point) =>
      (p.x - end.x) * vectors[end.side].x + (p.y - end.y) * vectors[end.side].y;
    if (
      outward(s, path[1]) < markerClearance ||
      outward(t, path.at(-2)!) < markerClearance
    )
      return;
    if (!clearPath(path, line.edge, boxes)) return;
    const area = bounds(path);
    let count = 0,
      worst = 0,
      blocker: Line | undefined;
    for (const o of others) {
      const b = o.bounds;
      if (
        area.right + laneSpacing < b.left ||
        area.left - laneSpacing > b.right ||
        area.bottom + laneSpacing < b.top ||
        area.top - laneSpacing > b.bottom
      )
        continue;
      const n = intersections(path, o.points, "candidate");
      // Keep the strongest removable conflict separate. This also handles
      // an overlap (infinite penalty) without subtracting infinities.
      if (movable?.has(o) && n > worst) {
        count += worst;
        worst = n;
        blocker = o;
      } else count += n;
      if (count >= hits || count > best.hits) return;
    }
    if (blocker && count + worst >= hits) {
      const saved = blocked.get(blocker);
      if (
        !saved ||
        count < saved.hits ||
        (count === saved.hits && score < saved.cost)
      )
        blocked.set(blocker, { hits: count, cost: score, points: path });
      return;
    }
    count += worst;
    if (count < best.hits || (count === best.hits && score < best.cost)) {
      best.hits = count;
      best.cost = score;
      best.points = path;
    }
  }
  // Prefer low-bend alternatives. Search outside obstacle boundaries as well
  // so a pair of opposed fixed ports can bypass a transverse connector.
  const channels = (axis: "x" | "y") => {
    const mid = (starts[0][axis] + ends[0][axis]) / 2;
    return [
      ...new Set([
        mid,
        ...boxes.flatMap((b) => [
          b[axis] - markerClearance,
          b[axis] + (axis === "x" ? b.width : b.height) + markerClearance,
        ]),
      ]),
    ]
      .sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid) || a - b)
      .slice(0, 16);
  };
  const pairs = starts
    .flatMap((s) =>
      ends.map((t) => ({ s, t, a: escapePoint(s), b: escapePoint(t) })),
    )
    .sort((p, q) => distance(p.a, p.b) - distance(q.a, q.b));
  for (const { s, t, a, b } of pairs) {
    if (tried >= budget) break;
    if (simplify && line.points.length <= 4) {
      // Only a straight segment or one elbow can improve a two-bend path.
      const horizontal = vectors[s.side].x !== 0;
      if (horizontal !== (vectors[t.side].x !== 0)) {
        consider(s, t, [
          s,
          horizontal ? { x: t.x, y: s.y } : { x: s.x, y: t.y },
          t,
        ]);
      } else if (horizontal ? s.y === t.y : s.x === t.x) {
        consider(s, t, [s, t]);
      }
      continue;
    }
    consider(s, t, [s, a, { x: a.x, y: b.y }, b, t]);
    consider(s, t, [s, a, { x: b.x, y: a.y }, b, t]);
  }
  // A straight or single-turn route never needs an intermediate channel.
  if (simplify && (line.points.length <= 4 || best.points.length <= 3))
    return { best, blocked, tried };
  const xs = channels("x"),
    ys = channels("y");
  // Reject channels behind a port before constructing a trial. In those
  // cases compacting the stub would reverse the endpoint direction.
  function channel(
    { s, t, a, b }: (typeof pairs)[number],
    axis: "x" | "y",
    value: number,
  ) {
    const perpendicular = axis === "x" ? "y" : "x";
    if (a[perpendicular] === b[perpendicular]) return;
    if (
      (value - a[axis]) * vectors[s.side][axis] < 0 ||
      (value - b[axis]) * vectors[t.side][axis] < 0
    )
      return;
    if (axis === "x")
      consider(s, t, [s, a, { x: value, y: a.y }, { x: value, y: b.y }, b, t]);
    else
      consider(s, t, [s, a, { x: a.x, y: value }, { x: b.x, y: value }, b, t]);
  }
  for (let i = 0; i < Math.max(xs.length, ys.length) && tried < budget; i++) {
    for (const pair of pairs) {
      if (tried >= budget) break;
      if (i < xs.length) channel(pair, "x", xs[i]);
      if (i < ys.length) channel(pair, "y", ys[i]);
    }
  }
  if (best.hits)
    for (const pair of pairs) {
      if (tried >= budget) break;
      for (const delta of [-laneSpacing, laneSpacing]) {
        for (const x of xs) channel(pair, "x", x + delta);
        for (const y of ys) channel(pair, "y", y + delta);
      }
    }
  return { best, blocked, tried };
}

/** Reduce crossings first, then remove bends without adding crossings. */
export function reduceCrossings(view: View) {
  if (!view.connections.length) return;
  const hidden = hiddenNodes(view);
  const lines: Line[] = [];
  const anchored = new Set<string>();
  for (const edge of view.connections) {
    anchored.add(edge.source);
    anchored.add(edge.target);
    const points = edge.routing?.resolved;
    if (
      points &&
      points.length >= 2 &&
      !hidden.has(edge.source) &&
      !hidden.has(edge.target) &&
      !isNestedConnection(view, edge)
    )
      lines.push({ edge, points, bounds: bounds(points) });
  }
  const containers = new Set(view.nodes.map((n) => n.parentId));
  const boxes = view.nodes.map((n) => ({
    id: n.id,
    ...absolutePosition(view, n.id),
    width: n.width,
    height: containers.has(n.id) ? Math.min(40, n.height) : n.height,
  }));
  const leaves = new Set(
    boxes.map((b) => b.id).filter((id) => !containers.has(id)),
  );
  const nested = view.nodes.some((n) => n.parentId);
  const automatic = lines.filter(({ edge }) => {
    const r = edge.routing!;
    return (
      r.mode === "automatic" &&
      r.style === "orthogonal" &&
      !r.points.length &&
      edge.source !== edge.target &&
      !anchored.has(edge.id) &&
      (r.containerPolicy !== "avoid" || !nested) &&
      leaves.has(edge.source) &&
      leaves.has(edge.target)
    );
  });
  const eligible = automatic.filter(
    ({ edge }) => edge.routing!.status === "ok",
  );
  orderTurns(eligible, lines, boxes);
  // Move longer runs before asking short local links to make detours.
  eligible.sort(
    (a, b) =>
      cost(b.points) - cost(a.points) || a.edge.id.localeCompare(b.edge.id),
  );
  let budget = Math.min(
    16000,
    Math.floor(1000000 / (boxes.length + lines.length)),
  );
  let rerouted = false;
  let attempted = false;

  for (const line of eligible) {
    if (budget <= 0) break;
    const hits = crossings(line, lines);
    if (!hits) continue;
    attempted = true;
    const { best, tried } = search(
      line,
      lines,
      boxes,
      Math.min(3500, budget),
      hits,
    );
    budget -= tried;
    if (
      best.hits < hits &&
      (!best.hits || best.hits <= crossings(line, lines, undefined, true))
    ) {
      accept(line, best.points);
      rerouted = true;
    }
  }
  if (attempted) {
    if (rerouted) orderTurns(eligible, lines, boxes);
    reroutePairs(eligible, lines, boxes);
    optimizeGroup(eligible, lines, boxes);
  }
  straightenFacing(eligible, lines, boxes);
  simplifyRoutes(eligible, lines, boxes);
  // Fallback routes are solved individually. Give their shared corridors
  // first choice of space before displacing any normally routed line.
  const conflicts = automatic.filter(
    ({ edge }) => edge.routing!.status === "conflict",
  );
  separateRuns([...conflicts, ...eligible], lines, boxes);
}

// Compare only the common span. A crossing or a single shared corner
// does not reserve a parallel lane.
function parallelGap(a: Point, b: Point, others: Line[]) {
  const axis = a.x === b.x ? "x" : "y";
  const along = axis === "x" ? "y" : "x";
  const lo = Math.min(a[along], b[along]),
    hi = Math.max(a[along], b[along]);
  let gap = Infinity;
  for (const { points } of others) {
    for (let j = 1; j < points.length; j++) {
      const c = points[j - 1],
        d = points[j];
      if (
        c[axis] === d[axis] &&
        Math.min(c[along], d[along]) < hi &&
        Math.max(c[along], d[along]) > lo
      )
        gap = Math.min(gap, Math.abs(c[axis] - a[axis]));
    }
  }
  return gap;
}

// A shared run has no transverse intersection, so the crossing pass can
// leave it untouched. Slide just that run before trying a different route.
function separateRuns(eligible: Line[], lines: Line[], boxes: Box[]) {
  const byId = new Map(boxes.map((box) => [box.id, box]));
  const minimumGap = laneSpacing / 2;
  const work = lines.reduce((sum, line) => sum + line.points.length, 0);
  let budget = 4_000_000;
  for (const line of eligible) {
    const { edge } = line;
    const relaxed = edge.routing!.status === "conflict";
    const others = lines.filter((o) => o !== line);
    // Conflict endpoints are reattached on projection. Move only interior
    // runs so that saved bends and the displayed endpoints stay aligned.
    for (
      let i = relaxed ? 2 : 1;
      i < line.points.length - (relaxed ? 1 : 0);
      i++
    ) {
      const path = line.points,
        a = path[i - 1],
        b = path[i];
      const axis = a.x === b.x ? "x" : "y";
      const along = axis === "x" ? "y" : "x";
      if (a[axis] !== b[axis] || a[along] === b[along]) continue;
      budget -= work;
      if (budget < 0) return;
      if (parallelGap(a, b, others) >= minimumGap) continue;
      const fits = (end: "source" | "target", p: Point) => {
        if (edge.routing![end]?.mode === "port") return false;
        const box = byId.get(edge[end])!;
        const span = axis === "x" ? box.width : box.height;
        const margin = Math.min(16, span / 4);
        return (
          p[axis] >= box[axis] + margin &&
          p[axis] <= box[axis] + span - margin &&
          !others.some(
            (o) =>
              (o.edge.source === box.id && distance(o.points[0], p) < 12) ||
              (o.edge.target === box.id && distance(o.points.at(-1)!, p) < 12),
          )
        );
      };
      let best: Point[] | undefined;
      let score = Infinity;
      const spacing = relaxed ? minimumGap : laneSpacing;
      for (const step of [1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6]) {
        const n = a[axis] + step * spacing;
        budget -= work;
        if (budget < 0) return;
        const trial = path.slice();
        trial[i - 1] = { ...a, [axis]: n };
        trial[i] = { ...b, [axis]: n };
        if (parallelGap(trial[i - 1], trial[i], others) < spacing) continue;
        if (i === 1 ? !fits("source", trial[0]) : !keepsDirection(i - 2, i - 1))
          continue;
        if (
          i === path.length - 1
            ? !fits("target", trial[i])
            : !keepsDirection(i + 1, i)
        )
          continue;
        function keepsDirection(k: number, j: number) {
          const delta = path[j][axis] - path[k][axis];
          const min = relaxed
            ? 2
            : k === 0 || k === path.length - 1
              ? markerClearance
              : 12;
          const length = Math.sign(delta) * (n - path[k][axis]);
          // An extended neighbouring leg must also have a free lane.
          return (
            length >= min &&
            (length <= Math.abs(delta) ||
              parallelGap(path[j], trial[j], others) >= minimumGap)
          );
        }
        if (!clearPath(trial, edge, boxes, path)) continue;
        let count = 0;
        for (const other of others) {
          if ((budget -= other.points.length) < 0) return;
          const all = intersections(trial, other.points, "all");
          // Prefer intersections with room for a visible bridge.
          count += 2 * all - intersections(trial, other.points, "visible");
          if (count >= score) break;
        }
        // Offsets are nearest first, so keep the first tie.
        if (count < score) {
          score = count;
          best = trial;
          if (!score) break;
        }
      }
      if (best) accept(line, best);
      else if (!relaxed) {
        // A pinned end or a narrow corridor may require changing sides.
        const { best: alternative, tried } = search(
          line,
          lines,
          boxes,
          800,
          crossings(line, lines) + 2,
        );
        budget -= tried * lines.length;
        if (alternative.points !== path) {
          accept(line, alternative.points);
          break;
        }
      }
    }
  }
}

// Allocate facing connectors together. A side shared with an extra incoming
// line often has tighter spacing than the opposite side. Moving one endpoint
// at a time cannot use the spare space held by the other parallel lines.
function straightenFacing(eligible: Line[], lines: Line[], boxes: Box[]) {
  const byId = new Map(boxes.map((box) => [box.id, box]));
  type Lane = { line: Line; low: number; high: number; ideal: number };
  const groups = new Map<string, { axis: "x" | "y"; lanes: Lane[] }>();
  for (const line of eligible) {
    const { edge, points } = line;
    const a = points[0],
      b = points.at(-1)!;
    const horizontal = a.y === points[1].y;
    const along = horizontal ? "x" : "y";
    const axis = horizontal ? "y" : "x";
    const delta = b[along] - a[along];
    if (
      Math.abs(delta) < markerClearance ||
      b[axis] !== points.at(-2)![axis] ||
      (points[1][along] - a[along]) * delta <= 0 ||
      (b[along] - points.at(-2)![along]) * delta <= 0
    )
      continue;
    const range = (end: "source" | "target", p: Point) => {
      if (edge.routing![end]?.mode === "port") return [p[axis], p[axis]];
      const box = byId.get(edge[end])!;
      const span = horizontal ? box.height : box.width;
      const margin = Math.min(16, span / 4);
      return [box[axis] + margin, box[axis] + span - margin];
    };
    const source = range("source", a),
      target = range("target", b);
    const low = Math.max(source[0], target[0]),
      high = Math.min(source[1], target[1]);
    if (low > high) continue;
    const key = JSON.stringify(
      delta > 0
        ? [edge.source, edge.target, axis]
        : [edge.target, edge.source, axis],
    );
    const group = groups.get(key) ?? { axis, lanes: [] };
    group.lanes.push({
      line,
      low,
      high,
      ideal: Math.max(low, Math.min(high, (a[axis] + b[axis]) / 2)),
    });
    groups.set(key, group);
  }
  for (const { axis, lanes } of groups.values()) {
    if (!lanes.some(({ line }) => line.points.length > 2)) continue;
    const members = new Set(lanes.map((l) => l.line));
    const others = lines.filter((line) => !members.has(line));
    const along = axis === "y" ? "x" : "y";
    // Preserve the order and clearance of unrelated endpoints on both faces.
    for (const lane of lanes) {
      for (const end of ["source", "target"] as const) {
        const id = lane.line.edge[end];
        const p = lane.line.points.at(end === "source" ? 0 : -1)!;
        for (const other of others) {
          for (const side of ["source", "target"] as const) {
            if (other.edge[side] !== id) continue;
            const q = other.points.at(side === "source" ? 0 : -1)!;
            if (q[along] !== p[along]) continue;
            const gap = Math.min(24, Math.abs(p[axis] - q[axis]));
            if (q[axis] < p[axis]) lane.low = Math.max(lane.low, q[axis] + gap);
            else lane.high = Math.min(lane.high, q[axis] - gap);
          }
        }
      }
    }
    lanes.sort(
      (a, b) =>
        a.ideal - b.ideal || a.line.edge.id.localeCompare(b.line.edge.id),
    );
    // Propagate the latest possible positions backwards, then place each
    // line as close to its old midpoint as the remaining space permits.
    const allowed = lanes.reduce(
      (n, l) => n + crossings(l.line, others, undefined, true),
      0,
    );
    for (const gap of [24, 22, 20, 18, 16, 14, 12]) {
      const limits = lanes.map((l) => l.high);
      for (let i = limits.length - 2; i >= 0; i--)
        limits[i] = Math.min(limits[i], limits[i + 1] - gap);
      let last = -Infinity;
      const paths: Point[][] = [];
      let hits = 0;
      for (const [i, lane] of lanes.entries()) {
        const low = Math.max(last + gap, lane.low);
        if (low > limits[i]) break;
        last = Math.max(low, Math.min(limits[i], lane.ideal));
        const { points, edge } = lane.line;
        const path = [
          { ...points[0], [axis]: last },
          { ...points.at(-1)!, [axis]: last },
        ];
        if (
          boxes.some(
            (box) =>
              box.id !== edge.source &&
              box.id !== edge.target &&
              crosses(path[0], path[1], box, markerClearance),
          )
        )
          break;
        for (const other of others) {
          hits += intersections(path, other.points, "candidate");
          if (hits > allowed) break;
        }
        if (hits > allowed) break;
        paths.push(path);
      }
      if (paths.length === lanes.length) {
        lanes.forEach(({ line }, i) => accept(line, paths[i]));
        break;
      }
      if (lanes.length === 1) break;
    }
  }
}

// Crossings alone leave even an isolated dogleg untouched. Allow ties on
// crossings here, but only when the replacement removes at least one bend.
function simplifyRoutes(eligible: Line[], lines: Line[], boxes: Box[]) {
  let remaining = Math.min(
    30000,
    Math.floor(2000000 / (boxes.length + lines.length)),
  );
  for (const line of eligible) {
    if (remaining <= 0) break;
    if (line.points.length <= 2) continue;
    // Strict candidate checks exclude crossings near bends, so each new
    // intersection is visible. Cap both counts at the old visible count.
    const visible = crossings(line, lines, undefined, true);
    const { best, tried } = search(
      line,
      lines,
      boxes,
      Math.min(800, remaining),
      visible + 1,
      { simplify: true },
    );
    remaining -= Math.max(tried, 32);
    if (best.points.length < line.points.length && best.hits <= visible)
      accept(line, best.points);
  }
}

// Plan alternatives without committing the order in which the lines were
// drawn. A route may borrow space from several neighbours simultaneously.
function optimizeGroup(eligible: Line[], lines: Line[], boxes: Box[]) {
  const crossed = eligible.filter((line) => crossings(line, lines));
  if (!crossed.length) return;
  const selected = new Set(crossed);
  const group = [
    ...crossed,
    ...eligible.filter((line) => !selected.has(line)),
  ].slice(0, 16);
  const fixed = lines.filter((o) => !group.includes(o));
  const pools = group.map((line) => [line.points]);
  const budget = { cells: 1200000 };
  const slots = group.map((line) => {
    const others = lines.filter((o) => o !== line);
    const ends = (end: "source" | "target") =>
      attachments(
        line,
        end,
        boxes.find((b) => b.id === line.edge[end])!,
        others,
      );
    return { start: ends("source"), end: ends("target") };
  });
  function propose(line: Line, others: Line[]) {
    if (budget.cells <= 0) return;
    const i = group.indexOf(line);
    const free = (p: End) => {
      const exit = escapePoint(p);
      return !others.some((o) =>
        intersections([p, exit], o.points, "candidate"),
      );
    };
    const path = openRoute(
      slots[i].start.filter(free),
      slots[i].end.filter(free),
      boxes,
      others.map((o) => o.points),
      2 * cost(line.points) + 320,
      budget,
    );
    if (
      !path ||
      path.length < 2 ||
      !clearPath(path, line.edge, boxes) ||
      others.some((o) => intersections(path, o.points, "candidate"))
    )
      return;
    if (
      distance(path[0], path[1]) < markerClearance ||
      distance(path.at(-1)!, path.at(-2)!) < markerClearance
    )
      return;
    const pool = pools[i];
    if (
      !pool.some(
        (p) =>
          p.length === path.length &&
          p.every((q, i) => distance(q, path[i]) < 0.01),
      )
    )
      pool.push(path);
    return { ...line, points: path };
  }
  // First try to preserve every other path. Then grow three provisional
  // layouts, treating already placed connectors as obstacles.
  for (const line of crossed.slice(0, group.length))
    propose(
      line,
      lines.filter((o) => o !== line),
    );
  for (const order of [
    group,
    group.slice().reverse(),
    group.slice().sort((a, b) => cost(a.points) - cost(b.points)),
  ]) {
    const others = fixed.slice();
    for (const line of order) {
      const option = propose(line, others);
      if (option) others.push(option);
    }
  }
  // Temporarily lift a neighbour to discover paths through its lane.
  // The combination search below checks whether that lane can be freed.
  for (const line of group) {
    if (!selected.has(line) && line.points.length < 3) continue;
    for (const ignore of group) {
      if (ignore === line) continue;
      if (
        ignore.bounds.right + 80 < line.bounds.left ||
        ignore.bounds.left - 80 > line.bounds.right ||
        ignore.bounds.bottom + 80 < line.bounds.top ||
        ignore.bounds.top - 80 > line.bounds.bottom
      )
        continue;
      propose(
        line,
        lines.filter((o) => o !== line && o !== ignore),
      );
    }
  }
  const costs = pools.map((pool) => pool.map((path) => cost(path)));
  // All immutable geometry is represented by one compulsory option.
  costs.unshift([0]);
  const result = minimizeCrossings(
    costs,
    (i, a, j, b) => {
      const line = group[i - 1];
      if (!j)
        return a
          ? [0, 0]
          : [crossings(line, fixed), crossings(line, fixed, undefined, true)];
      const p = pools[i - 1][a],
        q = pools[j - 1][b];
      if (!a && !b)
        return [intersections(p, q, "all"), intersections(p, q, "visible")];
      // Preserve compressed spacing at already crowded endpoints. Two new
      // endpoints cannot independently claim the same free slot.
      if (a && b)
        for (const u of [0, -1])
          for (const v of [0, -1]) {
            const x = p.at(u)!,
              y = q.at(v)!;
            if (
              Math.hypot(x.x - y.x, x.y - y.y) < 24 &&
              (distance(x, line.points.at(u)!) ||
                distance(y, group[j - 1].points.at(v)!))
            )
              return [Infinity, Infinity];
          }
      const hits = intersections(p, q, "candidate");
      return [hits, hits];
    },
    8000,
  );
  for (const [i, line] of group.entries())
    if (result.choice[i + 1]) accept(line, pools[i][result.choice[i + 1]]);
}
function reroutePairs(eligible: Line[], lines: Line[], boxes: Box[]) {
  const movable = new Set(eligible);
  // Bounded rip-up and reroute. A route may be blocked by a neighbour
  // which has no crossings of its own. Score both against the same scene,
  // and commit neither until their combined crossing count improves.
  const remaining = eligible
    .map((line) => ({ line, hits: crossings(line, lines) }))
    .filter((item) => item.hits)
    .sort((a, b) => b.hits - a.hits);
  let pairBudget = Math.min(
    13000,
    Math.floor(600000 / (boxes.length + lines.length)),
  );
  for (const { line } of remaining) {
    if (pairBudget <= 0) break;
    const hits = crossings(line, lines);
    if (!hits) continue;
    const { best, blocked, tried } = search(
      line,
      lines,
      boxes,
      Math.min(2400, pairBudget),
      hits,
      { movable },
    );
    pairBudget -= tried;
    if (
      best.hits < hits &&
      (!best.hits || best.hits <= crossings(line, lines, undefined, true))
    ) {
      accept(line, best.points);
      continue;
    }
    for (const [other, trial] of [...blocked].sort(
      (a, b) => a[1].hits - b[1].hits || a[1].cost - b[1].cost,
    )) {
      if (pairBudget <= 0) break;
      // Count the intersection between the pair only once. The replacement
      // must lower total crossings without increasing visible bridges. The
      // search limit is exclusive, and the trial already uses some of it.
      const limit =
        Math.min(
          hits + crossings(other, lines, line),
          1 +
            crossings(line, lines, undefined, true) +
            crossings(other, lines, line, true),
        ) - trial.hits;
      if (limit <= 0) continue;
      const scene = lines.map((o) =>
        o === line
          ? { ...line, points: trial.points, bounds: bounds(trial.points) }
          : o,
      );
      const result = search(
        other,
        scene,
        boxes,
        Math.min(1400, pairBudget),
        limit,
      );
      pairBudget -= result.tried;
      if (result.best.hits >= limit) continue;
      accept(line, trial.points);
      accept(other, result.best.points);
      break;
    }
  }
  if (remaining.length) orderTurns(eligible, lines, boxes);
}
