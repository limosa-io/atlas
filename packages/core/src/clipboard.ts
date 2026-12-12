import type { Command } from "./command-execution.js";
import { absolutePosition, descendants } from "./nesting.js";
import { uid, type Model, type View, type Point } from "./schemas.js";
/** Include nested objects and connections whose endpoints are both copied. */
export function copyScope(view: View, ids: string[]) {
  const included = descendants(view, ids);
  const nodes = view.nodes.filter((n) => included.has(n.id));
  const covered = new Set(nodes.map((n) => n.id));
  let count = -1;
  while (count !== covered.size) {
    count = covered.size;
    for (const c of view.connections)
      if (covered.has(c.source) && covered.has(c.target)) covered.add(c.id);
  }
  return {
    nodes,
    connections: view.connections.filter((c) => covered.has(c.id)),
  };
}

export function copyOccurrences(
  model: Model,
  viewId: string,
  ids: string[],
  duplicateElements = false,
  placement: number | Point = 32,
): Command[] {
  const view = model.views.find((v) => v.id === viewId)!;
  const { nodes, connections } = copyScope(view, ids);
  if (!nodes.length) return [];
  const map = new Map(
    [...nodes, ...connections].map((item) => [item.id, uid()]),
  );
  const roots = new Map(
    nodes
      .filter((n) => !n.parentId || !map.has(n.parentId))
      .map((n) => [n.id, absolutePosition(view, n.id)]),
  );
  const origins = [...roots.values()];
  const dx =
    typeof placement === "number"
      ? placement
      : placement.x - Math.min(...origins.map((p) => p.x));
  const dy =
    typeof placement === "number"
      ? placement
      : placement.y - Math.min(...origins.map((p) => p.y));
  const concepts = new Map<string, string>();
  for (const n of nodes)
    if (n.elementId)
      concepts.set(n.elementId, duplicateElements ? uid() : n.elementId);
  for (const c of connections)
    if (c.relationshipId && !concepts.has(c.relationshipId))
      concepts.set(
        c.relationshipId,
        duplicateElements ? uid() : c.relationshipId,
      );
  const commands: Command[] = [];
  if (duplicateElements) {
    for (const e of model.elements)
      if (concepts.has(e.id))
        commands.push({
          type: "putElement",
          element: { ...structuredClone(e), id: concepts.get(e.id)! },
        });
    for (const r of model.relationships)
      if (concepts.has(r.id))
        commands.push({
          type: "putRelationship",
          relationship: {
            ...structuredClone(r),
            id: concepts.get(r.id)!,
            source: concepts.get(r.source)!,
            target: concepts.get(r.target)!,
          },
        });
  }
  for (const n of nodes) {
    const root = roots.get(n.id);
    commands.push({
      type: "putOccurrence",
      viewId,
      node: {
        ...structuredClone(n),
        id: map.get(n.id)!,
        elementId: n.elementId ? concepts.get(n.elementId) : undefined,
        parentId: root ? undefined : map.get(n.parentId!),
        nestingRelationshipId:
          !root && n.nestingRelationshipId
            ? concepts.get(n.nestingRelationshipId)
            : undefined,
        x: root ? root.x + dx : n.x,
        y: root ? root.y + dy : n.y,
      },
    });
  }
  for (const c of connections)
    commands.push({
      type: "putConnection",
      viewId,
      connection: {
        ...structuredClone(c),
        id: map.get(c.id)!,
        source: map.get(c.source)!,
        target: map.get(c.target)!,
        relationshipId: c.relationshipId
          ? concepts.get(c.relationshipId)
          : undefined,
        bendpoints: c.bendpoints.map((p) => ({
          x: p.x + dx,
          y: p.y + dy,
        })),
        routing: c.routing
          ? {
              ...structuredClone(c.routing),
              signature: undefined,
              resolved: c.routing.resolved?.map((p) => ({
                x: p.x + dx,
                y: p.y + dy,
              })),
              points: c.routing.points.map((p) => {
                if (p.frameId && map.has(p.frameId))
                  return { ...p, id: uid(), frameId: map.get(p.frameId) };
                const origin = p.frameId
                  ? absolutePosition(view, p.frameId)
                  : { x: 0, y: 0 };
                return {
                  ...p,
                  id: uid(),
                  frameId: undefined,
                  x: p.x + origin.x + dx,
                  y: p.y + origin.y + dy,
                };
              }),
            }
          : undefined,
      },
    });
  return commands;
}
