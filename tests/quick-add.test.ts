import { it, expect } from "vitest";
import { sampleModel } from "../packages/core/src/sample.js";
import { layers } from "../packages/core/src/model.js";
import { quickAddChoices } from "../packages/core/src/quick-add.js";
import { createConnected } from "../packages/core/src/modeling.js";

it("offers three distinct valid connected creations across ArchiMate layers", () => {
  const model = sampleModel(),
    view = model.views[0],
    node = view.nodes[0];
  const source = model.elements.find((e) => e.id === node.elementId)!;
  model.elements = [source];
  model.relationships = [];
  view.nodes = [node];
  view.connections = [];
  for (const type of Object.values(layers).flat()) {
    source.type = type;
    const choices = quickAddChoices(model, source);
    expect(new Set(choices.map((c) => c.id)).size, type).toBe(3);
    for (const c of choices) {
      expect(
        () =>
          createConnected(model, {
            sourceOccurrence: node.id,
            viewId: view.id,
            targetType: c.id,
            relationshipType: c.relationship,
            name: c.name,
            placementSide: "right",
          }),
        type + " to " + c.id,
      ).not.toThrow();
    }
  }
});
