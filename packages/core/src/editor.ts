import { propertyText } from "./schemas.js";
import {
  label,
  uid,
  layerOf,
  type Model,
  type View,
  type Occurrence,
} from "./schemas.js";
import { copyOccurrences } from "./clipboard.js";
import type { Command } from "./command-execution.js";
import { absolutePosition, descendants, selectionRoots } from "./nesting.js";

export { viewpoints, inViewpoint } from "./viewpoints.js";
export function hiddenNodes(view: View): Set<string> {
  const hidden = new Set<string>();
  for (const n of view.nodes)
    if (n.collapsed)
      for (const id of descendants(view, [n.id]))
        if (id !== n.id) hidden.add(id);
  return hidden;
}
export function searchView(model: Model, view: View, query: string) {
  const q = query.trim().toLocaleLowerCase();
  if (!q) return [];
  return [
    ...view.nodes.map((n) => ({
      id: n.id,
      kind: "node",
      text: n.elementId
        ? label(
            model.elements.find((e) => e.id === n.elementId) ?? { labels: {} },
          )
        : (n.label ?? ""),
    })),
    ...view.connections.map((c) => ({
      id: c.id,
      kind: "connection",
      text: label(
        model.relationships.find((r) => r.id === c.relationshipId) ?? {
          labels: { en: String(c.label ?? "") },
        },
      ),
    })),
  ].filter((r) => r.text.toLocaleLowerCase().includes(q));
}
export function duplicateView(model: Model, viewId: string): Command[] {
  const old = model.views.find((v) => v.id === viewId)!;
  const id = uid();
  return [
    {
      type: "putView",
      view: {
        ...structuredClone(old),
        id,
        labels: { ...old.labels, en: label(old) + " copy" },
        nodes: [],
        connections: [],
      },
    },
    ...copyOccurrences(
      model,
      viewId,
      old.nodes.map((n) => n.id),
      false,
      0,
    ).map((c) => ("viewId" in c ? { ...c, viewId: id } : c)),
  ];
}
export function selectionFor(
  view: View,
  model: Model,
  ids: string[],
  mode: "all" | "similar" | "complete" | "neighbors",
) {
  const chosen = new Set(ids);
  if (mode === "all")
    return {
      nodes: view.nodes.map((n) => n.id),
      edges: view.connections.map((c) => c.id),
    };
  if (mode === "similar") {
    const first = view.nodes.find((n) => n.id === ids[0]);
    const type = model.elements.find((e) => e.id === first?.elementId)?.type;
    for (const n of view.nodes)
      if (
        first &&
        n.kind === first.kind &&
        model.elements.find((e) => e.id === n.elementId)?.type === type
      )
        chosen.add(n.id);
  }
  if (mode === "complete")
    for (const id of descendants(view, ids)) chosen.add(id);
  if (mode === "neighbors")
    for (const c of view.connections)
      if (ids.includes(c.source) || ids.includes(c.target)) {
        chosen.add(c.source);
        chosen.add(c.target);
      }
  return {
    nodes: [...chosen],
    edges: view.connections
      .filter((c) => chosen.has(c.source) && chosen.has(c.target))
      .map((c) => c.id),
  };
}
/** Find room for a new top-level occurrence without moving existing content. */
export function nextOccurrencePosition(
  view: View,
  size: Pick<Occurrence, "width" | "height">,
) {
  const boxes = view.nodes.map((n) =>
    n.parentId ? { ...n, ...absolutePosition(view, n.id) } : n,
  );
  let x = 60,
    y = 60,
    bottom = 60;
  // Wrap after three columns. Each collision advances past at least one box.
  for (let column = 0; ; column++) {
    const hits = boxes.filter(
      (b) =>
        x < b.x + b.width + 40 &&
        x + size.width + 40 > b.x &&
        y < b.y + b.height + 40 &&
        y + size.height + 40 > b.y,
    );
    if (!hits.length) return { x, y };
    for (const b of hits) {
      x = Math.max(x, b.x + b.width + 80);
      bottom = Math.max(bottom, b.y + b.height + 80);
    }
    if (column % 3 === 2) {
      x = 60;
      y = bottom;
    }
  }
}
export function moveSelection(
  view: View,
  ids: string[],
  dx: number,
  dy: number,
): Command[] {
  return selectionRoots(view, ids)
    .filter((n) => !n.locked)
    .map((n) => ({
      type: "putOccurrence",
      viewId: view.id,
      node: {
        ...structuredClone(n),
        x: n.parentId ? Math.max(0, n.x + dx) : n.x + dx,
        y: n.parentId ? Math.max(0, n.y + dy) : n.y + dy,
      },
    }));
}
export function relatedCandidates(
  model: Model,
  view: View,
  ids: string[],
  direction: string,
  type: string,
) {
  const elements = new Set(
    view.nodes.filter((n) => ids.includes(n.id)).map((n) => n.elementId),
  );
  return model.relationships.filter(
    (r) =>
      (!type || r.type === type) &&
      ((direction !== "incoming" && elements.has(r.source)) ||
        (direction !== "outgoing" && elements.has(r.target))),
  );
}
export function addRelated(
  model: Model,
  view: View,
  relationshipIds: string[],
  choices: Record<string, string> = {},
): Command[] {
  const next = structuredClone(view);
  const wanted = model.relationships.filter((r) =>
    relationshipIds.includes(r.id),
  );
  const map = new Map<string, string>();
  let added = 0;
  for (const elementId of new Set(
    wanted.flatMap((r) => [r.source, r.target]),
  )) {
    const existing = next.nodes.filter((n) => n.elementId === elementId);
    if (
      existing.length > 1 &&
      !existing.some((n) => n.id === choices[elementId])
    )
      throw Error("Choose an occurrence for each repeated element.");
    if (existing.length)
      map.set(
        elementId,
        existing.length === 1 ? existing[0].id : choices[elementId],
      );
    else {
      if (!model.elements.some((e) => e.id === elementId))
        throw Error("This relationship endpoint is not an element.");
      const node: Occurrence = {
        id: uid(),
        kind: "element",
        elementId,
        x: Math.max(0, ...view.nodes.map((n) => n.x + n.width)) + 80,
        y: 40 + added++ * 130,
        width: 200,
        height: 84,
        style: {},
      };
      next.nodes.push(node);
      map.set(elementId, node.id);
    }
  }
  for (const r of wanted)
    if (
      !next.connections.some(
        (c) =>
          c.relationshipId === r.id &&
          c.source === map.get(r.source) &&
          c.target === map.get(r.target),
      )
    )
      next.connections.push({
        id: uid(),
        relationshipId: r.id,
        source: map.get(r.source)!,
        target: map.get(r.target)!,
        bendpoints: [],
        style: {},
      });
  return [{ type: "putView", view: next }];
}
export function presentationStyle(model: Model, view: View, node: Occurrence) {
  const p = view.presentation;
  if (!p?.enabled || !node.elementId) return node.style;
  const element = model.elements.find((e) => e.id === node.elementId);
  const value = propertyText(element?.properties[p.property]);
  const colors = [
    "#dcebf7",
    "#e8dff5",
    "#dcebdc",
    "#f5e6ca",
    "#f3d9df",
    "#d4eaea",
  ];
  let hash = 0;
  for (const character of value)
    hash = (Math.imul(hash, 31) + character.charCodeAt(0)) >>> 0;
  return {
    ...node.style,
    fillColor: value ? colors[hash % colors.length] : "#e4e9ed",
    fontColor: "#243443",
  };
}
export function presentationLegend(model: Model, view: View) {
  const p = view.presentation;
  if (!p?.enabled) return [];
  const values = [
    ...new Set(
      view.nodes
        .filter((n) => n.elementId)
        .map(
          (n) =>
            propertyText(model.elements.find((e) => e.id === n.elementId)?.properties[
              p.property
            ]),
        ),
    ),
  ].sort();
  return values.map((value) => {
    const node = view.nodes.find(
      (n) =>
        n.elementId &&
        (propertyText(model.elements.find((e) => e.id === n.elementId)?.properties[
          p.property
        ])) === value,
    )!;
    return {
      value,
      color: String(presentationStyle(model, view, node).fillColor),
      muted: p.mutedValues?.includes(value) ?? false,
    };
  });
}
