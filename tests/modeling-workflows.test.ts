import { describe, it, expect } from "vitest";
import { sampleModel } from "../packages/core/src/sample.js";
import { applyCommands, History } from "../packages/core/src/commands.js";
import { emptyModel, diagnostics } from "../packages/core/src/model.js";
import {
  createConnected,
  exploreDependencies,
  explorationView,
} from "../packages/core/src/modeling.js";
import {
  viewpoints,
  starterPattern,
  inViewpoint,
} from "../packages/core/src/viewpoints.js";
import {
  diagnosticLocations,
  diagnosticRepairs,
} from "../packages/core/src/modeling-help.js";

describe("guided modeling", () => {
  it("creates a connected concept atomically, rejects invalid pairs and undoes once", () => {
    const model = sampleModel(),
      before = structuredClone(model),
      history = new History(model);
    const source = model.views[0].nodes.find(
      (n) =>
        model.elements.find((e) => e.id === n.elementId)?.type ===
        "ApplicationComponent",
    )!;
    const request = {
      viewId: model.views[0].id,
      sourceOccurrence: source.id,
      targetType: "ApplicationFunction",
      name: "Validate customer",
      relationshipType: "Assignment",
    };
    const result = createConnected(model, request);
    history.apply(result.commands);
    expect(history.model.elements).toHaveLength(model.elements.length + 1);
    expect(history.model.relationships).toHaveLength(
      model.relationships.length + 1,
    );
    expect(
      diagnostics(history.model).filter((d) => d.severity === "error"),
    ).toEqual([]);
    expect(history.undo()).toEqual(before);
    expect(() =>
      createConnected(model, {
        ...request,
        targetType: "BusinessActor",
        relationshipType: "Access",
      }),
    ).toThrow();
    expect(model).toEqual(before);
  });
  it("reuses concepts, supports incoming direction and creates a separate occurrence", () => {
    const model = sampleModel(),
      view = model.views[0],
      source = view.nodes[0],
      target = model.elements[1];
    const result = createConnected(model, {
      viewId: view.id,
      sourceOccurrence: source.id,
      targetId: target.id,
      relationshipType: "Association",
      reverse: true,
    });
    const next = applyCommands(model, result.commands);
    expect(next.elements).toEqual(model.elements);
    expect(next.relationships.at(-1)).toMatchObject({
      source: target.id,
      target: source.elementId,
    });
    expect(next.views[0].nodes.at(-1)?.elementId).toBe(target.id);
  });
  for (const profile of viewpoints)
    it(`inserts a valid ${profile.name} starting pattern without moving existing content`, () => {
      const model = sampleModel(),
        view = model.views[0];
      const next = applyCommands(
        model,
        starterPattern(model, view, profile.name),
      );
      expect(next.views[0].nodes.slice(0, view.nodes.length)).toEqual(
        view.nodes,
      );
      expect(diagnostics(next).filter((d) => d.severity === "error")).toEqual(
        [],
      );
      const added = next.elements.slice(model.elements.length);
      expect(added.every((e) => inViewpoint(next.views[0], e.type))).toBe(true);
    });
  it("uses concept-level guidance but leaves unknown custom profiles unrestricted", () => {
    const view = emptyModel().views[0];
    expect(
      inViewpoint({ ...view, viewpoint: "Organization" }, "BusinessProcess"),
    ).toBe(false);
    expect(
      inViewpoint({ ...view, viewpoint: "Custom" }, "BusinessProcess"),
    ).toBe(true);
  });
});
function graphModel() {
  const model = emptyModel();
  model.elements = ["a", "b", "c", "d"].map((id) => ({
    id,
    type: "ApplicationComponent",
    labels: { en: id },
    documentation: {},
    properties: {},
  }));
  model.relationships = [
    ["a", "b"],
    ["b", "c"],
    ["c", "a"],
    ["c", "d"],
    ["a", "b"],
  ].map(([source, target], i) => ({
    id: `r${i}`,
    source,
    target,
    type: i === 4 ? "Flow" : "Association",
    labels: {},
    documentation: {},
    properties: {},
  }));
  return model;
}
describe("dependency exploration", () => {
  it('handles imported identifiers that match object prototype properties', () => {
    const model = graphModel();
    model.elements[1].id = '__proto__';
    for (const r of model.relationships) { if (r.source === 'b') r.source = '__proto__'; if (r.target === 'b') r.target = '__proto__'; }
    const result = exploreDependencies(model, { root: 'a', direction: 'outgoing', depth: 6 });
    expect(result.elements).toEqual(['a', '__proto__', 'c', 'd']);
    expect(result.depths['__proto__']).toBe(1);
  });

  it("bounds cycles and depth, respects direction, filters, collapse and result limits", () => {
    const model = graphModel(),
      options = { root: "a", direction: "outgoing" as const, depth: 1 };
    expect(exploreDependencies(model, options).elements).toEqual(["a", "b"]);
    expect(
      exploreDependencies(model, { ...options, direction: "incoming" })
        .elements,
    ).toEqual(["a", "c"]);
    expect(
      exploreDependencies(model, { ...options, direction: "both" }).elements,
    ).toEqual(["a", "b", "c"]);
    expect(
      exploreDependencies(model, { ...options, depth: 6 }).elements,
    ).toEqual(["a", "b", "c", "d"]);
    expect(
      exploreDependencies(model, { ...options, depth: 6, collapsed: ["b"] })
        .elements,
    ).toEqual(["a", "b"]);
    expect(
      exploreDependencies(model, { ...options, depth: 6, limit: 2 }).truncated,
    ).toBe(true);
    expect(
      exploreDependencies(model, { ...options, relationshipType: "Flow" })
        .relationships,
    ).toEqual(["r4"]);
    expect(
      exploreDependencies(model, { ...options, root: "missing" }).elements,
    ).toEqual([]);
  });
  it("creates a normal view with fresh occurrence IDs and shared concepts, leaving source unchanged", () => {
    const model = graphModel(),
      before = structuredClone(model),
      history = new History(model);
    const view = explorationView(model, {
      root: "a",
      direction: "both",
      depth: 3,
    });
    expect(model).toEqual(before);
    history.apply([{ type: "putView", view }]);
    expect(history.model.elements).toEqual(model.elements);
    expect(history.model.relationships).toEqual(model.relationships);
    expect(history.model.views[0]).toEqual(before.views[0]);
    expect(view.nodes.every((n) => n.id !== n.elementId)).toBe(true);
    expect(history.undo()).toEqual(before);
  });
});
describe("modeling assistance", () => {
  it("locates all relationship occurrences and offers explicit validated repairs", () => {
    const model = sampleModel(),
      relation = model.relationships[0];
    relation.type = "NotAType";
    const d = diagnostics(model).find(
      (d) =>
        d.code === "relationship-not-allowed" && d.objectId === relation.id,
    )!;
    const repairs = diagnosticRepairs(model, d);
    expect(repairs.length).toBeGreaterThan(0);
    expect(diagnosticLocations(model, relation.id).length).toBeGreaterThan(0);
    for (const repair of repairs) {
      const next = applyCommands(model, repair.commands);
      expect(next.elements).toEqual(model.elements);
      expect(next.relationships).toHaveLength(model.relationships.length);
      expect(
        diagnostics(next).some(
          (d) =>
            d.code === "relationship-not-allowed" && d.objectId === relation.id,
        ),
      ).toBe(false);
    }
  });
});
