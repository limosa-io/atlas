import type { View } from "./schemas.js";
import type { Command } from "./command-execution.js";
import { absolutePosition, selectionRoots } from "./nesting.js";
export type Arrangement =
  | "left"
  | "center"
  | "right"
  | "top"
  | "middle"
  | "bottom"
  | "width"
  | "height"
  | "size"
  | "horizontal"
  | "vertical"
  | "front"
  | "back";
export function arrange(
  view: View,
  ids: string[],
  action: Arrangement,
): Command[] {
  const roots = selectionRoots(view, ids);
  if (!roots.length) return [];
  if (roots.some((n) => n.locked))
    throw Error("Unlock the selected objects before arranging them.");
  const primary = roots.find((n) => n.id === ids[0]) ?? roots[0],
    origin = absolutePosition(view, primary.id);
  const axis = action === "horizontal" ? "x" : "y",
    size = axis === "x" ? "width" : "height";
  const sorted = [...roots].sort(
    (a, b) =>
      absolutePosition(view, a.id)[axis] - absolutePosition(view, b.id)[axis],
  );
  const start = absolutePosition(view, sorted[0].id)[axis],
    last = sorted.at(-1)!;
  const gap =
    roots.length > 2
      ? (absolutePosition(view, last.id)[axis] +
          last[size] -
          start -
          roots.reduce((sum, n) => sum + n[size], 0)) /
        (roots.length - 1)
      : 0;
  let cursor = start;
  const distribution = new Map(
    sorted.map((n) => {
      const p = cursor;
      cursor += n[size] + gap;
      return [n.id, p];
    }),
  );
  return roots.map((n, i) => {
    const node = structuredClone(n),
      p = absolutePosition(view, n.id);
    if (action === "left") node.x += origin.x - p.x;
    if (action === "center")
      node.x += origin.x + primary.width / 2 - p.x - n.width / 2;
    if (action === "right") node.x += origin.x + primary.width - p.x - n.width;
    if (action === "top") node.y += origin.y - p.y;
    if (action === "middle")
      node.y += origin.y + primary.height / 2 - p.y - n.height / 2;
    if (action === "bottom")
      node.y += origin.y + primary.height - p.y - n.height;
    if (action === "width" || action === "size")
      node.width = Math.max(
        primary.width,
        ...view.nodes
          .filter((c) => c.parentId === n.id)
          .map((c) => c.x + c.width + 24),
      );
    if (action === "height" || action === "size")
      node.height = Math.max(
        primary.height,
        ...view.nodes
          .filter((c) => c.parentId === n.id)
          .map((c) => c.y + c.height + 24),
      );
    if ((action === "horizontal" || action === "vertical") && roots.length > 2)
      node[axis] += distribution.get(n.id)! - p[axis];
    if (action === "front" || action === "back") {
      const orders = view.nodes
        .filter((c) => c.parentId === n.parentId)
        .map((c) => Number(c.style.zOrder ?? 0));
      node.style.zOrder =
        action === "front"
          ? Math.max(0, ...orders) + 1 + i
          : Math.min(0, ...orders) - roots.length + i;
    }
    if (node.parentId && (node.x < 0 || node.y < 0))
      throw Error(
        "This arrangement would move objects outside their container. Unnest them first.",
      );
    return { type: "putOccurrence" as const, viewId: view.id, node };
  });
}
