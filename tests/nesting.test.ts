import { expect, it } from "vitest";
import { sampleModel } from "../packages/core/src/sample.js";
import {
  applyCommands,
  copyOccurrences,
  History,
  reconnectRelationship,
} from "../packages/core/src/commands.js";
import {
  absolutePosition,
  groupOccurrences,
  nestOccurrences,
  nestingOptions,
  isNestedConnection,
  dissolveContainer,
  orderedNodes,
} from "../packages/core/src/nesting.js";
import {
  groupingEffects,
  relationshipDiagnostics,
} from "../packages/core/src/relationships.js";
import { exportFile, importFile } from "../packages/adapters/src/index.js";
import { validateExchange } from "../packages/adapters/src/validate.js";
const rel = (id: string, type: string, source: string, target: string) => ({
  id,
  type,
  source,
  target,
  labels: {},
  documentation: {},
  properties: {},
});
it("wraps selected objects in a semantic Grouping without moving their absolute positions", () => {
  const m = sampleModel(),
    v = m.views[0];
  const before = absolutePosition(v, "node-3");
  const after = applyCommands(
    m,
    groupOccurrences(
      m,
      v.id,
      ["node-3", "node-4"],
      "Aggregation",
      "Applications",
    ),
  );
  const view = after.views[0];
  const group = after.elements.find((e) => e.type === "Grouping")!;
  expect(group.labels.en).toBe("Applications");
  expect(
    after.relationships.filter((r) => r.source === group.id).map((r) => r.type),
  ).toEqual(["Aggregation", "Aggregation"]);
  expect(absolutePosition(view, "node-3")).toEqual(before);
  expect(
    view.connections.filter((c) => isNestedConnection(view, c)),
  ).toHaveLength(2);
  expect(
    orderedNodes(view).findIndex((n) => n.elementId === group.id),
  ).toBeLessThan(orderedNodes(view).findIndex((n) => n.id === "node-3"));
});
it("visual frames do not create model relationships; dissolving preserves objects and positions", () => {
  const m = sampleModel(),
    v = m.views[0];
  const grouped = applyCommands(
    m,
    groupOccurrences(m, v.id, ["node-3", "node-4"], "visual", "Applications"),
  );
  const container = grouped.views[0].nodes.find((n) => n.kind === "group")!;
  expect(grouped.relationships).toEqual(m.relationships);
  expect(grouped.elements).toEqual(m.elements);
  const dissolved = applyCommands(
    grouped,
    dissolveContainer(grouped, v.id, container.id),
  );
  expect(dissolved.views[0].nodes).toHaveLength(v.nodes.length);
  expect(absolutePosition(dissolved.views[0], "node-3")).toEqual(
    absolutePosition(v, "node-3"),
  );
});
it("offers Assignment rather than Composition for component behavior and reuses relationships", () => {
  const m = sampleModel();
  m.elements.find((e) => e.id === "element-4")!.type = "ApplicationFunction";
  const v = m.views[0];
  expect(nestingOptions(m, v.id, "node-3", ["node-4"])).toContain("Assignment");
  expect(nestingOptions(m, v.id, "node-3", ["node-4"])).not.toContain(
    "Composition",
  );
  const nested = applyCommands(
    m,
    nestOccurrences(m, v.id, ["node-4"], "node-3", "Assignment"),
  );
  const repeated = applyCommands(
    nested,
    nestOccurrences(nested, v.id, ["node-4"], "node-3", "Assignment"),
  );
  expect(repeated.relationships.length).toBe(m.relationships.length + 1);
  expect(() =>
    nestOccurrences(m, v.id, ["node-4"], "node-3", "Composition"),
  ).toThrow();
});
it("un-nesting retains semantics, restores the line and preserves screen position with one undo", () => {
  const m = sampleModel(),
    v = m.views[0],
    h = new History(m);
  const nested = h.apply(
    nestOccurrences(m, v.id, ["node-5"], "node-3", "Composition"),
  );
  const before = absolutePosition(nested.views[0], "node-5");
  const relId = nested.views[0].nodes.find(
    (n) => n.id === "node-5",
  )!.nestingRelationshipId!;
  const free = h.apply(nestOccurrences(nested, v.id, ["node-5"]));
  expect(absolutePosition(free.views[0], "node-5")).toEqual(before);
  expect(free.relationships.some((r) => r.id === relId)).toBe(true);
  expect(
    free.views[0].connections.filter((c) =>
      isNestedConnection(free.views[0], c),
    ),
  ).toHaveLength(0);
  expect(h.undo().views[0].nodes.find((n) => n.id === "node-5")!.parentId).toBe(
    "node-3",
  );
});
it("rejects containment cycles and preserves child coordinates when deleting a parent element", () => {
  const m = sampleModel(),
    v = m.views[0];
  const nested = applyCommands(
    m,
    nestOccurrences(m, v.id, ["node-5"], "node-3", "Composition"),
  );
  expect(() => nestOccurrences(nested, v.id, ["node-3"], "node-5")).toThrow(
    "ancestor",
  );
  const before = absolutePosition(nested.views[0], "node-5");
  const result = applyCommands(nested, [
    { type: "deleteElement", id: "element-3", confirmed: true },
  ]);
  expect(absolutePosition(result.views[0], "node-5")).toEqual(before);
  expect(
    result.views[0].nodes.find((n) => n.id === "node-5")!.nestingRelationshipId,
  ).toBeUndefined();
});
it("copies an entire subtree, moving only its root offset", () => {
  const m = sampleModel(),
    v = m.views[0];
  const grouped = applyCommands(
    m,
    groupOccurrences(m, v.id, ["node-3", "node-5"], "Aggregation", "Apps"),
  );
  const parent = grouped.views[0].nodes.find(
    (n) => !v.nodes.some((o) => o.id === n.id),
  )!;
  const copy = applyCommands(
    grouped,
    copyOccurrences(grouped, v.id, [parent.id]),
  );
  const newNodes = copy.views[0].nodes.filter(
    (n) => !grouped.views[0].nodes.some((o) => o.id === n.id),
  );
  expect(newNodes).toHaveLength(3);
  const child = newNodes.find((n) => n.elementId === "element-3")!;
  expect(child.parentId).toBe(
    newNodes.find((n) => n.elementId === parent.elementId)!.id,
  );
  const pos = absolutePosition(copy.views[0], child.id),
    original = absolutePosition(grouped.views[0], "node-3");
  expect(pos).toEqual({ x: original.x + 32, y: original.y + 32 });
});
it("enforces composition ownership and cycles while allowing shared aggregation", () => {
  const m = sampleModel();
  m.relationships = [rel("a", "Composition", "element-3", "element-5")];
  expect(() =>
    applyCommands(m, [
      {
        type: "putRelationship",
        relationship: rel("b", "Composition", "element-5", "element-3"),
      },
    ]),
  ).toThrow("itself");
  m.elements.push({ ...m.elements[3], id: "another" });
  expect(() =>
    applyCommands(m, [
      {
        type: "putRelationship",
        relationship: rel("b", "Composition", "another", "element-5"),
      },
    ]),
  ).toThrow("one whole");
  expect(
    applyCommands(m, [
      {
        type: "putRelationship",
        relationship: rel("b", "Aggregation", "another", "element-5"),
      },
    ]).relationships,
  ).toHaveLength(2);
});
it("expands Grouping shorthand only to compatible member pairs without saving inferred edges", () => {
  const m = sampleModel(),
    v = m.views[0];
  const grouped = applyCommands(
    m,
    groupOccurrences(m, v.id, ["node-3", "node-8"], "Aggregation", "Mixed"),
  );
  const group = grouped.elements.find((e) => e.type === "Grouping")!;
  grouped.relationships.push(rel("serve", "Serving", group.id, "element-0"));
  const before = grouped.relationships.length;
  const effects = groupingEffects(grouped).effects.filter(
    (e) => e.relationshipId === "serve",
  );
  expect(effects.find((e) => e.source === "element-3")?.supported).toBe(true);
  expect(effects.find((e) => e.source === "element-8")?.supported).toBe(false);
  expect(grouped.relationships).toHaveLength(before);
});
it("round trips nested membership and absolute geometry through both formats", async () => {
  const m = sampleModel(),
    v = m.views[0];
  const nested = applyCommands(
    m,
    groupOccurrences(m, v.id, ["node-3", "node-5"], "Aggregation", "Apps"),
  );
  for (const format of ["exchange", "archi"] as const) {
    const xml = exportFile(nested, format).xml;
    if (format === "exchange") await validateExchange(xml);
    const recovered = importFile(xml).model;
    expect(absolutePosition(recovered.views[0], "node-3")).toEqual(
      absolutePosition(nested.views[0], "node-3"),
    );
    expect(
      recovered.views[0].nodes.find((n) => n.id === "node-3")!
        .nestingRelationshipId,
    ).toBe(
      nested.views[0].nodes.find((n) => n.id === "node-3")!
        .nestingRelationshipId,
    );
    expect(relationshipDiagnostics(recovered)).toEqual([]);
  }
});
it("clears stale nesting presentation when its relationship is deleted or reconnected", () => {
  const m = sampleModel(),
    v = m.views[0];
  const nested = applyCommands(
    m,
    nestOccurrences(m, v.id, ["node-5"], "node-3", "Composition"),
  );
  const id = nested.views[0].nodes.find(
    (n) => n.id === "node-5",
  )!.nestingRelationshipId!;
  const deleted = applyCommands(nested, [{ type: "deleteRelationship", id }]);
  expect(
    deleted.views[0].nodes.find((n) => n.id === "node-5")!
      .nestingRelationshipId,
  ).toBeUndefined();
  const changed = applyCommands(
    nested,
    reconnectRelationship(nested, id, "element-5", "element-3"),
  );
  expect(
    changed.views[0].nodes.find((n) => n.id === "node-5")!
      .nestingRelationshipId,
  ).toBeUndefined();
});
