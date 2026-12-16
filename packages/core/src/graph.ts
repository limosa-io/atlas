import { modelSchema, type Model } from "./schemas.js";
import { validateCatalog } from "./catalog.js";
import { structureDiagnostics } from "./diagnostics.js";

/** Reconstruct derived state on demand. Semantic cycles are legal. */
export function projectIndex(p: Model) {
  const objects = new Map<string, { id: string }>(),
    reverse = new Map<string, Set<string>>(),
    adjacent = new Map<string, Set<string>>();
  function add(o: { id: string }) {
    if (objects.has(o.id)) throw Error("Duplicate identifier: " + o.id);
    objects.set(o.id, o);
  }
  function edge(index: Map<string, Set<string>>, from: string, to: string) {
    let bucket = index.get(from);
    if (!bucket) index.set(from, (bucket = new Set()));
    bucket.add(to);
  }
  function link(from: string, to: string) {
    if (!objects.has(to))
      throw Error("Unresolved reference from " + from + " to " + to);
    edge(reverse, to, from);
  }
  for (const group of [
    p.elements,
    p.relationships,
    p.views,
    p.links,
    p.resources,
    p.references,
  ])
    for (const o of group ?? []) add(o);
  for (const v of p.views) {
    for (const n of v.nodes) add(n);
    for (const c of v.connections) add(c);
  }
  const models = new Map((p.models ?? []).map((m) => [m.id, m]));
  if (models.size !== (p.models?.length ?? 0))
    throw Error("Duplicate model ID");
  for (const group of [p.elements, p.relationships, p.views])
    for (const o of group)
      if (o.modelId && !models.has(o.modelId))
        throw Error("Unknown model: " + o.modelId);
  // Single-model projects use the project ID. Keep the index separate
  // from persisted membership so adding a view never duplicates its objects.
  if (!models.size)
    models.set(p.id, {
      id: p.id,
      name: p.name,
      language: p.views[0]?.notation ?? "archimate",
    });
  for (const doc of p.references ?? [])
    if (doc.format === "dmn" || doc.format === "bpmn") {
      const id = "document:" + doc.id;
      if (models.has(id)) throw Error("Duplicate document model ID.");
      models.set(id, { id, name: doc.name, language: doc.format });
    }
  const concepts = new Set(
    [...p.elements, ...p.relationships].map((e) => e.id),
  );
  for (const r of p.relationships) {
    for (const target of [
      r.source,
      r.target,
      ...(r.endpoints ?? []).map((e) => e.target),
    ]) {
      if (!concepts.has(target)) throw Error("Unknown endpoint: " + target);
      link(r.id, target);
      edge(adjacent, target, r.id);
    }
  }
  for (const v of p.views) {
    for (const n of v.nodes)
      for (const id of [
        n.elementId,
        n.parentId,
        n.viewRef,
        n.nestingRelationshipId,
      ])
        if (id) link(n.id, id);
    for (const c of v.connections)
      for (const id of [c.source, c.target, c.relationshipId])
        if (id) link(c.id, id);
  }
  for (const r of p.references ?? [])
    for (const id of [
      ...r.elementIds,
      ...r.viewIds,
      ...(r.decisionLinks ?? []).map((l) => l.document),
    ])
      link(r.id, id);
  function indexValues(owner: string, value: unknown) {
    if (!value || typeof value !== "object") return;
    if ("$ref" in value && typeof value.$ref === "string")
      link(owner, value.$ref);
    for (const nested of Object.values(value)) indexValues(owner, nested);
  }
  for (const item of [p, ...p.elements, ...p.relationships])
    indexValues(item.id, item.properties);
  const documents = new Map(p.references?.map((d) => [d.id, d]));
  for (const l of p.links ?? []) {
    link(l.id, l.source);
    if ("object" in l.target) link(l.id, l.target.object);
    if ("document" in l.target) {
      if (!documents.has(l.target.document))
        throw Error("Unknown document: " + l.target.document);
      const fragment = l.target.fragment;
      if (
        fragment &&
        !documents
          .get(l.target.document)
          ?.content?.parts.some(
            (p) =>
              p.id === fragment ||
              p.attributes.some((a) => a.name === "id" && a.value === fragment),
          )
      )
        throw Error("Unknown document fragment: " + fragment);
      link(l.id, l.target.document);
    }
  }
  return { objects, models, reverse, adjacent };
}
export function readProject(input: unknown): Model {
  const p = modelSchema.parse(input);
  if (p.catalog) validateCatalog(p.catalog);
  projectIndex(p);
  const issue = structureDiagnostics(p).find((d) => d.severity === "error");
  if (issue) throw Error(issue.objectId + ": " + issue.message);
  return p;
}
