import { extraRelationships, extraTypes } from "./languages.js";
import type { Model, Relationship } from "./schemas.js";
import type { Diagnostic } from "./diagnostics.js";
import { relationshipMatrix, relationshipKeys } from "./relationship-matrix.js";
export const relationshipDescriptions: Record<string, string> = {
  Composition:
    "The source consists of the target; the part belongs to this whole.",
  Aggregation: "The source groups the target as a part.",
  Assignment:
    "The source performs behavior, stores information, or is responsible for the target.",
  Realization: "The source implements or realizes the target.",
  Serving: "The source provides functionality to the target.",
  Access: "The source reads or writes the target passive structure.",
  Influence:
    "The source affects the implementation or achievement of the target.",
  Triggering: "The source precedes or causes the target behavior.",
  Flow: "The source transfers information, value, or material to the target.",
  Specialization: "The source is a more specific kind of the target.",
  Association: "The source and target are associated.",
};
const order = [
  "Composition",
  "Aggregation",
  "Assignment",
  "Realization",
  "Serving",
  "Access",
  "Influence",
  "Triggering",
  "Flow",
  "Specialization",
  "Association",
];
export const isJunction = (type: string) =>
  ["Junction", "AndJunction", "OrJunction"].includes(type);
export const matrixType = (type: string) =>
  isJunction(type) ? "Junction" : type;
export const isConnectableType = (type: string) =>
  extraTypes.has(type) ||
  (matrixType(type) !== "Relationship" &&
    Object.hasOwn(relationshipMatrix, matrixType(type)));
export function allowedRelationshipTypes(
  sourceType: string,
  targetType: string,
): string[] {
  const extra = extraRelationships(sourceType, targetType);
  if (extra) return extra;
  if (sourceType === "Relationship" || targetType === "Relationship") {
    if (sourceType === "Relationship" && targetType === "Relationship")
      return [];
    if (
      targetType === "Relationship" &&
      ["Grouping", "Location"].includes(sourceType)
    )
      return ["Composition", "Aggregation", "Association"];
    return isConnectableType(
      sourceType === "Relationship" ? targetType : sourceType,
    )
      ? ["Association"]
      : [];
  }
  if (!isConnectableType(sourceType) || !isConnectableType(targetType))
    return [];
  const codes =
    relationshipMatrix[matrixType(sourceType)]?.[matrixType(targetType)] ?? "";
  const permitted = new Set([...codes].map((c) => relationshipKeys[c]));
  return order.filter((type) => permitted.has(type));
}
const containment = (r: Relationship, types: Map<string, string>) =>
  ["Grouping", "Location"].includes(types.get(r.source) ?? "") &&
  ["Composition", "Aggregation"].includes(r.type);
