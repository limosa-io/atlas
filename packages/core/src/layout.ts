import { layerOf, type Model, type View } from "./schemas.js";
import { countRouteCrossings } from "./crossing-reduction.js";
import { markerClearance, routeIntent } from "./routing-geometry.js";
import { descendants } from "./nesting.js";
export type LayoutStrategy = "flow" | "grid" | "archimate";
export const layoutStrategies = [
  { id: "flow", label: "Relationship flow" },
  { id: "grid", label: "Grid" },
  { id: "archimate", label: "ArchiMate layers" },
] as const;

function arrangeBands(
  nodes: View["nodes"],
  elements: Model["elements"],
  gap: number,
) {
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
      x += n.width + gap;
    }
    width = Math.max(width, x);
    y += Math.max(...row.map((n) => n.height)) + gap + 50;
  }
  y = 0;
  for (const n of nodes.filter((n) => band(n) === "Motivation")) {
    results.push({ id: n.id, x: width ? width + gap : 0, y });
    y += n.height + gap;
  }
  return { children: results };
}
function arrangeGrid(nodes: View["nodes"], gap: number) {
  const columns = Math.ceil(Math.sqrt(nodes.length));
  const width = Math.max(...nodes.map((n) => n.width)) + gap;
  const height = Math.max(...nodes.map((n) => n.height)) + gap;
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
  route?: (view: View) => Promise<View> | View,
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

  const place = async (gap: number, alternate = false) => {
    const candidate = structuredClone(view);
    await placeNodes(
      candidate,
      included,
      engine,
      direction,
      strategy,
      elements,
      gap,
      alternate,
    );
    return candidate;
  };
  const roomy = markerClearance * 3;
  // Bound repeated full-scene solves. Large diagrams get clear lanes in one pass.
  if (view.nodes.length > 100 || view.connections.length > 60)
    return place(roomy);
  let best = await place(50);
  if (!route || !view.connections.length || !included.size) return best;
  let score = layoutScore(await route(best));
  const geometry = (v: View) =>
    JSON.stringify(v.nodes.map((n) => [n.x, n.y, n.width, n.height]));
  const seen = new Set([geometry(best)]);
  for (const [gap, alternate] of [
    [roomy, false],
    [50, true],
    [roomy, true],
    [roomy * 1.5, false],
  ] as const) {
    if (!score.conflicts && !score.crossings && !score.bends) break;
    if (gap > roomy && !score.conflicts) break;
    const candidate = await place(gap, alternate);
    const key = geometry(candidate);
    if (seen.has(key)) continue;
    seen.add(key);
    const next = layoutScore(await route(candidate));

    if (
      (next.conflicts - score.conflicts ||
        next.crossings - score.crossings ||
        next.cost - score.cost) < 0
    ) {
      best = candidate;
      score = next;
    }
  }
  return best;
}

function layoutScore(view: View) {
  const paths = view.connections.map((c) => c.routing?.resolved ?? []);
  let length = 0,
    bends = 0;
  for (const path of paths) {
    bends += Math.max(0, path.length - 2);
    for (let i = 1; i < path.length; i++)
      length += Math.hypot(
        path[i].x - path[i - 1].x,
        path[i].y - path[i - 1].y,
      );
  }
  return {
    conflicts: view.connections.filter((c) => c.routing?.status === "conflict")
      .length,
    crossings: countRouteCrossings(paths),
    bends,
    // A bend is worth one standard gap between flow layers.
    cost: length + 100 * bends,
  };
}

// Cuthill–McKee ordering keeps linked siblings near one another in a row.
// The traversal only affects placement, never occurrence or paint order.
function neighborOrder(nodes: View["nodes"], edges: View["connections"]) {
  const neighbors = new Map(nodes.map((n) => [n.id, new Set<string>()]));
  for (const { source, target } of edges) {
    if (!neighbors.has(source) || !neighbors.has(target)) continue;
    neighbors.get(source)!.add(target);
    neighbors.get(target)!.add(source);
  }
  const degree = (a: string, b: string) =>
    neighbors.get(a)!.size - neighbors.get(b)!.size;
  const order = new Set<string>();
  for (const start of [...neighbors.keys()].sort(degree)) {
    if (order.has(start)) continue;
    const queue = [start];
    order.add(start);
    for (const id of queue)
      for (const next of [...neighbors.get(id)!].sort(degree)) {
        if (order.has(next)) continue;
        order.add(next);
        queue.push(next);
      }
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));
  return [...order].map((id) => byId.get(id)!);
}

async function placeNodes(
  view: View,
  included: Set<string>,
  engine: Parameters<typeof layoutView>[1],
  direction: string,
  strategy: LayoutStrategy,
  elements: Model["elements"],
  gap: number,
  alternate: boolean,
) {
  const groups = [...new Set(view.nodes.map((n) => n.parentId))];
  const depth = (id?: string): number =>
    id ? 1 + depth(view.nodes.find((n) => n.id === id)?.parentId) : 0;
  groups.sort((a, b) => depth(b) - depth(a));
  for (const parentId of groups) {
    const parent = view.nodes.find((n) => n.id === parentId);
    if (parent?.locked || parent?.collapsed) continue;
    let children = view.nodes.filter(
      (n) => n.parentId === parentId && included.has(n.id) && !n.locked,
    );
    if (!children.length) continue;
    if (alternate && strategy !== "flow")
      children = neighborOrder(children, view.connections);
    const set = new Set(children.map((n) => n.id));
    const graph =
      strategy === "archimate"
        ? arrangeBands(children, elements, gap)
        : strategy === "grid"
          ? arrangeGrid(children, gap)
          : await engine.layout({
              id: "root",
              layoutOptions: {
                "elk.algorithm": "layered",
                "elk.direction": direction,
                "elk.spacing.nodeNode": String(gap),
                "elk.layered.spacing.nodeNodeBetweenLayers": String(gap + 50),
                ...(alternate
                  ? { "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX" }
                  : {}),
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
      ? Math.max(...fixed.map((n) => n.x + n.width)) + gap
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
}
