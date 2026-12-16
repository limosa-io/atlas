import type { DocumentPart } from "./document-tree.js";
import { uid } from "./model.js";
import {
  insertDecisionElement,
  attributes,
  children,
  writePoints,
  type DocumentDiagram,
} from "./document-diagram.js";

// Keep a snapshot of the original subtree so a later paste survives edits and deletion.
export function copyDecisionGraph(source: DocumentDiagram, ids: Set<string>) {
  const shapes = source.shapes.filter((s) => ids.has(s.id));
  const edges = source.edges.filter(
    (e) => ids.has(e.source) && ids.has(e.target),
  );
  const edgeIds = new Set(edges.map((e) => e.id));
  let offset = 0;
  return (target: DocumentDiagram) => {
    offset += 40;
    const copies = new Map<string, string>();
    const clone = (element: DocumentPart) => target.doc.copy(element);
    const parts = shapes.map((s) => {
      const element = clone(s.element),
        graphic = clone(s.graphic);
      for (const child of Array.from(element.children))
        if (
          child.namespaceURI === element.namespaceURI &&
          child.localName.endsWith("Requirement") &&
          !edgeIds.has(child.id)
        )
          child.remove();
      attributes(
        Array.from(graphic.children).find((c) => c.localName === "Bounds")!,
        { x: s.x + offset, y: s.y + offset },
      );
      return { element, graphic };
    });
    const lines = edges.map((e) => {
      const graphic = clone(e.graphic);
      writePoints(
        graphic,
        e.points.map((p) => ({ x: p.x + offset, y: p.y + offset })),
      );
      return graphic;
    });
    const all = [
      ...parts.flatMap((p) => [p.element, p.graphic]),
      ...lines,
    ].flatMap((e) => [e, ...Array.from(e.descendants())]);
    for (const el of all)
      if (el.id) {
        copies.set(el.id, uid());
        el.id = copies.get(el.id)!;
      }
    for (const el of all)
      for (const key of [
        "dmnElementRef",
        "href",
        "sourceElement",
        "targetElement",
      ]) {
        const value = el.getAttribute(key) ?? "",
          prefix = value.startsWith("#") ? "#" : "";
        const id = copies.get(value.slice(prefix.length));
        if (id) el.setAttribute(key, prefix + id);
      }
    const names = new Set(
      Array.from(target.elements.values(), (e) => e.getAttribute("name")),
    );
    for (const { element, graphic } of parts) {
      const base =
        (element.getAttribute("name") || element.localName) + " copy";
      let name = base;
      for (let i = 2; names.has(name); i++) name = base + " " + i;
      names.add(name);
      element.setAttribute("name", name);
      children(element, "variable")[0]?.setAttribute("name", name);
      insertDecisionElement(target.owner!, element);
      target.active.append(graphic);
    }
    target.active.append(...lines);
    return parts.map((p) => p.element.id);
  };
}
