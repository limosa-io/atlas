import type { View } from "./schemas.js";
import { crosses, markerClearance, type Box } from "./routing-geometry.js";

const maxJog = 12;
export const laneSpacing = 8;

/** A short sideways step between two parallel runs can often be folded
 * into the next turn. Only the strip swept by the second run changes.
 * Check both directions so the first and last attachments stay fixed. */
export function removeShortJogs(view: View, boxes: Box[], clearance: number) {
  for (const edge of view.connections) {
    const r = edge.routing;
    if (
      r?.mode !== "automatic" ||
      r.style !== "orthogonal" ||
      r.points.length ||
      r.status !== "ok" ||
      !r.resolved ||
      r.resolved.length < 5
    )
      continue;
    const points = r.resolved;
    const originalLength = points.length;
    for (let pass = 0; pass < 2; pass++) {
      if (pass) points.reverse();
      for (let i = 1; i + 3 < points.length; i++) {
        const a = points[i - 1],
          b = points[i],
          c = points[i + 1],
          d = points[i + 2],
          e = points[i + 3];
        const across = b.y === c.y ? "x" : "y";
        const along = across === "x" ? "y" : "x";
        if (
          b[along] !== c[along] ||
          Math.abs(b[across] - c[across]) > maxJog ||
          a[across] !== b[across] ||
          c[across] !== d[across] ||
          d[along] !== e[along] ||
          (b[along] - a[along]) * (d[along] - c[along]) <= 0
        )
          continue;
        const remaining = e[across] - b[across];
        if (
          remaining * (e[across] - d[across]) <= 0 ||
          Math.abs(remaining) <
            (i + 3 === points.length - 1 ? markerClearance : maxJog)
        )
          continue;

        const corner = { ...d, [across]: b[across] };
        if (
          boxes.some(
            (box) =>
              crosses(b, corner, box, clearance) ||
              crosses(d, corner, box, clearance),
          )
        )
          continue;

        // Preserve the lanes chosen by the shared solve. Include non-adjacent
        // segments of this same connector to prevent accidental self-crossings.
        const strip = {
          id: edge.id,
          x: Math.min(b.x, d.x),
          y: Math.min(b.y, d.y),
          width: Math.abs(d.x - b.x),
          height: Math.abs(d.y - b.y),
        };
        if (
          view.connections.some((other) => {
            const path = other.routing?.resolved;
            return path?.some(
              (p, j) =>
                j > 0 &&
                !(edge === other && j >= i && j <= i + 3) &&
                crosses(path[j - 1], p, strip, laneSpacing),
            );
          })
        )
          continue;

        points.splice(i, 3, corner);
        i = Math.max(0, i - 2);
      }
    }
    points.reverse();
    if (points.length !== originalLength) edge.bendpoints = points.slice(1, -1);
  }
}
