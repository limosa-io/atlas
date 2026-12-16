import {structure} from "./structured.js";
import { uid, type ReferenceDocument } from "../../core/src/model.js";
import { builder, encoded } from "./xml.js";
export function newDecision(name: string): ReferenceDocument {
  const decision = uid();
  const xml = builder.build({
    definitions: {
      "@xmlns": "https://www.omg.org/spec/DMN/20191111/MODEL/",
      "@xmlns:dmndi": "https://www.omg.org/spec/DMN/20191111/DMNDI/",
      "@xmlns:dc": "http://www.omg.org/spec/DMN/20180521/DC/",
      "@xmlns:di": "http://www.omg.org/spec/DMN/20180521/DI/",
      "@id": uid(),
      "@name": name,
      "@namespace": "urn:limosa:atlas:dmn",
      decision: {
        "@id": decision,
        "@name": name,
        variable: { "@id": uid(), "@name": name, "@typeRef": "string" },
        decisionTable: {
          "@id": uid(),
          "@hitPolicy": "UNIQUE",
          input: {
            "@id": uid(),
            "@label": "Input",
            inputExpression: {
              "@id": uid(),
              "@typeRef": "string",
              text: "input",
            },
          },
          output: { "@id": uid(), "@label": "Result", "@typeRef": "string" },
          rule: {
            "@id": uid(),
            inputEntry: { "@id": uid(), text: "-" },
            outputEntry: { "@id": uid(), text: '"Result"' },
          },
        },
      },
      "dmndi:DMNDI": {
        "dmndi:DMNDiagram": {
          "@id": uid(),
          "dmndi:DMNShape": {
            "@id": uid(),
            "@dmnElementRef": decision,
            "dc:Bounds": { "@x": 180, "@y": 120, "@width": 180, "@height": 80 },
          },
        },
      },
    },
  });
  return structure({
    id: uid(),
    format: "dmn",
    name,
    data: encoded(new TextEncoder().encode(xml)),
    viewIds: [],
    elementIds: [],
  });
}
