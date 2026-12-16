import { relationshipDiagnostics } from "./relationships.js";
import { extraTypes, extraRelationships } from "./languages.js";
import {
  invalidDecisionLinks,
  layers,
  relationshipTypes,
  type Model,
} from "./schemas.js";
import { inViewpoint } from "./viewpoints.js";
export interface Diagnostic {
  severity: "error" | "warning";
  code: string;
  objectId: string;
  message: string;
}
export function diagnostics(model: Model): Diagnostic[] {
  return [...structureDiagnostics(model), ...relationshipDiagnostics(model)];
}
export function structureDiagnostics(model: Model): Diagnostic[] {
  const result: Diagnostic[] = [];
  const seen = new Set<string>();
  const add = (
    code: string,
    objectId: string,
    message: string,
    severity: "error" | "warning" = "error",
  ) => result.push({ severity, code, objectId, message });
  for (const reference of invalidDecisionLinks(model.references ?? []))
    add(
      "invalid-decision-link",
      reference.id,
      "Choose a decision document for each business rule task.",
    );
  for (const o of [
    ...model.elements,
    ...model.relationships,
    ...model.views,
    ...model.views.flatMap((v) => [...v.nodes, ...v.connections]),
  ]) {
    if (seen.has(o.id))
      add("duplicate-id", o.id, "Identifier is used more than once.");
    seen.add(o.id);
  }
  const byId = new Map(model.elements.map((e) => [e.id, e]));
  const elements = new Set(model.elements.map((e) => e.id));
  const rels = new Set(model.relationships.map((r) => r.id));
  for (const e of model.elements)
    if (
      !extraTypes.has(e.type) &&
      !Object.values(layers).some((ts) =>
        (ts as readonly string[]).includes(e.type),
      )
    )
      add("unknown-type", e.id, `Unsupported concept: ${e.type}.`, "warning");
  for (const r of model.relationships) {
    if (
      (!elements.has(r.source) && !rels.has(r.source)) ||
      (!elements.has(r.target) && !rels.has(r.target))
    )
      add("missing-endpoint", r.id, "Relationship endpoint does not exist.");
    if (
      !(relationshipTypes as readonly string[]).includes(r.type) &&
      !extraRelationships(
        byId.get(r.source)?.type ?? "",
        byId.get(r.target)?.type ?? "",
      )?.includes(r.type)
    )
      add(
        "unknown-relationship",
        r.id,
        `Unsupported relationship: ${r.type}.`,
        "warning",
      );
  }
  for (const v of model.views) {
    const nodes = new Map(v.nodes.map((n) => [n.id, n]));
    for (const n of v.nodes) {
      if (new Set(n.ports?.map((p) => p.id)).size !== (n.ports?.length ?? 0))
        add(
          "duplicate-port",
          n.id,
          "Connection point IDs must be unique within an occurrence.",
        );
      if (n.viewRef && !model.views.some((v) => v.id === n.viewRef))
        add(
          "missing-view-reference",
          n.id,
          "Linked view is missing.",
          "warning",
        );
      const concept = byId.get(n.elementId ?? "");
      if (concept && !inViewpoint(v, concept.type))
        add(
          "viewpoint-guidance",
          n.id,
          "This concept is outside the selected viewpoint guidance profile.",
          "warning",
        );
      if (n.elementId && !elements.has(n.elementId))
        add(
          "missing-element",
          n.id,
          "Occurrence references a missing element.",
        );
      if (n.parentId && !nodes.has(n.parentId))
        add("missing-parent", n.id, "Parent occurrence does not exist.");
      if (n.nestingRelationshipId) {
        const parent = nodes.get(n.parentId ?? "");
        const r = model.relationships.find(
          (r) => r.id === n.nestingRelationshipId,
        );
        if (
          !parent?.elementId ||
          !r ||
          (r.type === "Specialization"
            ? r.source !== n.elementId || r.target !== parent.elementId
            : r.source !== parent.elementId || r.target !== n.elementId) ||
          ![
            "Composition",
            "Aggregation",
            "Assignment",
            "Realization",
            "Access",
            "Specialization",
          ].includes(r.type)
        )
          add(
            "invalid-nesting-relationship",
            n.id,
            "Nesting must reference a supported relationship from its parent to the child.",
          );
      }
      if (n.parentId && nodes.get(n.parentId)?.kind === "note")
        add("invalid-container", n.id, "Notes cannot contain objects.");
      let p = n.parentId;
      const ancestors = new Set([n.id]);
      while (p) {
        if (ancestors.has(p)) {
          add("nesting-cycle", n.id, "Nested occurrences form a cycle.");
          break;
        }
        ancestors.add(p);
        p = nodes.get(p)?.parentId;
      }
    }
    for (const c of v.connections) {
      for (const end of ["source", "target"] as const) {
        const kind = c[end === "source" ? "sourceKind" : "targetKind"];
        if (
          kind &&
          (kind === "node"
            ? !nodes.has(c[end])
            : !v.connections.some((e) => e.id === c[end]))
        )
          add(
            "endpoint-kind",
            c.id,
            "Endpoint kind does not match the referenced object.",
          );
      }
      if (c.kind === "annotation" && c.relationshipId)
        add(
          "annotation-relationship",
          c.id,
          "An annotation line cannot reference a model relationship.",
        );
      const visited = new Set<string>();
      const active = new Set<string>();
      const visit = (id: string): boolean => {
        if (active.has(id)) return true;
        if (visited.has(id)) return false;
        visited.add(id);
        active.add(id);
        const edge = v.connections.find((e) => e.id === id);
        const cycle = !!edge && [edge.source, edge.target].some(visit);
        active.delete(id);
        return cycle;
      };
      if (visit(c.id))
        add("connection-cycle", c.id, "Connection endpoints form a cycle.");

      for (const end of ["source", "target"] as const) {
        const a = c.routing?.[end];
        if (
          a?.mode === "port" &&
          !nodes.get(c[end])?.ports?.some((p) => p.id === a.portId)
        )
          add(
            "missing-port",
            c.id,
            "Choose an existing connection point or automatic attachment.",
          );
      }
      if (c.routing?.points.some((p) => p.frameId && !nodes.has(p.frameId)))
        add(
          "missing-routing-frame",
          c.id,
          "Routing point container does not exist.",
        );
      const r = model.relationships.find((r) => r.id === c.relationshipId);
      if (
        (c.kind !== "annotation" && !rels.has(c.relationshipId ?? "")) ||
        (!nodes.has(c.source) &&
          !v.connections.some((e) => e.id === c.source)) ||
        (!nodes.has(c.target) && !v.connections.some((e) => e.id === c.target))
      )
        add(
          "missing-connection-reference",
          c.id,
          "Connection references a missing object.",
        );
      else if (
        r &&
        ((nodes.get(c.source)?.elementId ??
          v.connections.find((e) => e.id === c.source)?.relationshipId) !==
          r.source ||
          (nodes.get(c.target)?.elementId ??
            v.connections.find((e) => e.id === c.target)?.relationshipId) !==
            r.target)
      )
        add(
          "connection-endpoints",
          c.id,
          "Visual endpoints do not match the model relationship.",
        );
    }
  }
  return result;
}
