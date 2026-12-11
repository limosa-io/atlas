import { expect, it } from "vitest";
import { bridgePath, crossingGaps } from "../packages/diagram/src/crossings.js";
import { projectDiagram } from "../packages/diagram/src/projection.js";
import { viewSvg } from "../packages/diagram/src/svg.js";
import { crossingFixture } from "../fixtures/crossings.js";

it("gaps only one connector and shares the crossing with exports without mutating geometry", () => {
  const model = crossingFixture(),
    view = model.views[0];
  const original = structuredClone(model);
  const edges = projectDiagram(model, view).edges;
  expect(edges[0].data.crossingGaps).toEqual([{ x: 300, y: 240 }]);
  expect(edges[1].data.crossingGaps).toEqual([]);
  expect(viewSvg(model, view)).toContain(
    '<circle cx="300" cy="240" r="8" fill="black"/>',
  );
  expect(model).toEqual(original);
});
it("handles diagonal crossings, excluding shared endpoints, near corners and overlaps", () => {
  const a = {
    id: "a",
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 100 },
    ],
  };
  expect(
    crossingGaps([
      a,
      {
        id: "b",
        points: [
          { x: 0, y: 100 },
          { x: 100, y: 0 },
        ],
      },
    ]).get("a"),
  ).toEqual([{ x: 50, y: 50 }]);
  for (const points of [
    a.points,
    [
      { x: 100, y: 100 },
      { x: 100, y: 200 },
    ],
    [
      { x: 1, y: -50 },
      { x: 1, y: 50 },
    ],
  ])
    expect(crossingGaps([a, { id: "b", points }]).get("a")).toEqual([]);
});
it("removes gaps when a crossing moves away", () => {
  const model = crossingFixture(),
    view = model.views[0];
  view.connections[1].routing!.resolved = [
    { x: 700, y: 80 },
    { x: 700, y: 400 },
  ];
  expect(projectDiagram(model, view).edges[0].data.crossingGaps).toEqual([]);
});

it("curves the overpass within the gap and preserves the endpoints", () => {
  const model = crossingFixture(),
    view = model.views[0];
  const over = projectDiagram(model, view).edges[1];
  expect(over.data.crossingBridges).toEqual([{ x: 300, y: 240 }]);
  const path = bridgePath(over.data.displayPoints, over.data.crossingBridges);
  expect(path).toBe("M300,80 L300,234 C292,234 292,246 300,246 L300,400");
  expect(viewSvg(model, view)).toContain(`d="${path}"`);
});
