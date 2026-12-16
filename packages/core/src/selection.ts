import type { Model } from "./schemas.js";

/** Resolve references before trimming a private export snapshot. */
export function selectViews(model: Model, ids: string[]) {
  const views = new Map(model.views.map((v) => [v.id, v]));
  const wanted = new Set(ids);
  if (!wanted.size) throw Error("Select an existing view to export.");
  const concepts = new Set<string>();
  const required = new Set<string>();
  // Set iteration includes newly discovered views and terminates on cycles.
  for (const id of wanted) {
    const v = views.get(id);
    if (!v) throw Error("Unknown view: " + id);
    for (const n of v.nodes) {
      if (n.viewRef) wanted.add(n.viewRef);
      if (n.elementId) concepts.add(n.elementId);
      if (n.nestingRelationshipId) required.add(n.nestingRelationshipId);
    }
    for (const c of v.connections)
      if (c.relationshipId) required.add(c.relationshipId);
  }
  const rels = new Map(model.relationships.map((r) => [r.id, r]));
  for (const id of required) {
    const rel = rels.get(id);
    if (!rel) throw Error("Unknown relationship: " + id);
    for (const target of [
      rel.source,
      rel.target,
      ...(rel.endpoints ?? []).map((e) => e.target),
    ]) {
      if (rels.has(target)) required.add(target);
      else concepts.add(target);
    }
  }
  if (wanted.size !== model.views.length) {
    model.folders = [];
    if (model.catalog) model.catalog.folders = [];
  }
  model.views = model.views.filter((v) => wanted.has(v.id));
  model.elements = model.elements.filter((e) => concepts.has(e.id));
  model.relationships = model.relationships.filter(
    (r) =>
      required.has(r.id) || (concepts.has(r.source) && concepts.has(r.target)),
  );
}
