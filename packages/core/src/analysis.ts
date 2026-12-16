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
    if (!adjacency.has(a)) adjacency.set(a, []);
    adjacency.get(a)!.push(b);
  }
  for (let i = 0; i < queue.length; i++) {
    const a = queue[i];
    for (const b of adjacency.get(a) ?? [])
      if (b !== root && !reached.has(b)) {
        reached.add(b);
        queue.push(b);
      }
  }
  const usage = new Map(model.elements.map((e) => [e.id, [] as string[]]));
  for (const view of model.views) {
    const visible = new Set(view.nodes.map((n) => n.elementId));
    for (const id of visible) if (id) usage.get(id)?.push(view.id);
  }
  // Document IDs are scoped separately from model element IDs. Expose
  // explicit links without turning them into inferred semantic relationships.
  const documents = new Map(model.references?.map((d) => [d.id, d]));
  const documentDependencies = (model.references ?? []).flatMap((d) => {
    const elements = d.elementIds.filter(
      (id) => !root || id === root || reached.has(id),
    );
    const views = d.viewIds.filter(
      (id) => !root || usage.get(root)?.includes(id),
    );
    if (root && !elements.length && !views.length) return [];
    return [
      {
        id: d.id,
        name: d.name,
        format: d.format,
        elements,
        views,
        decisions: (d.decisionLinks ?? []).map((l) => ({
          ...l,
          name: documents.get(l.document)?.name,
        })),
      },
    ];
  });
  return {
    elements: model.elements.length,
    relationships: model.relationships.length,
    views: model.views.length,
    orphans: model.elements.filter((e) => !used.has(e.id)).map((e) => e.id),
    usage: Object.fromEntries(usage),
    documentDependencies,
    incoming: model.relationships.filter((r) => r.target === root),
    outgoing: model.relationships.filter((r) => r.source === root),
    reachable: [...reached],
    traversalLabel:
      "Directional dependency reachability; not formally derived ArchiMate relationships",
    diagnostics: diagnostics(model),
    grouping: groupingEffects(model),
  };
}
