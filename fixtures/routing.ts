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

/** The 32-unit buffer around b puts the long vertical run four units
 * to the left of the source port, creating two unnecessary corners. */
export function shortJogFixture() {
  const model = fixture();
  const view = model.views[0];
  view.nodes.pop();
  view.nodes[0].y = 0;
  Object.assign(view.nodes[1], { x: 78, y: 180 });
  for (const n of view.nodes)
    n.ports = [
      { id: "bottom-" + n.id, name: "Bottom", side: "bottom", offset: 0.5 },
    ];
  view.connections[0].routing = {
    mode: "automatic",
    style: "orthogonal",
    points: [],
    source: { mode: "port", portId: "bottom-a" },
    target: { mode: "port", portId: "bottom-b" },
  };
  return model;
}

/** Three parallel connections share the first box's side with a fourth turn. */
export function parallelLaneFixture(vertical = false) {
  const model = fixture();
  const view = model.views[0];
  const [a, b] = view.nodes;
  a.width = 200;
  Object.assign(b, { x: 298, width: 200 });
  view.nodes[2] = { ...a, id: "c", elementId: "element-c", x: 165, y: -140 };
  model.elements[0].type = "BusinessProcess";
  model.elements[1].type = "BusinessService";
  model.elements[0].labels.en = "Confirm resolution";
  model.elements[1].labels.en = "Customer assistance";
  model.elements.push({
    ...model.elements[0],
    id: "element-c",
    labels: { en: "Support desk" },
  });
  if (vertical)
    for (const node of view.nodes) {
      [node.x, node.y] = [node.y, node.x];
      [node.width, node.height] = [node.height, node.width];
    }
  const ends = [
    ["b", "a"],
    ["a", "b"],
    ["a", "b"],
    ["c", "a"],
  ];
  model.relationships = ends.map(([source, target], i) => ({
    ...model.relationships[0],
    id: "r" + i,
    source: "element-" + source,
    target: "element-" + target,
    type: ["Serving", "Association", "Realization", "Flow"][i],
    labels: {},
  }));
  view.connections = ends.map(([source, target], i) => ({
    ...view.connections[0],
    id: "lane" + i,
    source,
    target,
    relationshipId: "r" + i,
    routing: {
      mode: "automatic",
      style: "orthogonal",
      points: [],
      target:
        i === 3
          ? { mode: "side", side: vertical ? "bottom" : "right" }
          : undefined,
    },
  }));
  return model;
}
