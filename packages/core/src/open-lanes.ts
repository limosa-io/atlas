import type { Point } from "./schemas.js";
import { vectors, markerClearance, type Box } from "./routing-geometry.js";
import { laneSpacing } from "./route-cleanup.js";
import { simplifyRoute } from "./route-editing.js";

type End = Point & { side: keyof typeof vectors };
type Wall = { left: number; right: number; top: number; bottom: number };
export function escapePoint(p: End) {
  return {
    x: p.x + markerClearance * vectors[p.side].x,
    y: p.y + markerClearance * vectors[p.side].y,
  };
}

// Each connector segment is a wall in this search. Compress empty space
// into the gaps between lane boundaries, keeping a cell for every gap so
// even thin obstacles block rays between two adjacent coordinates.
export function openRoute(
  starts: End[],
  ends: End[],
  boxes: Box[],
  others: Point[][],
  limit: number,
  budget: { cells: number },
) {
  if (!starts.length || !ends.length) return;
  const walls: Wall[] = boxes.map((b) => ({
    left: b.x - 16,
    right: b.x + b.width + 16,
    top: b.y - 16,
    bottom: b.y + b.height + 16,
  }));
  for (const path of others)
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1],
        b = path[i];
      walls.push({
        left: Math.min(a.x, b.x) - laneSpacing,
        right: Math.max(a.x, b.x) + laneSpacing,
        top: Math.min(a.y, b.y) - laneSpacing,
        bottom: Math.max(a.y, b.y) + laneSpacing,
      });
    }
  const exits = [...starts, ...ends].map(escapePoint);
  const xs = [
    ...new Set([
      ...walls.flatMap((w) => [w.left, w.right]),
      ...exits.map((p) => p.x),
    ]),
  ].sort((a, b) => a - b);
  const ys = [
    ...new Set([
      ...walls.flatMap((w) => [w.top, w.bottom]),
      ...exits.map((p) => p.y),
    ]),
  ].sort((a, b) => a - b);
  const width = xs.length;
  const size = width * ys.length;
  budget.cells -= size;
  if (size > 35000 || budget.cells < 0) return;
  const blocked = new Uint8Array(4 * size);
  for (const wall of walls) {
    const l = 2 * xs.indexOf(wall.left) + 1,
      r = 2 * xs.indexOf(wall.right);
    const stop = 2 * ys.indexOf(wall.bottom);
    for (let y = 2 * ys.indexOf(wall.top) + 1; y < stop; y++) {
      blocked.fill(1, y * 2 * width + l, y * 2 * width + r);
    }
  }
  const index = (p: Point) => ys.indexOf(p.y) * width + xs.indexOf(p.x);
  const position = (id: number) => ({
    x: xs[id % width],
    y: ys[Math.floor(id / width) % ys.length],
  });
  const targets = new Map(ends.map((p) => [index(escapePoint(p)), p]));
  // Two states per intersection, one for each outgoing axis. A negative
  // parent identifies the source slot. Positive costs keep parents acyclic.
  const costs = new Float64Array(2 * size).fill(Infinity);
  const parent = new Int32Array(2 * size);
  let frontier: number[] = [];
  for (const [i, p] of starts.entries()) {
    const k = index(escapePoint(p));
    if (blocked[Math.floor(k / width) * 4 * width + 2 * (k % width)]) continue;
    for (const id of [k, k + size]) {
      costs[id] = markerClearance;
      parent[id] = -i - 1;
      frontier.push(id);
    }
  }
  const queued = new Uint8Array(2 * size);
  let best: Point[] | undefined;
  // Relax all visible turns along each free ray. A turn costs 20 model
  // units, matching the base router. Keep the best complete path only.
  for (let turn = 0; turn < 12 && frontier.length; turn++) {
    const next: number[] = [];
    for (const id of frontier) {
      const k = id % size,
        x = k % width,
        y = Math.floor(k / width);
      const goal = targets.get(k);
      if (goal && costs[id] + markerClearance < limit) {
        const path: Point[] = [goal];
        let node = id;
        while (node >= 0) {
          path.push(position(node));
          node = parent[node];
        }
        const start = starts[-node - 1];
        path.push(start);
        const trial = simplifyRoute(path.reverse());
        const outward = (end: End, p: Point) =>
          (p.x - end.x) * vectors[end.side].x +
          (p.y - end.y) * vectors[end.side].y;
        if (
          trial.length >= 2 &&
          outward(start, trial[1]) >= markerClearance &&
          outward(goal, trial.at(-2)!) >= markerClearance
        ) {
          best = trial;
          limit = costs[id] + markerClearance;
        }
      }
      const horizontal = id < size;
      const coords = horizontal ? xs : ys;
      const start = horizontal ? x : y;
      const cell = 4 * y * width + 2 * x;
      for (const sign of [-1, 1]) {
        if (parent[id] < 0) {
          const normal = vectors[starts[-parent[id] - 1].side];
          if (sign * (horizontal ? normal.x : normal.y) < 0) continue;
        }
        const step = sign * (horizontal ? 1 : width);
        const delta = sign * (horizontal ? 1 : 2 * width);
        let cursor = cell,
          target = horizontal ? k + size : k;
        for (let i = start + sign; i >= 0 && i < coords.length; i += sign) {
          if (blocked[cursor + delta] || blocked[cursor + 2 * delta]) break;
          cursor += 2 * delta;
          target += step;
          const length = Math.abs(coords[i] - coords[start]);
          const score = costs[id] + length + 20;
          if (score + markerClearance >= limit) break;
          if (length < 12 || score >= costs[target]) continue;
          costs[target] = score;
          parent[target] = id;
          if (queued[target] !== turn + 1) {
            next.push(target);
            queued[target] = turn + 1;
          }
        }
      }
    }
    frontier = next;
  }
  return best;
}
