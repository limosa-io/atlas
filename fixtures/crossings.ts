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

export function automaticCrossingFixture() {
  const model = crossingFixture();
  for (const edge of model.views[0].connections)
    edge.routing = { mode: "automatic", style: "orthogonal", points: [] };
  return model;
}

// Three parallel lines from the upper left and one from a nearer box
// all turn into the same crowded side of the lower right box.
export function sharedSideFixture() {
  const model = fixture();
  const view = model.views[0];
  const [a, b] = view.nodes;
  view.nodes = [
    { ...a, x: 0, y: 0, width: 200, height: 84 },
    { ...a, id: "near", x: 476, y: 357, width: 200, height: 84 },
    { ...b, x: 648, y: 735, width: 200, height: 84 },
  ];
  view.connections = ["a", "a", "a", "near"].map((source, i) => ({
    ...view.connections[0],
    source,
    id: "lane" + i,
    routing: {
      mode: "automatic",
      style: "orthogonal",
      points: [],
      source: { mode: "side", side: "bottom" },
      target: { mode: "side", side: "left" },
    },
  }));
  return model;
}

// A return line leaves the same side as four incoming connections. Its
// other end has to fit through the narrow lanes above the middle box.
export function mixedTurnsFixture() {
  const model = sharedSideFixture();
  const view = model.views[0];
  const positions: [string, number, number][] = [
    ["a", 14, 41],
    ["b", 648, 781],
    ["near", 476, 404],
    ["goal", 486, 51],
    ["stream", 638, 223],
    ["req", 648, 595],
  ];
  view.nodes = positions.map(([id, x, y]) => ({
    ...view.nodes[0],
    id,
    x,
    y,
    elementId: "element-" + id,
  }));
  model.elements = view.nodes.map((n) => ({
    ...model.elements[0],
    id: n.elementId!,
    labels: { en: n.id },
  }));
  const links = [
    "a b",
    "a b",
    "a b",
    "near b",
    "b goal",
    "goal near",
    "goal near",
    "near goal",
    "req goal",
    "req near",
  ];
  model.relationships = links.map((link, i) => {
    const [source, target] = link.split(" ");
    return {
      ...model.relationships[0],
      id: "r" + i,
      source: "element-" + source,
      target: "element-" + target,
      type: i === 4 ? "Flow" : "Association",
      labels: {},
    };
  });
  view.connections = links.map((link, i) => {
    const [source, target] = link.split(" ");
    return {
      ...view.connections[0],
      id: "e" + i,
      relationshipId: "r" + i,
      source,
      target,
      routing:
        i < 4
          ? view.connections[0].routing
          : i <= 5
            ? {
                mode: "automatic",
                style: "orthogonal",
                points: [],
                source: { mode: "side", side: i === 4 ? "left" : "bottom" },
              }
            : undefined,
    };
  });
  return model;
}

// Keep the grid and edge order reproducible across router changes.
export function denseFixture(seed: number) {
  const model = fixture();
  const view = model.views[0];
  view.nodes = [];
  view.connections = [];
  for (let i = 0; i < 12; i++)
    view.nodes.push({
      id: "n" + i,
      kind: "element",
      elementId: "element-" + i,
      x: 275 * (i % 4),
      y: 200 * Math.floor(i / 4),
      width: 150,
      height: 84,
      style: {},
    });
  const randomNode = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return "n" + Math.floor((seed / 2 ** 32) * 12);
  };
  const links = new Set<string>();
  while (links.size < 15) {
    const [source, target] = [randomNode(), randomNode()].sort();
    if (source === target || links.has(source + " " + target)) continue;
    links.add(source + " " + target);
    view.connections.push({
      id: "e" + view.connections.length,
      source,
      target,
      relationshipId: "r" + view.connections.length,
      bendpoints: [],
      style: {},
    });
  }
  model.elements = view.nodes.map((n) => ({
    ...model.elements[0],
    id: n.elementId!,
    labels: { en: n.id },
  }));
  model.relationships = view.connections.map((c) => ({
    ...model.relationships[0],
    id: c.relationshipId!,
    source: "element-" + c.source.slice(1),
    target: "element-" + c.target.slice(1),
    type: "Association",
    labels: {},
  }));
  return model;
}

