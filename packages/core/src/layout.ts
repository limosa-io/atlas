import type { View } from "./schemas.js";
import { descendants } from "./nesting.js";
/** Arrange siblings bottom-up; locked boxes and unselected objects stay stationary. */
export async function layoutView(
  input: View,
  engine: { layout: (graph: any) => Promise<any> },
  direction = "RIGHT",
  ids?: string[],
): Promise<View> {
  const view = structuredClone(input),
    included = ids
      ? descendants(view, ids)
      : new Set(view.nodes.map((n) => n.id));
  const groups = [...new Set(view.nodes.map((n) => n.parentId))];
  const depth = (id?: string): number =>
    id ? 1 + depth(view.nodes.find((n) => n.id === id)?.parentId) : 0;
  groups.sort((a, b) => depth(b) - depth(a));
  for (const parentId of groups) {
    const parent = view.nodes.find((n) => n.id === parentId);
    if (parent?.locked || parent?.collapsed) continue;
    const children = view.nodes.filter(
      (n) => n.parentId === parentId && included.has(n.id) && !n.locked,
    );
    if (!children.length) continue;
    const set = new Set(children.map((n) => n.id));
    const graph = await engine.layout({
      id: "root",
      layoutOptions: {
        "elk.algorithm": "layered",
        "elk.direction": direction,
        "elk.spacing.nodeNode": "50",
        "elk.layered.spacing.nodeNodeBetweenLayers": "100",
      },
      children: children.map((n) => ({
        id: n.id,
        width: n.width,
        height: n.height,
      })),
      edges: view.connections
        .filter((c) => set.has(c.source) && set.has(c.target))
        .map((c) => ({ id: c.id, sources: [c.source], targets: [c.target] })),
    });
    const fixed = view.nodes.filter(
      (n) => n.parentId === parentId && !set.has(n.id),
    );
    // Lay out the selected region beside fixed siblings; never rearrange them.
    const x = fixed.length
      ? Math.max(...fixed.map((n) => n.x + n.width)) + 50
      : parent
        ? 24
        : 40;
    const y = parent ? 64 : 40;
    for (const result of graph.children ?? []) {
      const node = view.nodes.find((n) => n.id === result.id)!;
      node.x = result.x + x;
      node.y = result.y + y;
    }
    if (parent) {
      parent.width = Math.max(
        parent.width,
        ...view.nodes
          .filter((n) => n.parentId === parent.id)
          .map((n) => n.x + n.width + 24),
      );
      parent.height = Math.max(
        parent.height,
        ...view.nodes
          .filter((n) => n.parentId === parent.id)
          .map((n) => n.y + n.height + 24),
      );
    }
  }
  for (const c of view.connections)
    if (c.routing?.mode !== "manual" && c.routing)
      c.routing.signature = undefined;
  return view;
}
