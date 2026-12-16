import { languages } from "./languages.js";
import { uid, type Point } from "./model.js";
import { DocumentTree, DocumentPart } from "./document-tree.js";
import type { ReferenceDocument } from "./model.js";

const di = "http://www.omg.org/spec/DD/20100524/DI";
const dc = "http://www.omg.org/spec/DD/20100524/DC";
const attr = (e: DocumentPart, key: string) => e.getAttribute(key) ?? "";
export const children = (e: DocumentPart, name: string) =>
  Array.from(e.children).filter(
    (c) => c.localName === name && c.namespaceURI === e.namespaceURI,
  );
export function attributes(
  e: DocumentPart,
  values: Record<string, string | number>,
) {
  for (const [key, value] of Object.entries(values))
    e.setAttribute(key, String(value));
  return e;
}
export function append(
  parent: DocumentPart,
  name: string,
  values: Record<string, string | number> = {},
  ns = parent.namespaceURI,
) {
  const prefix =
    parent.lookupPrefix(ns!) ||
    (ns === di ? "di" : ns === dc ? "dc" : parent.prefix);
  const el = parent.tree.create(ns, name, prefix);
  return parent.appendChild(attributes(el, values));
}
export function setText(parent: DocumentPart, name: string, text: string) {
  const child = children(parent, name)[0] ?? append(parent, name);
  if (name === "documentation" || name === "description") parent.prepend(child);
  child.textContent = text;
}
const xy = (e: DocumentPart) => ({
  x: Number(attr(e, "x")),
  y: Number(attr(e, "y")),
});
const color = (e: DocumentPart, ...names: string[]) =>
  Array.from(e.attributes).find(
    (a) =>
      names.includes(a.name.split(":").pop()!) &&
      /^(#[\da-f]{3,8}|[a-z]+|rgba?\([\d.,% ]+\))$/i.test(a.value),
  )?.value;
const dmnType = (e: DocumentPart) =>
  "dmn:" + e.localName[0].toUpperCase() + e.localName.slice(1);
const requirementTags = [
  "informationRequirement",
  "knowledgeRequirement",
  "authorityRequirement",
];
export function setRequirement(
  a: DocumentPart,
  b: DocumentPart,
  previous?: DocumentPart,
) {
  const relation = languages.dmn.rules!.relationships(
    dmnType(a),
    dmnType(b),
  )[0];
  if (!relation || a === b)
    throw Error("Choose a compatible requirement target.");
  const tag = relation[0].toLowerCase() + relation.slice(1).replace(" r", "R");
  const required =
    a.localName === "decision"
      ? "requiredDecision"
      : a.localName === "inputData"
        ? "requiredInput"
        : a.localName === "businessKnowledgeModel"
          ? "requiredKnowledge"
          : "requiredAuthority";
  if (
    children(b, tag).some(
      (r) =>
        r !== previous &&
        children(r, required).some((e) => attr(e, "href") === "#" + a.id),
    )
  )
    throw Error("These elements are already connected.");
  if (tag === "informationRequirement") {
    const seen = new Set<string>(),
      pending = [a];
    while (pending.length) {
      const node = pending.pop()!;
      if (node === b)
        throw Error("This requirement would make a decision depend on itself.");
      if (seen.has(node.id)) continue;
      seen.add(node.id);
      for (const r of children(node, tag)) {
        if (r === previous) continue;
        const href = children(r, "requiredDecision")[0]?.getAttribute("href");
        const dependency = href?.startsWith("#") && b.tree.find(href.slice(1));
        if (dependency) pending.push(dependency);
      }
    }
  }
  const flow = append(b, tag, { id: previous?.id || uid() });
  if (previous) {
    for (const attribute of Array.from(previous.attributes))
      flow.setAttributeNS(attribute.namespace, attribute.name, attribute.value);
    for (const child of Array.from(previous.childNodes))
      if (!(
        child instanceof DocumentPart &&
        child.namespaceURI === b.namespaceURI &&
        child.localName.startsWith("required")
      ))
        flow.append(child);
    previous.remove();
  }
  append(flow, required, { href: "#" + a.id });
  const preceding = new Set([
    "description",
    "extensionElements",
    "variable",
    "question",
    "allowedAnswers",
    "encapsulatedLogic",
    ...requirementTags.slice(0, requirementTags.indexOf(tag) + 1),
  ]);
  b.insertBefore(
    flow,
    Array.from(b.children).find((c) => !preceding.has(c.localName)) ?? null,
  );
  return flow;
}

export function insertDecisionElement(
  root: DocumentPart,
  element: DocumentPart,
) {
  root.insertBefore(
    element,
    Array.from(root.children).find((c) =>
      [
        "association",
        "textAnnotation",
        "group",
        "elementCollection",
        "businessContextElement",
        "DMNDI",
      ].includes(c.localName),
    ) ?? null,
  );
}
export function readDiagram(reference: ReferenceDocument, page = "") {
  if (!reference.content) throw Error("Missing structured document.");
  return projectDocument(new DocumentTree(reference.content), page);
}
export function projectDocument(doc: DocumentTree, page: string) {
  const root = doc.root;
  if (root.localName !== "definitions") throw Error("Invalid diagram");
  const process =
    root.namespaceURI === "http://www.omg.org/spec/BPMN/20100524/MODEL";
  if (
    !process &&
    !/^https?:\/\/www.omg.org\/spec\/DMN\/\d+\/MODEL\/$/.test(
      root.namespaceURI ?? "",
    )
  )
    throw Error("Unknown diagram format");
  const family = process ? "BPMN" : "DMN";
  const ns = process
    ? "http://www.omg.org/spec/BPMN/20100524/DI"
    : root.namespaceURI?.replace(/MODEL\/$/, "DMNDI/")!;
  const ref = process ? "bpmnElement" : "dmnElementRef";
  const elements = new Map(
    Array.from(doc.select(root.namespaceURI, "*"))
      .filter((e) => e.id)
      .map((e) => [e.id, e]),
  );
  const diagrams = Array.from(doc.select(ns, family + "Diagram"));
  const active =
    diagrams.find((d) =>
      page.startsWith("task:")
        ? Array.from(d.select(ns, "BPMNShape")).some(
            (s) => attr(s, ref) === page.slice(5),
          )
        : d.id === page,
    ) ?? diagrams[0];
  const plane = process ? active && children(active, "BPMNPlane")[0] : active;
  if (!plane)
    throw Error(
      "No diagram geometry available. The original XML is preserved.",
    );
  const owner = process ? elements.get(attr(plane, ref)) : root;
  const types = new Set(
    process
      ? languages.bpmn.palette()
      : languages.dmn.palette().map((t) => "dmn:" + t),
  );
  if (process) types.add("bpmn:SequenceFlow");
  else
    for (const tag of requirementTags)
      types.add("dmn:" + tag[0].toUpperCase() + tag.slice(1));
  let incomplete = false;
  function items(kind: string) {
    return children(plane, family + kind).flatMap((graphic) => {
      const element = elements.get(attr(graphic, ref));
      if (!element) {
        incomplete = true;
        return [];
      }
      const type =
        (process ? "bpmn:" : "dmn:") +
        element.localName[0].toUpperCase() +
        element.localName.slice(1);
      if (
        !types.has(type) ||
        Array.from(element.children).some((c) =>
          c.localName.endsWith("EventDefinition"),
        )
      )
        incomplete = true;
      return [
        {
          id: element.id,
          element,
          graphic,
          type,
          name: attr(element, "name"),
          stroke: color(graphic, "border-color", "stroke"),
          fill: color(graphic, "background-color", "fill"),
        },
      ];
    });
  }
  const shapes = items("Shape").flatMap((item) => {
    const bounds = Array.from(item.graphic.children).find(
      (c) => c.localName === "Bounds",
    );
    if (!bounds) {
      incomplete = true;
      return [];
    }
    return [
      {
        ...item,
        bounds,
        ...xy(bounds),
        width: Number(attr(bounds, "width")),
        height: Number(attr(bounds, "height")),
      },
    ];
  });
  const nodes = new Map(shapes.map((s) => [s.id, s]));
  const edges = items("Edge").flatMap((item) => {
    const e = item.element;
    const source = process
      ? attr(e, "sourceRef")
      : Array.from(e.children)
          .find((c) => c.localName.startsWith("required"))
          ?.getAttribute("href")
          ?.slice(1);
    const target = process ? attr(e, "targetRef") : e.parentElement?.id;
    const points = Array.from(item.graphic.children)
      .filter((c) => c.localName === "waypoint")
      .map(xy);
    if (
      !source ||
      !target ||
      !nodes.has(source) ||
      !nodes.has(target) ||
      points.length < 2
    ) {
      incomplete = true;
      return [];
    }
    return [{ ...item, source, target, points }];
  });
  function add(
    type: string,
    name: string,
    bounds: { x: number; y: number; width: number; height: number },
    parent = owner,
  ) {
    if (!parent) throw Error("Missing diagram owner");
    const tag = type.split(":").pop()!;
    const element = append(parent, tag[0].toLowerCase() + tag.slice(1), {
      id: uid(),
      name,
    });
    if (!process) {
      insertDecisionElement(root, element);
      const names = new Set(
        Array.from(root.children)
          .filter((e) => e !== element)
          .map((e) => attr(e, "name")),
      );
      for (let i = 2; names.has(attr(element, "name")); i++)
        element.setAttribute("name", name + " " + i);
      if (tag === "Decision")
        setText(
          append(element, "literalExpression", { id: uid() }),
          "text",
          "",
        );
    }
    if (process && !["process", "subProcess"].includes(parent.localName))
      throw Error("Select an existing step inside a process first.");
    const graphic = append(plane, family + "Shape", {
      id: uid(),
      [ref]: element.id,
    });
    append(
      graphic,
      "Bounds",
      bounds,
      process ? dc : "http://www.omg.org/spec/DMN/20180521/DC/",
    );
    return element;
  }
  function connect(a: DocumentPart, b: DocumentPart, points: Point[] = []) {
    if (a === b || (process && a.parentElement !== b.parentElement))
      throw Error("Choose different steps in the same process.");
    const flow = process
      ? append(a.parentElement!, "sequenceFlow", {
          id: uid(),
          sourceRef: a.id,
          targetRef: b.id,
        })
      : setRequirement(a, b);
    if (process) {
      append(a, "outgoing").textContent = flow.id;
      const incoming = append(b, "incoming");
      incoming.textContent = flow.id;
      b.insertBefore(incoming, children(b, "outgoing")[0] ?? null);
    }
    const graphic = append(plane, family + "Edge", {
      id: uid(),
      [ref]: flow.id,
    });
    writePoints(
      graphic,
      points.length
        ? points
        : [
            { x: 0, y: 0 },
            { x: 1, y: 1 },
          ],
    );
    return { flow, graphic };
  }
  function remove(selection: ReadonlySet<string>) {
    const ids = new Set(selection);
    for (const e of elements.values())
      if (
        selection.has(attr(e, "sourceRef")) ||
        selection.has(attr(e, "targetRef")) ||
        (e.localName.endsWith("Requirement") &&
          (selection.has(e.parentElement?.id ?? "") ||
            Array.from(e.children).some((c) => {
              const href = attr(c, "href");
              return href.startsWith("#") && selection.has(href.slice(1));
            })))
      )
        ids.add(e.id);
    const removedGraphics = [];
    for (const e of Array.from(doc.select(ns, "*")))
      if (ids.has(attr(e, ref))) {
        removedGraphics.push(e.id || attr(e, ref));
        e.remove();
      }
    for (const e of Array.from(doc.select(root.namespaceURI, "*"))) {
      if (
        ["incoming", "outgoing", "flowNodeRef"].includes(e.localName) &&
        ids.has(e.textContent?.trim() ?? "")
      )
        e.remove();
      if (ids.has(attr(e, "default"))) e.removeAttribute("default");
    }
    ids.forEach((key) => elements.get(key)?.remove());
    return removedGraphics;
  }
  return {
    doc,
    owner,
    active,
    diagrams,
    elements,
    shapes,
    nodes,
    edges,
    add,
    connect,
    remove,
    incomplete,
  };
}
export function writePoints(graphic: DocumentPart, points: Point[]) {
  const old = Array.from(graphic.children).filter(
    (e) => e.localName === "waypoint",
  );
  const before = old[0] ?? graphic.firstChild;
  for (const { x, y } of points)
    graphic.insertBefore(
      append(
        graphic,
        "waypoint",
        { x, y },
        old[0]?.namespaceURI ??
          (graphic.localName === "DMNEdge"
            ? "http://www.omg.org/spec/DMN/20180521/DI/"
            : di),
      ),
      before,
    );
  old.forEach((e) => e.remove());
}
export type DocumentDiagram = ReturnType<typeof readDiagram>;
export type Shape = DocumentDiagram["shapes"][number];
