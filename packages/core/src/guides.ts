import type { View } from "./schemas.js";
import { absolutePosition } from "./nesting.js";
export function alignToGuides(
  view: View,
  id: string,
  x: number,
  y: number,
  tolerance = 6,
) {
  const node = view.nodes.find((n) => n.id === id);
  if (!node)
    return { x, y, guides: [] as { axis: "x" | "y"; position: number }[] };
  const origin = node.parentId
    ? absolutePosition(view, node.parentId)
    : { x: 0, y: 0 };
  const guides: { axis: "x" | "y"; position: number }[] = [];
  const result = { x, y };
  for (const axis of ["x", "y"] as const) {
    const size = axis === "x" ? "width" : "height";
    let best = tolerance,
      delta = 0,
      position: number | undefined;
    for (const other of view.nodes.filter(
      (n) => n.parentId === node.parentId && n.id !== id,
    ))
      for (const a of [0, 0.5, 1])
        for (const b of [0, 0.5, 1]) {
          const d =
            other[axis] + other[size] * b - (result[axis] + node[size] * a);
          if (Math.abs(d) < best) {
            best = Math.abs(d);
            delta = d;
            position = origin[axis] + other[axis] + other[size] * b;
          }
        }
    result[axis] += delta;
    if (position !== undefined) guides.push({ axis, position });
  }
  return { ...result, guides };
}
