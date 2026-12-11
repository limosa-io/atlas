import { fixture } from "./routing.js";
export function fanFixture() {
  const model = fixture();
  model.name = "Connector spacing";
  const view = model.views[0];
  const source = { ...view.nodes[0], x: 60, y: 180, width: 190, height: 140 };
  view.nodes = [
    source,
    ...[40, 200, 360].map((y, i) => ({
      ...view.nodes[1],
      id: `target-${i}`,
      elementId: `element-target-${i}`,
      x: 550,
      y,
      width: 190,
    })),
  ];
  model.elements[0].labels.en = "Shared component";
  model.elements = [
    model.elements[0],
    ...["Upper service", "Middle service", "Lower service"].map((name, i) => ({
      ...model.elements[1],
      id: `element-target-${i}`,
      labels: { en: name },
    })),
  ];
  model.relationships = ["Flow", "Association", "Triggering"].map(
    (type, i) => ({
      ...model.relationships[0],
      id: `r-${i}`,
      type,
      target: `element-target-${i}`,
      labels: {},
    }),
  );
  view.connections = model.relationships.map((r, i) => ({
    ...view.connections[0],
    id: `c-${i}`,
    relationshipId: r.id,
    target: `target-${i}`,
    routing: {
      mode: "automatic" as const,
      style: "orthogonal" as const,
      points: [],
      source: { mode: "side" as const, side: "right" as const },
    },
  }));
  return model;
}
