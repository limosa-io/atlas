import { emptyModel, type Model, type Element } from "./schemas.js";
export function sampleModel(): Model {
  const m = emptyModel("Customer service architecture");
  m.id = "sample-customer-service";
  m.views[0].id = "view-service";
  m.views[0].labels = { en: "Service landscape" };
  const rows = [
    ["BusinessActor", "Customer", 80, 70],
    ["BusinessService", "Customer support", 360, 70],
    ["BusinessProcess", "Resolve a request", 640, 70],
    ["ApplicationComponent", "Customer portal", 80, 260],
    ["ApplicationService", "Case management", 360, 260],
    ["ApplicationComponent", "Service desk", 640, 260],
    ["Node", "Web platform", 80, 450],
    ["SystemSoftware", "Application runtime", 360, 450],
    ["Artifact", "Case records", 640, 450],
  ] as const;
  rows.forEach(([type, name, x, y], i) => {
    const e: Element = {
      id: `element-${i}`,
      type,
      labels: { en: name },
      documentation: {
        en:
          i === 4 ? "Tracks customer requests from intake to resolution." : "",
      },
      properties:
        i === 4 ? { Owner: "Customer operations", Status: "Current" } : {},
    };
    m.elements.push(e);
    m.views[0].nodes.push({
      id: `node-${i}`,
      elementId: e.id,
      kind: "element",
      x,
      y,
      width: 200,
      height: 84,
      style: {},
    });
  });
  for (const [a, b] of [
    [0, 1],
    [1, 2],
    [3, 4],
    [4, 5],
    [6, 7],
    [7, 8],
    [1, 4],
    [4, 7],
  ]) {
    const id = `relationship-${a}-${b}`;
    m.relationships.push({
      id,
      type: "Association",
      source: `element-${a}`,
      target: `element-${b}`,
      labels: {},
      documentation: {},
      properties: {},
    });
    m.views[0].connections.push({
      id: `connection-${a}-${b}`,
      relationshipId: id,
      source: `node-${a}`,
      target: `node-${b}`,
      bendpoints: [],
      style: {},
    });
  }
  return m;
}
