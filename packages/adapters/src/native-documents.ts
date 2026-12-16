import {structure,currentData} from "./structured.js";
import { DOMParser, type Element as Xml } from "@xmldom/xmldom";
import {
  emptyModel,
  label,
  uid,
  type Model,
  type ReferenceDocument,
} from "../../core/src/model.js";
import { builder, decoded, encoded } from "./xml.js";
import { detect } from "./detect.js";

export type DocumentLanguage = "BPMN" | "DMN";
const tags = new Map(
  Object.entries({
    BPMN_StartEvent: "startEvent",
    BPMN_EndEvent: "endEvent",
    BPMN_IntermediateEvent: "intermediateCatchEvent",
    BPMN_Task: "task",
    BPMN_CallActivity: "callActivity",
    BPMN_SubProcess: "subProcess",
    BPMN_Gateway: "exclusiveGateway",
    BPMN_DataObjectReference: "dataObjectReference",
    BPMN_SequenceFlow: "sequenceFlow",
    DMN_Decision: "decision",
    DMN_InputData: "inputData",
    DMN_KnowledgeSource: "knowledgeSource",
    DMN_BusinessKnowledgeModel: "businessKnowledgeModel",
    DMN_InformationRequirement: "informationRequirement",
    DMN_AuthorityRequirement: "authorityRequirement",
    DMN_KnowledgeRequirement: "knowledgeRequirement",
  }),
);
export const documentType = (type: string) => tags.has(type);
const nativeTags = new Map([...tags].map(([key, value]) => [value, key]));
const bpmnModel = "http://www.omg.org/spec/BPMN/20100524/MODEL";
const dmnModel = "https://www.omg.org/spec/DMN/20191111/MODEL/";
const read = (e: Xml, k: string) => e.getAttribute(k) ?? "";
const lower = (value: string) => value.replace(/^.*:/, "");
const elements = (e: Xml) => Array.from(e.getElementsByTagName("*"));
const num = (e: Xml, k: string) => Number(read(e, k)) || 0;
export function documentProjection(
  doc: ReferenceDocument,
  warn: (s: string) => void,
) {
  const m = emptyModel(doc.name),
    text = new TextDecoder().decode(decoded(currentData(doc)));
  const process = doc.format === "bpmn";
  if (detect(text) !== doc.format) throw Error("Document format mismatch.");
  const root = new DOMParser().parseFromString(
    text,
    "application/xml",
  ).documentElement!;
  const nodes = elements(root);
  const concepts = new Map<string, string>();
  const common = (e: Xml, type: string) => ({
    id: read(e, "id") || uid(),
    type,
    labels: { en: read(e, "name") },
    documentation: {},
    properties: {},
  });
  for (const e of nodes) {
    if (e.namespaceURI !== (process ? bpmnModel : dmnModel)) continue;
    const local = e.localName ?? "";
    const type =
      nativeTags.get(local) ??
      (process && local.endsWith("Task")
        ? "BPMN_Task"
        : process && local.endsWith("Gateway")
          ? "BPMN_Gateway"
          : undefined);
    if (!type || type === "BPMN_SequenceFlow" || type.endsWith("Requirement"))
      continue;
    const item = common(e, type);
    concepts.set(item.id, type);
    m.elements.push(item);
  }
  const rels = new Set<string>();
  for (const e of nodes) {
    const type = nativeTags.get(e.localName ?? "");
    if (
      !type ||
      (type !== "BPMN_SequenceFlow" && !type.endsWith("Requirement"))
    )
      continue;
    const source = process
      ? read(e, "sourceRef")
      : read(
          elements(e).find(
            (child) =>
              child.parentNode === e &&
              child.namespaceURI === e.namespaceURI &&
              child.localName?.startsWith("required"),
          ) ?? e,
          "href",
        ).replace(/^#/, "");
    const target = process
      ? read(e, "targetRef")
      : read(e.parentNode as Xml, "id");
    if (!concepts.has(source) || !concepts.has(target)) {
      warn("Some document dependencies could not be mapped.");
      continue;
    }
    const item = { ...common(e, type), source, target };
    rels.add(item.id);
    m.relationships.push(item);
  }
  m.views = [];
  for (const diagram of nodes.filter(
    (n) => n.localName === (process ? "BPMNDiagram" : "DMNDiagram"),
  )) {
    const v = emptyModel().views[0];
    v.id = read(diagram, "id") || v.id;
    v.labels.en = read(diagram, "name") || m.name;
    const parts = elements(diagram);
    const occ = new Map<string, string>();
    for (const s of parts.filter(
      (o) => o.localName === (process ? "BPMNShape" : "DMNShape"),
    )) {
      const elementId = lower(
          read(s, process ? "bpmnElement" : "dmnElementRef"),
        ),
        b = elements(s).find((o) => o.localName === "Bounds");
      if (!b || !concepts.has(elementId)) continue;
      const id = read(s, "id") || uid();
      occ.set(elementId, id);
      v.nodes.push({
        id,
        elementId,
        kind: "element",
        x: num(b, "x"),
        y: num(b, "y"),
        width: num(b, "width") || 100,
        height: num(b, "height") || 60,
        style: {},
      });
    }
    for (const s of parts.filter(
      (o) => o.localName === (process ? "BPMNEdge" : "DMNEdge"),
    )) {
      const relationshipId = lower(
          read(s, process ? "bpmnElement" : "dmnElementRef"),
        ),
        r = m.relationships.find((x) => x.id === relationshipId);
      if (!r) continue;
      const source = occ.get(r.source),
        target = occ.get(r.target);
      if (!source || !target) continue;
      v.connections.push({
        id: read(s, "id") || uid(),
        source,
        target,
        relationshipId,
        style: {},
        bendpoints: elements(s)
          .filter((o) => o.localName === "waypoint")
          .slice(1, -1)
          .map((o) => ({ x: num(o, "x"), y: num(o, "y") })),
      });
    }
    m.views.push(v);
  }
  if (!m.elements.length)
    throw Error("No recognized " + doc.format + " records for " + doc.name);
  warn(
    process
      ? "BPMN conversion flattens subprocesses and omits collaboration and lane semantics, task variants, event details and extensions."
      : "DMN conversion includes the requirements graph only. Tables, rules, FEEL and decision services stay in Atlas.",
  );
  return m;
}
export function nativeDocument(
  m: Model,
  language: DocumentLanguage,
): ReferenceDocument {
  const process = language === "BPMN",
    target = uid();
  const root: Record<string, unknown> = {
    "@xmlns": process ? bpmnModel : dmnModel,
    "@id": uid(),
    "@name": m.name,
    ...(process
      ? {
          "@xmlns:bpmndi": "http://www.omg.org/spec/BPMN/20100524/DI",
          "@xmlns:dc": "http://www.omg.org/spec/DD/20100524/DC",
          "@xmlns:di": "http://www.omg.org/spec/DD/20100524/DI",
          "@targetNamespace": "urn:limosa:bpmn",
        }
      : {
          "@xmlns:dmndi": "https://www.omg.org/spec/DMN/20191111/DMNDI/",
          "@xmlns:dc": "http://www.omg.org/spec/DMN/20180521/DC/",
          "@xmlns:di": "http://www.omg.org/spec/DMN/20180521/DI/",
          "@namespace": "urn:limosa:dmn",
        }),
  };
  const semantic = process ? { "@id": target, "@name": m.name } : root;
  if (process) root.process = semantic;
  const append = (o: Record<string, unknown>, k: string, v: unknown) => {
    ((o[k] ??= []) as unknown[]).push(v);
  };
  const items = new Map<string, Record<string, unknown>>();
  for (const e of m.elements) {
    const tag = tags.get(e.type);
    if (!tag) continue;
    const item = { "@id": e.id, "@name": label(e) };
    append(semantic, tag, item);
    items.set(e.id, item);
  }
  for (const r of m.relationships) {
    const tag = tags.get(r.type);
    if (!tag) continue;
    if (process)
      append(semantic, tag, {
        "@id": r.id,
        "@name": label(r),
        "@sourceRef": r.source,
        "@targetRef": r.target,
      });
    else {
      const source = m.elements.find((e) => e.id === r.source)?.type;
      const required =
        source === "DMN_InputData"
          ? "requiredInput"
          : source === "DMN_BusinessKnowledgeModel"
            ? "requiredKnowledge"
            : source === "DMN_KnowledgeSource"
              ? "requiredAuthority"
              : "requiredDecision";
      append(items.get(r.target)!, tag, {
        "@id": r.id,
        [required]: { "@href": "#" + r.source },
      });
    }
  }
  for (const v of m.views) {
    const shapes = v.nodes
      .filter((n) => n.elementId)
      .map((n) => ({
        "@id": n.id,
        [process ? "@bpmnElement" : "@dmnElementRef"]: n.elementId,
        "dc:Bounds": {
          "@x": n.x,
          "@y": n.y,
          "@width": n.width,
          "@height": n.height,
        },
      }));
    const center = (id: string) => {
      const n = v.nodes.find((n) => n.id === id)!;
      return { x: n.x + n.width / 2, y: n.y + n.height / 2 };
    };
    const edges = v.connections
      .filter((c) => c.relationshipId)
      .map((c) => ({
        "@id": c.id,
        [process ? "@bpmnElement" : "@dmnElementRef"]: c.relationshipId,
        "di:waypoint": [
          center(c.source),
          ...c.bendpoints,
          center(c.target),
        ].map((p) => ({ "@x": p.x, "@y": p.y })),
      }));
    if (process)
      append(root, "bpmndi:BPMNDiagram", {
        "@id": v.id,
        "@name": label(v),
        "bpmndi:BPMNPlane": {
          "@id": uid(),
          "@bpmnElement": target,
          "bpmndi:BPMNShape": shapes,
          "bpmndi:BPMNEdge": edges,
        },
      });
    else
      append(
        (root["dmndi:DMNDI"] ??= {}) as Record<string, unknown>,
        "dmndi:DMNDiagram",
        {
          "@id": v.id,
          "@name": label(v),
          "dmndi:DMNShape": shapes,
          "dmndi:DMNEdge": edges,
        },
      );
  }
  const data = encoded(
    new TextEncoder().encode(builder.build({ definitions: root })),
  );
  return structure({
    name: m.name,
    id: m.id,
    format: process ? "bpmn" : "dmn",
    data,
    elementIds: [],
    viewIds: [],
  });
}
