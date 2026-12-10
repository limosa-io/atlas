import { diagnostics } from "./diagnostics.js";
import { groupingEffects } from "./relationships.js";
import type { Model } from "./schemas.js";
export function analyze(
  model: Model,
  root?: string,
  direction: "incoming" | "outgoing" = "outgoing",
) {
  const used = new Set(
    model.relationships.flatMap((r) => [r.source, r.target]),
  );
  const reached = new Set<string>();
  const queue = root ? [root] : [];
  const adjacency = new Map<string, string[]>();
  for (const r of model.relationships) {
    const a = direction === "outgoing" ? r.source : r.target,
      b = direction === "outgoing" ? r.target : r.source;
    adjacency.set(a, [...(adjacency.get(a) ?? []), b]);
  }
  while (queue.length) {
    const a = queue.shift()!;
    for (const b of adjacency.get(a) ?? [])
      if (b !== root && !reached.has(b)) {
        reached.add(b);
        queue.push(b);
      }
  }
  return {
    elements: model.elements.length,
    relationships: model.relationships.length,
    views: model.views.length,
    orphans: model.elements.filter((e) => !used.has(e.id)).map((e) => e.id),
    usage: Object.fromEntries(
      model.elements.map((e) => [
        e.id,
        model.views
          .filter((v) => v.nodes.some((n) => n.elementId === e.id))
          .map((v) => v.id),
      ]),
    ),
    incoming: model.relationships.filter((r) => r.target === root),
    outgoing: model.relationships.filter((r) => r.source === root),
    reachable: [...reached],
    traversalLabel:
      "Directional dependency reachability; not formally derived ArchiMate relationships",
    diagnostics: diagnostics(model),
    grouping: groupingEffects(model),
  };
}
