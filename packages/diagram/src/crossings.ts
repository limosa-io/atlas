import type { Point } from "../../core/src/model.js";

export const crossingGapRadius = 8;
type Route = { id: string; points: Point[] };

/** Presentation-only underpasses. Later connections pass over earlier ones. */
export function crossingGaps(
  routes: Route[],
  bridges = new Map<string, Point[]>(),
): Map<string, Point[]> {
  const result = new Map<string, Point[]>();
  // Most connector pairs occupy disjoint areas. Reject those before the
  // segment intersection work repeated for each routed drag frame.
  const bounds = routes.map(({ points }) => {
    let left = Infinity,
      top = Infinity,
      right = -Infinity,
      bottom = -Infinity;
    for (const { x, y } of points) {
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    return { left, right, top, bottom };
  });
  for (let i = 0; i < routes.length; i++) {
    const gaps: Point[] = [];
    const a = routes[i].points;
    for (let j = i + 1; j < routes.length; j++) {
      const first = bounds[i],
        second = bounds[j];
      if (
        first.right < second.left ||
        second.right < first.left ||
        first.bottom < second.top ||
        second.bottom < first.top
      )
        continue;
      const b = routes[j].points;
      for (let s = 1; s < a.length; s++) {
        const p = a[s - 1],
          dx = a[s].x - p.x,
          dy = a[s].y - p.y;
        const length = Math.hypot(dx, dy);
        for (let t = 1; t < b.length; t++) {
          const q = b[t - 1],
            ex = b[t].x - q.x,
            ey = b[t].y - q.y;
          const otherLength = Math.hypot(ex, ey);
          const cross = dx * ey - dy * ex;
          if (Math.abs(cross) < 1e-8) continue; // Parallel or overlapping.
          const u = ((q.x - p.x) * ey - (q.y - p.y) * ex) / cross;
          const v = ((q.x - p.x) * dy - (q.y - p.y) * dx) / cross;
          // Keep corners, shared endpoints, junctions and arrowheads intact.
          if (
            u * length <= 10 ||
            (1 - u) * length <= 10 ||
            v * otherLength <= 10 ||
            (1 - v) * otherLength <= 10
          )
            continue;
          const point = { x: p.x + u * dx, y: p.y + u * dy };
          const over = bridges.get(routes[j].id) ?? [];
          if (!over.some((g) => Math.hypot(g.x - point.x, g.y - point.y) < 0.1))
            over.push(point);
          bridges.set(routes[j].id, over);
          if (!gaps.some((g) => Math.hypot(g.x - point.x, g.y - point.y) < 0.1))
            gaps.push(point);
        }
      }
    }
    result.set(routes[i].id, gaps);
  }
  return result;
}

export function routeBounds(points: Point[]) {
  const xs = points.map((p) => p.x),
    ys = points.map((p) => p.y);
  const x = Math.min(0, ...xs) - 20,
    y = Math.min(0, ...ys) - 20;
  return {
    x,
    y,
    width: Math.max(0, ...xs) - x + 20,
    height: Math.max(0, ...ys) - y + 20,
  };
}

/** Curve the overpassing line within the transparent gap in the other line. */
export function bridgePath(points: Point[], bridges: Point[] = []) {
  if (!points.length) return "";
  let path = `M${points[0].x},${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (!length) continue;
    const dx = (b.x - a.x) / length,
      dy = (b.y - a.y) / length;
    const hits = bridges
      .map((p) => ({ p, t: (p.x - a.x) * dx + (p.y - a.y) * dy }))
      .filter(
        ({ p, t }) =>
          t > 6 &&
          t < length - 6 &&
          Math.abs((p.x - a.x) * dy - (p.y - a.y) * dx) < 0.1,
      )
      .sort((a, b) => a.t - b.t);
    let previous = -Infinity;
    for (const { p, t } of hits) {
      if (t - previous < 16) continue;
      previous = t;
      // A cubic arch, six units high, returning to the original route.
      path += ` L${p.x - dx * 6},${p.y - dy * 6} C${p.x - dx * 6 - dy * 8},${p.y - dy * 6 + dx * 8} ${p.x + dx * 6 - dy * 8},${p.y + dy * 6 + dx * 8} ${p.x + dx * 6},${p.y + dy * 6}`;
    }
    path += ` L${b.x},${b.y}`;
  }
  return path;
}
