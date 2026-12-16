import {structure} from "./structured.js";
import { uid, type ReferenceDocument } from "../../core/src/model.js";
import { builder, encoded } from "./xml.js";

// Keep semantic IDs distinct from the shape and plane in BPMN DI.
export function newProcess(name: string): ReferenceDocument {
  const process = uid(),
    start = uid();
  const xml = builder.build({
    "bpmn:definitions": {
      "@xmlns:bpmn": "http://www.omg.org/spec/BPMN/20100524/MODEL",
      "@xmlns:bpmndi": "http://www.omg.org/spec/BPMN/20100524/DI",
      "@xmlns:dc": "http://www.omg.org/spec/DD/20100524/DC",
      "@targetNamespace": "urn:limosa:atlas:bpmn",
      "@id": uid(),
      "bpmn:process": {
        "@id": process,
        "@name": name,
        "@isExecutable": false,
        "bpmn:startEvent": { "@id": start },
      },
      "bpmndi:BPMNDiagram": {
        "@id": uid(),
        "bpmndi:BPMNPlane": {
          "@id": uid(),
          "@bpmnElement": process,
          "bpmndi:BPMNShape": {
            "@id": uid(),
            "@bpmnElement": start,
            "dc:Bounds": { "@x": 120, "@y": 180, "@width": 36, "@height": 36 },
          },
        },
      },
    },
  });
  return structure({
    id: uid(),
    format: "bpmn",
    name,
    data: encoded(new TextEncoder().encode(xml)),
    viewIds: [],
    elementIds: [],
  });
}
