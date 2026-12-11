import { layerOf, type Model, type View } from "./schemas.js";
import { routeIntent } from "./routing-geometry.js";
import { descendants } from "./nesting.js";
export type LayoutStrategy = "flow" | "grid" | "archimate";
export const layoutStrategies = [
  { id: "flow", label: "Relationship flow" },
  { id: "grid", label: "Grid" },
  { id: "archimate", label: "ArchiMate layers" },
] as const;

function arrangeBands(nodes: View["nodes"], elements: Model["elements"]) {
  const types = new Map(elements.map((e) => [e.id, e.type]));
  const band = (n: View["nodes"][number]) =>
    layerOf(types.get(n.elementId ?? "") ?? "");
  const results: { id: string; x: number; y: number }[] = [];
  let y = 0;
  let width = 0;
  for (const layer of [
    "Strategy",
    "Business",
    "Application",
    "Technology",
    "Implementation",
    "Other",
  ]) {
    const row = nodes.filter((n) => band(n) === layer);
    if (!row.length) continue;
    let x = 0;
    for (const n of row) {
      results.push({ id: n.id, x, y });
      x += n.width + 50;
    }
    width = Math.max(width, x);
    y += Math.max(...row.map((n) => n.height)) + 100;
  }
  y = 0;
  for (const n of nodes.filter((n) => band(n) === "Motivation")) {
    results.push({ id: n.id, x: width ? width + 50 : 0, y });
    y += n.height + 50;
  }
  return { children: results };
}
function arrangeGrid(nodes: View["nodes"]) {
  const columns = Math.ceil(Math.sqrt(nodes.length));
  const width = Math.max(...nodes.map((n) => n.width)) + 50;
  const height = Math.max(...nodes.map((n) => n.height)) + 50;
  return {
    children: nodes.map((n, i) => ({
      id: n.id,
      x: (i % columns) * width,
      y: Math.floor(i / columns) * height,
    })),
  };
}
/** Arrange siblings bottom-up; locked boxes and unselected objects stay stationary. */
export async function layoutView(
  input: View,
  engine: { layout: (graph: any) => Promise<any> },
  direction = "RIGHT",
  ids?: string[],
  strategy: LayoutStrategy = "flow",
  elements: Model["elements"] = [],
  automaticRouting = false,
): Promise<View> {
  if (
    strategy === "archimate" &&
    input.nodes.some((n) => n.elementId) &&
    !elements.length
  )
    throw Error("ArchiMate layer layout requires model elements.");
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
    const graph =
      strategy === "archimate"
        ? arrangeBands(children, elements)
        : strategy === "grid"
          ? arrangeGrid(children)
          : await engine.layout({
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
                .map((c) => ({
                  id: c.id,
                  sources: [c.source],
                  targets: [c.target],
                })),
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
  for (const c of view.connections) {
    if (automaticRouting) {
      c.routing = {
        ...routeIntent(c),
        mode: "automatic",
        style: "orthogonal",
        points: [],
        resolved: undefined,
        signature: undefined,
        status: undefined,
        message: undefined,
      };
      c.bendpoints = [];
    }
    if (c.routing?.mode !== "manual" && c.routing)
      c.routing.signature = undefined;
  }
  return view;
}
