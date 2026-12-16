import type { Model, View, DiagramConnection } from "./schemas.js";
import { absolutePosition } from "./nesting.js";

/** Only authored message occurrences take part in the ordered timeline.
 * Unmodified imported diagrams retain their original routes. */
export function arrangeMessages(model: Model, view: View) {
  const elements = new Map(model.elements.map((e) => [e.id, e.type]));
  const rels = new Map(model.relationships.map((r) => [r.id, r.type]));
  const lifelines = view.nodes.filter(
    (n) => elements.get(n.elementId ?? "") === "UML.Lifeline",
  );
  const messages = view.connections.filter((c) =>
    ["Message", "ReturnMessage"].includes(
      rels.get(c.relationshipId ?? "") ?? "",
    ),
  );
  const top = lifelines[0]?.y ?? 60;
  for (const n of lifelines) {
    n.y = top;
    n.height = Math.max(n.height, 100 + messages.length * 42);
  }
  for (const n of view.nodes) {
    if (elements.get(n.elementId ?? "") !== "UML.ExecutionSpecification")
      continue;
    const parent = lifelines.find((l) => l.id === n.parentId);
    if (!parent) continue;
    n.x = (parent.width - n.width) / 2;
    n.y = Math.max(50, n.y);
    parent.height = Math.max(parent.height, n.y + n.height + 12);
  }
  for (const c of view.connections) delete c.messageY;
  messages.forEach((c, i) => (c.messageY = top + 80 + i * 42));
}
export function messagePath(view: View, c: DiagramConnection) {
  if (
    view.notation !== "uml" ||
    view.family !== "Sequence" ||
    c.messageY === undefined
  )
    return;
  const x = (id: string) =>
    absolutePosition(view, id).x +
    (view.nodes.find((n) => n.id === id)?.width ?? 0) / 2;
  const a = x(c.source),
    b = x(c.target),
    y = c.messageY;
  return a === b
    ? [
        { x: a, y },
        { x: a + 54, y },
        { x: a + 54, y: y + 22 },
        { x: a, y: y + 22 },
      ]
    : [
        { x: a, y },
        { x: b, y },
      ];
}
