import { fixture } from "./routing.js";
export function crossingFixture(dashed = false) {
  const model = fixture();
  const view = model.views[0];
  view.nodes = [
    { ...view.nodes[0], x: 0, y: 200 },
    { ...view.nodes[1], x: 500, y: 200 },
    { ...view.nodes[0], id: "top", x: 250, y: 0 },
    { ...view.nodes[1], id: "bottom", x: 250, y: 400 },
  ];
  model.relationships[0].type = dashed ? "Flow" : "Association";
  model.relationships[0].labels = {};
  view.connections = [
    {
      ...view.connections[0],
      routing: {
        mode: "manual",
        style: "polyline",
        points: [],
        resolved: [
          { x: 100, y: 240 },
          { x: 500, y: 240 },
        ],
      },
    },
    {
      ...view.connections[0],
      id: "vertical",
      source: "top",
      target: "bottom",
      routing: {
        mode: "manual",
        style: "polyline",
        points: [],
        resolved: [
          { x: 300, y: 80 },
          { x: 300, y: 400 },
        ],
      },
    },
  ];
  return model;
}
