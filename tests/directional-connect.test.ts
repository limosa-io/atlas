import { expect, it } from "vitest";
import { sampleModel } from "../packages/core/src/sample.js";
import {
  createConnected,
  type ConnectionSide,
} from "../packages/core/src/modeling.js";
import { applyCommands, History } from "../packages/core/src/commands.js";

for (const side of ["top", "right", "bottom", "left"] as ConnectionSide[]) {
  it(`creates ${side}, skips obstacles and keeps reverse direction independent`, () => {
    const model = sampleModel(),
      view = model.views[0];
    const source = view.nodes[0];
    view.nodes = [source];
    view.connections = [];
    source.x = 500;
    source.y = 500;
    const before = structuredClone(model);
    const request = {
      viewId: view.id,
      sourceOccurrence: source.id,
      targetType: "ApplicationComponent",
      name: "New application component",
      relationshipType: "Association",
      placementSide: side,
      reverse: true,
    };
    const result = createConnected(model, request);
    const history = new History(model);
    history.apply(result.commands);
    const after = history.model.views[0],
      target = after.nodes.find((n) => n.id === result.occurrenceId)!;
    if (side === "top") expect(target.y + target.height).toBeLessThan(source.y);
    if (side === "bottom")
      expect(target.y).toBeGreaterThan(source.y + source.height);
    if (side === "left") expect(target.x + target.width).toBeLessThan(source.x);
    if (side === "right")
      expect(target.x).toBeGreaterThan(source.x + source.width);
    expect(after.connections[0].target).toBe(source.id);
    expect(after.connections[0].routing?.target).toEqual({
      mode: "side",
      side,
    });
    const second = createConnected(history.model, request);
    const next = applyCommands(
      history.model,
      second.commands,
    ).views[0].nodes.find((n) => n.id === second.occurrenceId)!;
    if (side === "top") expect(next.y + next.height).toBeLessThan(target.y);
    if (side === "bottom")
      expect(next.y).toBeGreaterThan(target.y + target.height);
    if (side === "left") expect(next.x + next.width).toBeLessThan(target.x);
    if (side === "right")
      expect(next.x).toBeGreaterThan(target.x + target.width);
    expect(history.undo()).toEqual(before);
    expect(model).toEqual(before);
  });
}

it("places a reused element outside a nested source using absolute coordinates", () => {
  const model = sampleModel(),
    view = model.views[0];
  const [parent, source] = view.nodes;
  view.nodes = [parent, source];
  view.connections = [];
  parent.x = 1000;
  parent.y = 900;
  parent.width = 700;
  parent.height = 500;
  source.parentId = parent.id;
  source.x = 40;
  source.y = 50;
  const result = createConnected(model, {
    viewId: view.id,
    sourceOccurrence: source.id,
    targetId: source.elementId,
    relationshipType: "Association",
    placementSide: "right",
  });
  const after = applyCommands(model, result.commands);
  const target = after.views[0].nodes.find(
    (n) => n.id === result.occurrenceId,
  )!;
  expect(target.x).toBeGreaterThan(parent.x + parent.width);
  expect(target.y + target.height / 2).toBe(
    parent.y + source.y + source.height / 2,
  );
  expect(target.parentId).toBeUndefined();
  expect(after.elements.length).toBe(model.elements.length);
});
