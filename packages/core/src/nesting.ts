import { uid, type Model, type View, type Occurrence } from "./schemas.js";
import type { Command } from "./command-execution.js";
import { permittedRelationships } from "./relationships.js";
export const nestingTypes = [
  "Composition",
  "Aggregation",
  "Assignment",
  "Realization",
  "Access",
  "Specialization",
];
export function absolutePosition(
  view: View,
  id: string,
): { x: number; y: number } {
  let x = 0,
    y = 0,
    node = view.nodes.find((n) => n.id === id);
  const seen = new Set<string>();
  while (node && !seen.has(node.id)) {
    seen.add(node.id);
    x += node.x;
    y += node.y;
    if (!node.parentId) break;
    node = view.nodes.find((n) => n.id === node!.parentId);
  }
  return { x, y };
}
export function descendants(view: View, ids: string[]): Set<string> {
  const result = new Set(ids);
  let count = -1;
  while (count !== result.size) {
    count = result.size;
    for (const n of view.nodes)
      if (n.parentId && result.has(n.parentId)) result.add(n.id);
  }
  return result;
}
export function selectionRoots(view: View, ids: string[]): Occurrence[] {
  const selected = new Set(ids);
  return view.nodes.filter(
    (n) =>
      selected.has(n.id) &&
      !view.nodes.some(
        (p) =>
          selected.has(p.id) &&
          p.id !== n.id &&
          descendants(view, [p.id]).has(n.id),
      ),
  );
}
export function orderedNodes(view: View): Occurrence[] {
  const result: Occurrence[] = [];
  const seen = new Set<string>();
  function visit(n: Occurrence) {
    if (seen.has(n.id)) return;
    seen.add(n.id);
    const parent = view.nodes.find((p) => p.id === n.parentId);
    if (parent) visit(parent);
    result.push(n);
  }
  [...view.nodes]
    .sort((a, b) => Number(a.style.zOrder ?? 0) - Number(b.style.zOrder ?? 0))
    .forEach(visit);
  return result;
}
export function nestingOptions(
  model: Model,
  viewId: string,
  parentId: string,
  childIds: string[],
): string[] {
  const v = model.views.find((v) => v.id === viewId)!;
  const parent = v.nodes.find((n) => n.id === parentId);
  if (!parent?.elementId) return [];
  const children = selectionRoots(v, childIds);
  if (
    !children.length ||
    children.some((n) => !n.elementId || descendants(v, [n.id]).has(parentId))
  )
    return [];
  return nestingTypes.filter((t) =>
    children.every(
      (n) =>
        n.elementId !== parent.elementId &&
        permittedRelationships(
          model,
          t === "Specialization" ? n.elementId! : parent.elementId!,
          t === "Specialization" ? parent.elementId! : n.elementId!,
        ).includes(t),
    ),
  );
}
export function isNestedConnection(
  view: View,
  c: View["connections"][number],
): boolean {
  return view.nodes.some(
    (child) =>
      child.nestingRelationshipId === c.relationshipId &&
      ((child.id === c.target && child.parentId === c.source) ||
        (child.id === c.source && child.parentId === c.target)),
  );
}
/** Explicit nesting creates/reuses model relationships; visual-only nesting never invents them. */
export function nestOccurrences(
  model: Model,
  viewId: string,
  childIds: string[],
  parentId?: string,
  type?: string,
): Command[] {
  const view = structuredClone(model.views.find((v) => v.id === viewId)!);
  if (!view) throw Error("View does not exist.");
  const children = selectionRoots(view, childIds);
  if (!children.length) throw Error("Select at least one object.");
  const parent = view.nodes.find((n) => n.id === parentId);
  if (parentId && !parent) throw Error("Container does not exist.");
  if (parent?.kind === "note") throw Error("A note cannot contain objects.");
  if (parent && children.some((n) => descendants(view, [n.id]).has(parent.id)))
    throw Error("An object cannot contain itself or an ancestor.");
  if (
    type &&
    (!parentId ||
      !nestingOptions(model, viewId, parentId, childIds).includes(type))
  )
    throw Error(
      "This relationship cannot represent nesting for the selected objects.",
    );
  const commands: Command[] = [];
  const origin = parent ? absolutePosition(view, parent.id) : { x: 0, y: 0 };
  for (const child of children) {
    const point = absolutePosition(view, child.id);
    child.parentId = parentId;
    child.nestingRelationshipId = undefined;
    child.x = point.x - origin.x;
    child.y = point.y - origin.y;
    if (parent) {
      child.x = Math.max(
        24,
        Math.min(child.x, Math.max(24, parent.width - child.width - 24)),
      );
      child.y = Math.max(
        64,
        Math.min(child.y, Math.max(64, parent.height - child.height - 24)),
      );
    }
    if (type && parent?.elementId && child.elementId) {
      const source =
        type === "Specialization" ? child.elementId : parent.elementId;
      const target =
        type === "Specialization" ? parent.elementId : child.elementId;
      const sourceNode = type === "Specialization" ? child.id : parent.id;
      const targetNode = type === "Specialization" ? parent.id : child.id;
      let r = model.relationships.find(
        (r) => r.type === type && r.source === source && r.target === target,
      );
      if (!r) {
        r = {
          id: uid(),
          type,
          source,
          target,
          labels: {},
          documentation: {},
          properties: {},
        };
        commands.push({ type: "putRelationship", relationship: r });
      }
      child.nestingRelationshipId = r.id;
      if (
        !view.connections.some(
          (c) =>
            c.relationshipId === r!.id &&
            c.source === sourceNode &&
            c.target === targetNode,
        )
      )
        view.connections.push({
          id: uid(),
          relationshipId: r.id,
          source: sourceNode,
          target: targetNode,
          bendpoints: [],
          style: {},
        });
    }
  }
  // Expand containers upwards so their children stay inside, including nested containers.
  for (const n of orderedNodes(view).reverse()) {
    const p = view.nodes.find((p) => p.id === n.parentId);
    if (p) {
      p.width = Math.max(p.width, n.x + n.width + 24);
      p.height = Math.max(p.height, n.y + n.height + 24);
    }
  }
  commands.push({ type: "putView", view });
  return commands;
}
export function groupOccurrences(
  model: Model,
  viewId: string,
  ids: string[],
  kind: "visual" | "Aggregation" | "Composition",
  name: string,
): Command[] {
  const view = structuredClone(model.views.find((v) => v.id === viewId)!);
  const roots = selectionRoots(view, ids);
  if (!roots.length) throw Error("Select objects to group.");
  const positions = roots.map((n) => ({
    ...absolutePosition(view, n.id),
    width: n.width,
    height: n.height,
  }));
  const x = Math.min(...positions.map((p) => p.x)) - 24,
    y = Math.min(...positions.map((p) => p.y)) - 64;
  const node: Occurrence = {
    id: uid(),
    kind: kind === "visual" ? "group" : "element",
    label: kind === "visual" ? name : undefined,
    elementId: kind === "visual" ? undefined : uid(),
    x,
    y,
    width: Math.max(...positions.map((p) => p.x + p.width)) - x + 24,
    height: Math.max(...positions.map((p) => p.y + p.height)) - y + 24,
    style: {},
  };
  const draft = structuredClone(model);
  const commands: Command[] = [];
  if (node.elementId) {
    const element = {
      id: node.elementId,
      type: "Grouping",
      labels: { en: name },
      documentation: {},
      properties: {},
    };
    draft.elements.push(element);
    commands.push({ type: "putElement", element });
  }
  view.nodes.push(node);
  draft.views[draft.views.findIndex((v) => v.id === viewId)] = view;
  return [
    ...commands,
    ...nestOccurrences(
      draft,
      viewId,
      ids,
      node.id,
      kind === "visual" ? undefined : kind,
    ),
  ];
}
export function dissolveContainer(
  model: Model,
  viewId: string,
  id: string,
): Command[] {
  const view = structuredClone(model.views.find((v) => v.id === viewId)!);
  const container = view.nodes.find((n) => n.id === id);
  if (!container) throw Error("Container does not exist.");
  for (const child of view.nodes.filter((n) => n.parentId === id)) {
    child.x += container.x;
    child.y += container.y;
    child.parentId = container.parentId;
    child.nestingRelationshipId = undefined;
  }
  view.nodes = view.nodes.filter((n) => n.id !== id);
  view.connections = view.connections.filter(
    (c) => c.source !== id && c.target !== id,
  );
  return [{ type: "putView", view }];
}