// Long incoming lines, a nearby outcome and several return paths compete
// for the same short edge. An existing tight crossing sits above the group.
export function crowdedRequirementFixture(count: 7 | 8 = 7) {
  const model = fixture(),
    view = model.views[0];
  const boxes: [string, number, number][] = [
    ["facility", -650, -300],
    ["outcome", 12, -46],
    ["requirement", 184, 330],
    ["obstacle", 184, 144],
    ["goal", 200, -270],
    ["far", 500, 240],
    ["right", 500, 0],
  ];
  view.nodes = boxes.map(([id, x, y]) => ({
    ...view.nodes[0],
    id,
    x,
    y,
    width: 200,
    height: 84,
    elementId: "element-" + id,
  }));
  model.elements = view.nodes.map((n) => ({
    ...model.elements[0],
    id: n.elementId!,
    labels: { en: n.id },
  }));
  type Side = "bottom" | "left";
  const links: [string, string, Side, Side][] = [
    ["facility", "requirement", "bottom", "left"],
    ["facility", "requirement", "bottom", "left"],
    ["facility", "requirement", "bottom", "left"],
    ["outcome", "requirement", "bottom", "left"],
    ["requirement", "outcome", "left", "bottom"],
    ["requirement", "goal", "left", "bottom"],
    ["requirement", "right", "left", count === 7 ? "bottom" : "left"],
    [
      "far",
      count === 7 ? "outcome" : "requirement",
      "left",
      count === 7 ? "bottom" : "left",
    ],
  ];
  if (count === 7) links.push(["outcome", "right", "bottom", "bottom"]);
  view.connections = links.map(([source, target, start, end], i) => ({
    ...view.connections[0],
    source,
    target,
    id: "e" + i,
    relationshipId: "r" + i,
    routing: {
      mode: "automatic",
      style: "orthogonal",
      points: [],
      source: { mode: "side", side: start },
      target: { mode: "side", side: end },
    },
  }));
  model.relationships = view.connections.map((c, i) => ({
    ...model.relationships[0],
    id: c.relationshipId!,
    source: "element-" + c.source,
    target: "element-" + c.target,
    type: i < 4 ? "Association" : "Flow",
    labels: {},
  }));
  return model;
}

// Two sets of links compete for the same corridors between the twelve boxes.
export function sharedRunsFixture(seed = 1) {
  const model = denseFixture(seed);
  const extra = denseFixture(seed + 200);
  for (const relationship of extra.relationships)
    model.relationships.push({ ...relationship, id: relationship.id + "b" });
  for (const edge of extra.views[0].connections)
    model.views[0].connections.push({
      ...edge,
      id: edge.id + "b",
      relationshipId: edge.relationshipId + "b",
    });
  return model;
}

// A narrow gap above the source forces independent best-effort solves.
export function tightRunsFixture(vertical = false) {
  const model = fixture();
  const view = model.views[0];
  Object.assign(view.nodes[0], { width: 200, y: 18 });
  Object.assign(view.nodes[1], { width: 200, y: 360, x: 650 });
  Object.assign(view.nodes[2], { x: -10, y: -100, height: 100, width: 900 });
  if (vertical)
    for (const n of view.nodes) {
      [n.x, n.y] = [n.y, n.x];
      [n.width, n.height] = [n.height, n.width];
    }
  const side = vertical ? "left" : "top";
  view.connections = Array.from({ length: 5 }, (_, i) => ({
    ...view.connections[0],
    id: "tight-" + i,
    routing: {
      mode: "automatic",
      style: "orthogonal",
      points: [],
      source: { mode: "side", side },
      target: { mode: "side", side },
    },
  }));
  return model;
}
