import type { View } from "./schemas.js";
import { absolutePosition } from "./nesting.js";

export interface AlignmentGuide {
  axis: "x" | "y";
  position: number;
  start: number;
  end: number;
}

export function alignToGuides(
  view: View,
  id: string,
  x: number,
  y: number,
  tolerance = 6,
) {
  const guides: AlignmentGuide[] = [];
  const node = view.nodes.find((n) => n.id === id);
  if (!node) return { x, y, guides };
  const origin = node.parentId
    ? absolutePosition(view, node.parentId)
    : { x: 0, y: 0 };
  const siblings = view.nodes.filter(
    (n) => n.parentId === node.parentId && n.id !== id,
  );
  const result = { x, y };
  for (const axis of ["x", "y"] as const) {
    const size = axis === "x" ? "width" : "height";
    const across = axis === "x" ? "y" : "x";
    const extent = axis === "x" ? "height" : "width";
    let best = Infinity,
      delta = 0,
      guide: AlignmentGuide | undefined;
    // Prefer an edge over a line through the labels on equally sized boxes.
    for (const other of siblings)
      for (const a of [0, 1, 0.5])
        for (const b of [0, 1, 0.5]) {
          const position = other[axis] + other[size] * b;
          const d = position - (result[axis] + node[size] * a);
          const distance = Math.abs(d);
          if (distance > tolerance || distance > best) continue;
          if (distance < best) {
            best = distance;
            delta = d;
            guide = {
              axis,
              position: origin[axis] + position,
              start: origin[across] + other[across],
              end: origin[across] + other[across] + other[extent],
            };
          } else if (guide && guide.position === origin[axis] + position) {
            guide.start = Math.min(guide.start, origin[across] + other[across]);
            guide.end = Math.max(
              guide.end,
              origin[across] + other[across] + other[extent],
            );
          }
        }
    result[axis] += delta;
    if (guide) guides.push(guide);
  }
  for (const guide of guides) {
    const across = guide.axis === "x" ? "y" : "x";
    const start = origin[across] + result[across];
    guide.start = Math.min(guide.start, start);
    guide.end = Math.max(
      guide.end,
      start + node[across === "x" ? "width" : "height"],
    );
  }
  return { ...result, guides };
}
