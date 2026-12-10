import { emptyModel, type Model } from "../packages/core/src/model.js";
export function fixture(): Model {
  const m = emptyModel();
  m.views[0].id = "view";
  m.elements = ["a", "b"].map((id) => ({
    id: "element-" + id,
    type: "ApplicationComponent",
    labels: { en: id },
    documentation: {},
    properties: {},
  }));
  m.relationships = [
    {
      id: "r",
      type: "Flow",
      source: "element-a",
      target: "element-b",
      labels: { en: "data <flow>" },
      documentation: {},
      properties: {},
    },
  ];
  m.views[0].nodes = [
    {
      id: "a",
      elementId: "element-a",
      kind: "element",
      x: 0,
      y: 100,
      width: 100,
      height: 80,
      style: {},
    },
    {
      id: "b",
      elementId: "element-b",
      kind: "element",
      x: 500,
      y: 100,
      width: 100,
      height: 80,
      style: {},
    },
    {
      id: "obstacle",
      kind: "note",
      x: 230,
      y: 70,
      width: 130,
      height: 140,
      style: {},
    },
  ];
  m.views[0].connections = [
    {
      id: "c",
      relationshipId: "r",
      source: "a",
      target: "b",
      bendpoints: [],
      style: {},
    },
  ];
  return m;
}
