import { propertyText } from "../../core/src/schemas.js";
import { DOMParser, XMLSerializer, type Element as Xml } from "@xmldom/xmldom";
import {
  emptyModel,
  label,
  uid,
  type Model,
  type View,
} from "../../core/src/model.js";
import {
  extraTypes,
  languageOf,
  umlFamilies,
} from "../../core/src/languages.js";
import { connectionPath } from "../../core/src/routing-geometry.js";
import { absolutePosition } from "../../core/src/nesting.js";
import { fingerprint } from "./source.js";

const xmi = "http://www.omg.org/spec/XMI/20131001",
  uml = "http://www.omg.org/spec/UML/20161101",
  di = "http://www.omg.org/spec/UML/20161101/UMLDI";
const attr = (e: Xml, k: string) => e.getAttribute(k) ?? "";
const xa = (e: Xml, k: string) =>
  Array.from(e.attributes).find(
    (a) => a.localName === k && a.namespaceURI?.includes("XMI"),
  )?.value ?? "";
const type = (e: Xml) => (xa(e, "type") || e.localName || "").split(":").pop()!;
const children = (e: Xml) =>
  Array.from(e.childNodes).filter((x): x is Xml => x.nodeType === 1);
const ref = (e: Xml) =>
  attr(e, "modelElement") ||
  attr(e, "element") ||
  attr(e, "subject") ||
  xa(children(e).find((o) => o.localName === "modelElement") ?? e, "idref");
