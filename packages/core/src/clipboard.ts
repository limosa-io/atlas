import type { Command } from "./command-execution.js";
import { absolutePosition, descendants } from "./nesting.js";
import { uid, type Model } from "./schemas.js";
export function copyOccurrences(
  model: Model,
  viewId: string,
  ids: string[],
  duplicateElements = false,
  offset = 32,
): Command[] {
  const view = model.views.find((v) => v.id === viewId)!;
  const included = descendants(view, ids),
    nodes = view.nodes.filter((n) => included.has(n.id));
  const map = new Map(nodes.map((n) => [n.id, uid()]));
  // Include a connector only after both visual endpoints are part of the copy.
  let count = -1;
  while (count !== map.size) {
    count = map.size;
    for (const c of view.connections)
      if (!map.has(c.id) && map.has(c.source) && map.has(c.target))
        map.set(c.id, uid());
  }
  const connections = view.connections.filter((c) => map.has(c.id));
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
    const nested = n.parentId && map.has(n.parentId);
    const pos = nested ? { x: n.x, y: n.y } : absolutePosition(view, n.id);
    commands.push({
      type: "putOccurrence",
      viewId,
      node: {
        ...structuredClone(n),
        id: map.get(n.id)!,
        elementId: n.elementId ? concepts.get(n.elementId) : undefined,
        parentId: nested ? map.get(n.parentId!) : undefined,
        nestingRelationshipId:
          nested && n.nestingRelationshipId
            ? concepts.get(n.nestingRelationshipId)
            : undefined,
        x: pos.x + (nested ? 0 : offset),
        y: pos.y + (nested ? 0 : offset),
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
          x: p.x + offset,
          y: p.y + offset,
        })),
        routing: c.routing
          ? {
              ...structuredClone(c.routing),
              signature: undefined,
              resolved: c.routing.resolved?.map((p) => ({
                x: p.x + offset,
                y: p.y + offset,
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
                  x: p.x + origin.x + offset,
                  y: p.y + origin.y + offset,
                };
              }),
            }
          : undefined,
      },
    });
  return commands;
}