/** Type matrix plus junction homogeneity and concrete endpoints across junction chains. */
export function relationshipDiagnostics(model: Model): Diagnostic[] {
  const types = new Map([
    ...model.elements.map((e) => [e.id, e.type] as [string, string]),
    ...model.relationships.map(
      (r) => [r.id, "Relationship"] as [string, string],
    ),
  ]);
  const result: Diagnostic[] = [];
  const report = (r: Relationship, code: string, message: string) => {
    if (!result.some((d) => d.objectId === r.id && d.code === code))
      result.push({ severity: "error", code, objectId: r.id, message });
  };
  for (const r of model.relationships) {
    if (
      r.type === "Access" &&
      r.accessType &&
      !["Access", "Read", "Write", "ReadWrite"].includes(r.accessType)
    )
      report(r, "access-mode", "Choose Access, Read, Write or ReadWrite.");
    const source = types.get(r.source),
      target = types.get(r.target);
    if (
      source &&
      target &&
      !allowedRelationshipTypes(source, target).includes(r.type)
    )
      report(
        r,
        "relationship-not-allowed",
        `${r.type} is not allowed from ${source} to ${target}.`,
      );
  }
  const compositions = model.relationships.filter(
    (r) => r.type === "Composition",
  );
  const owners = new Map<string, Set<string>>();
  const compositionTargets = new Map<string, string[]>();
  for (const r of compositions) {
    compositionTargets.set(r.source, [
      ...(compositionTargets.get(r.source) ?? []),
      r.target,
    ]);
    const set = owners.get(r.target) ?? new Set<string>();
    set.add(r.source);
    owners.set(r.target, set);
  }
  for (const r of compositions) {
    if ((owners.get(r.target)?.size ?? 0) > 1)
      report(
        r,
        "composition-ownership",
        "A composed part can belong to only one whole. Use Aggregation for shared membership.",
      );
    const queue = [r.target],
      seen = new Set<string>();
    while (queue.length) {
      const node = queue.pop()!;
      if (node === r.source) {
        report(
          r,
          "composition-cycle",
          "Composition cannot contain itself, directly or indirectly.",
        );
        break;
      }
      if (seen.has(node)) continue;
      seen.add(node);
      queue.push(...(compositionTargets.get(node) ?? []));
    }
  }
  const junctions = new Set(
    model.elements.filter((e) => isJunction(e.type)).map((e) => e.id),
  );
  const incident = new Map<string, Relationship[]>();
  for (const r of model.relationships) {
    if (containment(r, types)) continue;
    for (const endpoint of new Set([r.source, r.target]))
      if (junctions.has(endpoint))
        incident.set(endpoint, [...(incident.get(endpoint) ?? []), r]);
  }
  const visited = new Set<string>();
  for (const start of junctions) {
    if (visited.has(start)) continue;
    const component = new Set<string>(),
      edges = new Map<string, Relationship>();
    const queue = [start];
    while (queue.length) {
      const id = queue.pop()!;
      if (component.has(id)) continue;
      component.add(id);
      visited.add(id);
      for (const r of incident.get(id) ?? []) {
        edges.set(r.id, r);
        for (const other of [r.source, r.target])
          if (junctions.has(other) && !component.has(other)) queue.push(other);
      }
    }
    const relations = [...edges.values()];
    if (new Set(relations.map((r) => r.type)).size > 1) {
      for (const r of relations)
        report(
          r,
          "junction-type",
          "All relationships through a connected junction must have the same type.",
        );
      continue;
    }
    // Inspect directed paths, not all members of a weakly connected component.
    for (const incoming of relations.filter(
      (r) => !junctions.has(r.source) && junctions.has(r.target),
    )) {
      const seen = new Set<string>();
      const pending = [incoming.target];
      while (pending.length) {
        const id = pending.pop()!;
        if (seen.has(id)) continue;
        seen.add(id);
        for (const r of incident.get(id) ?? []) {
          if (r.source !== id) continue;
          if (junctions.has(r.target)) {
            pending.push(r.target);
            continue;
          }
          const a = types.get(incoming.source),
            b = types.get(r.target);
          if (a && b && !allowedRelationshipTypes(a, b).includes(r.type)) {
            for (const edge of relations)
              report(
                edge,
                "junction-endpoints",
                `${r.type} through this junction cannot connect ${a} to ${b}.`,
              );
          }
        }
      }
    }
  }
  return result;
}
export function relationshipSignature(model: Model, id: string): string {
  const r = model.relationships.find((r) => r.id === id);
  if (!r) return "";
  return JSON.stringify([
    r.type,
    r.source,
    r.target,
    r.accessType,
    model.elements.find((e) => e.id === r.source)?.type,
    model.elements.find((e) => e.id === r.target)?.type,
  ]);
}
export function permittedRelationships(
  model: Model,
  source: string,
  target: string,
  replacingId?: string,
): string[] {
  const a =
      model.elements.find((e) => e.id === source) ??
      (model.relationships.some((r) => r.id === source)
        ? { type: "Relationship" }
        : undefined),
    b =
      model.elements.find((e) => e.id === target) ??
      (model.relationships.some((r) => r.id === target)
        ? { type: "Relationship" }
        : undefined);
  if (!a || !b) return [];
  const baseline = relationshipDiagnostics(model);
  const oldIssues = new Set(
    baseline.map(
      (d) =>
        `${d.code}:${d.objectId}:${relationshipSignature(model, d.objectId)}`,
    ),
  );
  return allowedRelationshipTypes(a.type, b.type).filter((type) => {
    const id = replacingId ?? "__candidate-relationship__";
    const candidate: Relationship = {
      id,
      type,
      source,
      target,
      labels: {},
      documentation: {},
      properties: {},
    };
    const next = {
      ...model,
      relationships: [
        ...model.relationships.filter((r) => r.id !== id),
        candidate,
      ],
    };
    return !relationshipDiagnostics(next).some(
      (d) =>
        d.objectId === id ||
        !oldIssues.has(
          `${d.code}:${d.objectId}:${relationshipSignature(next, d.objectId)}`,
        ),
    );
  });
}

/** Grouping shorthand only: expand compatible members without mutating the model or claiming general derivation. */
export function groupingEffects(model: Model) {
  const types = new Map(model.elements.map((e) => [e.id, e.type]));
  const membership = model.relationships.filter(
    (r) =>
      ["Composition", "Aggregation"].includes(r.type) &&
      types.get(r.source) === "Grouping",
  );
  const members = (id: string) => {
    if (types.get(id) !== "Grouping") return [id];
    const result = new Set<string>(),
      queue = [id],
      seen = new Set<string>([id]);
    while (queue.length) {
      const group = queue.pop()!;
      for (const r of membership.filter((r) => r.source === group)) {
        if (seen.has(r.target)) continue;
        seen.add(r.target);
        result.add(r.target);
        if (types.get(r.target) === "Grouping") queue.push(r.target);
      }
    }
    return [...result];
  };
  const effects: {
    relationshipId: string;
    source: string;
    target: string;
    type: string;
    supported: boolean;
  }[] = [];
  for (const r of model.relationships) {
    if (
      membership.includes(r) ||
      (!["Grouping"].includes(types.get(r.source) ?? "") &&
        !["Grouping"].includes(types.get(r.target) ?? ""))
    )
      continue;
    for (const source of members(r.source))
      for (const target of members(r.target)) {
        if (effects.length >= 5000) return { effects, truncated: true };
        effects.push({
          relationshipId: r.id,
          source,
          target,
          type: r.type,
          supported: allowedRelationshipTypes(
            types.get(source) ?? "",
            types.get(target) ?? "",
          ).includes(r.type),
        });
      }
  }
  return { effects, truncated: false };
}
