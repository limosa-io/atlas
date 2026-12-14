import { expect, test } from "vitest";
import { alignToGuides } from "../packages/core/src/guides";
import { sampleModel } from "../packages/core/src/sample";

test("grid matches are exact and span the row and column", () => {
  const view = sampleModel().views[0];
  expect(alignToGuides(view, "node-0", 81, 71, 0).guides).toEqual([]);
  expect(alignToGuides(view, "node-0", 80, 70, 0).guides).toEqual([
    { axis: "x", position: 80, start: 70, end: 534 },
    { axis: "y", position: 70, start: 80, end: 840 },
  ]);
});

test("nested free drags snap locally and draw guides in canvas coordinates", () => {
  const view = sampleModel().views[0];
  view.nodes[1].parentId = view.nodes[2].parentId = "node-0";
  const result = alignToGuides(view, "node-1", 443, 74);
  expect(result).toEqual({
    x: 440,
    y: 70,
    guides: [
      { axis: "x", position: 720, start: 140, end: 224 },
      { axis: "y", position: 140, start: 520, end: 920 },
    ],
  });
});

test("different sizes can align on both centers", () => {
  const view = sampleModel().views[0];
  const node = view.nodes[0];
  node.width = 160;
  node.height = 64;
  expect(alignToGuides(view, node.id, 100, 80, 0).guides).toEqual([
    { axis: "x", position: 180, start: 80, end: 534 },
    { axis: "y", position: 112, start: 100, end: 840 },
  ]);
});