const rels = new Set([
  "Association",
  "Generalization",
  "Dependency",
  "InterfaceRealization",
  "PackageImport",
  "Deployment",
  "Include",
  "Extend",
  "Extension",
  "Connector",
  "Transition",
  "Message",
  "ControlFlow",
  "ObjectFlow",
  "CommunicationPath",
]);
const families = Object.entries(umlFamilies);
export function readUml(text: string, issues: string[]) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text))
    throw Error("Unsupported XML declaration.");
  const doc = new DOMParser().parseFromString(text, "application/xml");
  const nodes = Array.from(doc.getElementsByTagName("*"));
  const root = nodes.find(
    (e) =>
      (["Model", "Package", "Profile"].includes(type(e)) &&
        e.namespaceURI?.includes("uml")) ||
      (["Model", "Package", "Profile"].includes(type(e)) &&
        e.namespaceURI?.includes("UML")),
  );
  if (!root) throw Error("Expected a UML Model, Package or Profile in XMI.");
  const model = emptyModel(attr(root, "name") || "UML model");
  model.id = xa(root, "id") || model.id;
  const ids = new Map<string, Xml>();
  for (const e of nodes) {
    const id = xa(e, "id");
    if (!id) continue;
    if (ids.has(id)) throw Error("Duplicate XMI identifier " + id);
    ids.set(id, e);
  }
  const objects = new Map<string, Model["elements"][number]>();
  const common = (e: Xml, id: string, type: string) => ({
    id,
    type,
    labels: { en: attr(e, "name") },
    documentation: {
      en:
        children(e).find((x) => x.localName === "ownedComment")?.textContent ??
        "",
    },
    properties: Object.fromEntries(
      children(e)
        .filter(
          (x) =>
            x.namespaceURI === "urn:limosa:atlas:uml" &&
            x.localName === "field",
        )
        .map((x) => [attr(x, "name"), x.textContent ?? ""]),
    ),
  });
  for (const [id, e] of ids) {
    const t = "UML." + (attr(e, "atlas:kind") || type(e));
    if (e === root || !extraTypes.has(t)) continue;
    const item = common(e, id, t);
    for (const [tag, k] of [
      ["ownedAttribute", "Attributes"],
      ["ownedOperation", "Operations"],
      ["slot", "Slots"],
      ["ownedLiteral", "Literals"],
    ]) {
      const rows = children(e)
        .filter((x) => x.localName === tag && !attr(x, "association"))
        .map((x) => {
          const target = ids.get(attr(x, "type")),
            dataType = target ? attr(target, "name") : attr(x, "type");
          return (
            attr(x, "name") +
            (tag === "ownedOperation" ? "()" : "") +
            (dataType ? " : " + dataType : "")
          );
        });
      if (rows.length) item.properties[k] ??= rows.join("\n");
    }
    objects.set(id, item);
    model.elements.push(item);
  }
  const relationships = new Map<string, Model["relationships"][number]>();
  for (const [id, e] of ids) {
    let t = type(e);
    if (t === "generalization") t = "Generalization";
    if (!rels.has(t)) continue;
    const ends = attr(e, "memberEnd")
      .split(/\s+/)
      .map((key) => ids.get(key))
      .filter((x): x is Xml => !!x);
    if (!ends.length)
      ends.push(...children(e).filter((x) => x.localName === "ownedEnd"));
    const parent = e.parentNode as Xml;
    const source =
      attr(e, "client") ||
      attr(e, "source") ||
      attr(e, "specific") ||
      (ends[0] ? attr(ends[0], "type") : xa(parent, "id"));
    const target =
      attr(e, "supplier") ||
      attr(e, "target") ||
      attr(e, "general") ||
      attr(e, "addition") ||
      attr(e, "extendedCase") ||
      attr(e, "importedPackage") ||
      (ends[1] ? attr(ends[1], "type") : "");
    if (!objects.has(source) || !objects.has(target)) {
      issues.push("Unresolved UML relationship " + id);
      continue;
    }
    if (ends.some((x) => attr(x, "aggregation") === "composite"))
      t = "Composition";
    else if (ends.some((x) => attr(x, "aggregation") === "shared"))
      t = "Aggregation";
    const item = {
      ...common(e, id, attr(e, "atlas:kind") || t),
      source,
      target,
    };
    ends.slice(0, 2).forEach((end, i) => {
      const value = (k: string) =>
        attr(end, k) ||
        attr(
          children(end).find((x) => x.localName === k + "Value") ?? end,
          "value",
        );
      if (value("lower") || value("upper"))
        item.properties[i ? "Target multiplicity" : "Source multiplicity"] =
          (value("lower") || "1") + ".." + (value("upper") || "1");
    });
    relationships.set(id, item);
    model.relationships.push(item);
  }
  const family = families
    .map(([name, types]) => ({
      name,
      count: model.elements.filter((e) => types.includes(e.type.slice(4)))
        .length,
    }))
    .sort((a, b) => b.count - a.count)[0].name;
  model.views = [];
  const diagrams = nodes.filter(
    (e) => type(e).endsWith("Diagram") && type(e) !== "DiagramElement",
  );
  for (const d of diagrams.length ? diagrams : [undefined]) {
    const view: View = {
      ...emptyModel().views[0],
      notation: "uml",
      family: d
        ? attr(d, "atlas:family") ||
          families.find(([f]) =>
            type(d).includes(f.replaceAll(" ", "")),
          )?.[0] ||
          family
        : family,
    };
    view.labels.en = (d && attr(d, "name")) || view.family!;
    if (d) view.id = xa(d, "id") || view.id;
    const parts = d ? Array.from(d.getElementsByTagName("*")) : [];
    const positions = new Map<string, string>();
    function place(id: string, shape?: Xml) {
      const bounds =
        shape &&
        children(shape).find((x) => x.localName?.toLowerCase() === "bounds");
      const i = view.nodes.length,
        element = objects.get(id)!;
      const size = languageOf(element.type).dimensions(element.type);
      const n = {
        id: (shape && xa(shape, "id")) || uid(),
        kind: "element" as const,
        elementId: id,
        x: bounds ? Number(attr(bounds, "x")) : 50 + (i % 4) * 245,
        y: bounds ? Number(attr(bounds, "y")) : 50 + Math.floor(i / 4) * 180,
        width: (bounds && Number(attr(bounds, "width"))) || size.width,
        height: (bounds && Number(attr(bounds, "height"))) || size.height,
        style: {},
      };
      positions.set(id, n.id);
      view.nodes.push(n);
    }
    for (const s of parts)
      if (type(s).endsWith("Shape") && objects.has(ref(s))) place(ref(s), s);
    if (!view.nodes.length && !d) for (const id of objects.keys()) place(id);
    for (const r of relationships.values()) {
      const edge = parts.find(
        (x) => type(x).endsWith("Edge") && ref(x) === r.id,
      );
      const endpoint = (end: "source" | "target") =>
        (edge && view.nodes.find((n) => n.id === attr(edge, end))?.id) ||
        positions.get(r[end]);
      const source = endpoint("source"),
        target = endpoint("target");
      if (!source || !target || (d && !edge)) continue;
      const points = edge
        ? children(edge)
            .filter((x) => x.localName === "waypoint")
            .map((x) => ({ x: Number(attr(x, "x")), y: Number(attr(x, "y")) }))
            .slice(1, -1)
        : [];
      view.connections.push({
        id: (edge && xa(edge, "id")) || uid(),
        source,
        target,
        relationshipId: r.id,
        style: {},
        bendpoints: points,
      });
    }
    model.views.push(view);
  }
  if (!objects.size && !diagrams.length)
    throw Error("No recognized UML objects or diagrams.");
  issues.push(
    "Experimental UML XMI. Check ownership, signatures, profiles, behavior and Diagram Interchange geometry. Edited exports rebuild supported objects.",
  );
  return model;
}
export function writeUml(model: Model) {
  if (
    model.source?.format === "uml" &&
    model.source.baseline === fingerprint(model)
  )
    return model.source.xml;
  const doc = new DOMParser().parseFromString(
    '<xmi:XMI xmlns:xmi="' +
      xmi +
      '" xmlns:uml="' +
      uml +
      '" xmlns:umldi="' +
      di +
      '" xmlns:atlas="urn:limosa:atlas:uml"/>',
    "application/xml",
  );
  const add = (parent: Xml, name: string, attrs: Record<string, string>) => {
    const e = doc.createElement(name);
    parent.appendChild(e);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  const m = add(doc.documentElement!, "uml:Model", {
    "xmi:id": model.id,
    name: model.name,
  });
  const objects = new Map<string, Xml>();
  function details(e: Xml, item: Model["elements"][number]) {
    if (item.documentation.en)
      add(add(e, "ownedComment", { "xmi:id": uid() }), "body", {}).textContent =
        item.documentation.en;
    for (const [name, v] of Object.entries(item.properties))
      add(e, "atlas:field", { name }).textContent = propertyText(v);
  }
  for (const item of model.elements.filter((e) => e.type.startsWith("UML."))) {
    const t = item.type.slice(4);
    const e = add(m, "packagedElement", {
      "xmi:type": "uml:" + t,
      "xmi:id": item.id,
      name: label(item),
    });
    objects.set(item.id, e);
    details(e, item);
    for (const [k, name] of [
      ["Attributes", "ownedAttribute"],
      ["Operations", "ownedOperation"],
      ["Literals", "ownedLiteral"],
    ])
      for (const line of propertyText(item.properties[k]).split("\n").filter(Boolean) ??
        []) {
        const [identifier, dataType] = line.split(/\s*:\s*/);
        const field = add(e, name, {
          "xmi:id": uid(),
          name: identifier.replace(/\(.*\)/, ""),
        });
        const target = model.elements.find((x) => label(x) === dataType);
        if (target) field.setAttribute("type", target.id);
      }
  }
  for (const r of model.relationships) {
    const parent = objects.get(r.source);
    if (!parent || !objects.has(r.target)) continue;
    const common = { "xmi:id": r.id, name: label(r) };
    let e: Xml;
    if (r.type === "Generalization")
      e = add(parent, "generalization", { ...common, general: r.target });
    else if (
      ["Association", "Composition", "Aggregation", "Link"].includes(r.type)
    ) {
      const a = uid(),
        b = uid();
      e = add(m, "packagedElement", {
        ...common,
        "xmi:type": "uml:Association",
        memberEnd: a + " " + b,
        "atlas:kind": r.type,
      });
      for (const [i, id] of [a, b].entries()) {
        const end = add(e, "ownedEnd", {
          "xmi:id": id,
          type: i ? r.target : r.source,
          association: r.id,
        });
        if (!i && r.type !== "Association" && r.type !== "Link")
          end.setAttribute(
            "aggregation",
            r.type === "Composition" ? "composite" : "shared",
          );
        const mult =
          r.properties[i ? "Target multiplicity" : "Source multiplicity"];
        if (mult) {
          const [lo, hi] = propertyText(mult).split("..");
          end.setAttribute("lower", lo);
          end.setAttribute("upper", hi || lo);
        }
      }
    } else
      e = add(m, "packagedElement", {
        ...common,
        "xmi:type": "uml:" + (r.type === "ReturnMessage" ? "Message" : r.type),
        "atlas:kind": r.type,
        client: r.source,
        supplier: r.target,
      });
    details(e, r);
  }
  for (const v of model.views.filter((v) => v.notation === "uml")) {
    const d = add(doc.documentElement!, "umldi:UMLDiagram", {
      "xmi:id": v.id,
      name: label(v),
      "atlas:family": v.family ?? "Class",
    });
    for (const n of v.nodes)
      if (n.elementId && objects.has(n.elementId)) {
        const p = absolutePosition(v, n.id);
        add(
          add(d, "ownedElement", {
            "xmi:type": "umldi:UMLShape",
            "xmi:id": n.id,
            modelElement: n.elementId,
          }),
          "bounds",
          {
            x: String(p.x),
            y: String(p.y),
            width: String(n.width),
            height: String(n.height),
          },
        );
      }
    for (const c of v.connections)
      if (c.relationshipId) {
        const edge = add(d, "ownedElement", {
          "xmi:type": "umldi:UMLEdge",
          "xmi:id": c.id,
          modelElement: c.relationshipId,
          source: c.source,
          target: c.target,
        });
        for (const p of connectionPath(v, c))
          add(edge, "waypoint", { x: String(p.x), y: String(p.y) });
      }
  }
  return new XMLSerializer().serializeToString(doc);
}
