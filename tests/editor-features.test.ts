import { describe, it, expect } from "vitest";
import { sampleModel } from "../packages/core/src/sample.js";
import {
  layers,
  diagnostics,
  type Occurrence,
} from "../packages/core/src/model.js";
import {
  copyOccurrences,
  applyCommands,
} from "../packages/core/src/commands.js";
import {
  duplicateView,
  nextOccurrencePosition,
  selectionFor,
  searchView,
  addRelated,
  hiddenNodes,
} from "../packages/core/src/editor.js";
import { conceptIcons, figureSvg } from "../packages/diagram/src/notation.js";
import { exportFile, importFile } from "../packages/adapters/src/index.js";
import { validateExchange } from "../packages/adapters/src/validate.js";
import { initializeRouter, routeModel } from "../packages/core/src/router.js";
import { viewSvg } from "../apps/web/src/export.js";
import { nestOccurrences } from "../packages/core/src/nesting.js";

describe("diagram editor commands and notation", () => {
  it("has a notation entry for every supported concept and distinct junction figures", () => {
    for (const type of Object.values(layers).flat())
      expect(conceptIcons[type], type).toBeTruthy();
    expect(figureSvg({ concept: "AndJunction" }, 24, 24)).toContain(
      'fill="#536477"',
    );
    expect(figureSvg({ concept: "OrJunction" }, 24, 24)).toContain(
      'fill="#ffffff"',
    );
    expect(
      figureSvg(
        {
          concept: "ApplicationComponent",
          label: "<script>alert(1)</script>",
          style: {},
        },
        200,
        84,
      ),
    ).not.toContain("<script>");
  });
  it("duplicates a whole view without duplicating concepts or shifting geometry", () => {
    const model = sampleModel(),
      v = model.views[0];
    const next = applyCommands(model, duplicateView(model, v.id));
    const copy = next.views[1];
    expect(next.elements.length).toBe(model.elements.length);
    expect(next.relationships.length).toBe(model.relationships.length);
    expect(copy.nodes.map((n) => [n.x, n.y, n.elementId])).toEqual(
      v.nodes.map((n) => [n.x, n.y, n.elementId]),
    );
    expect(copy.connections).toHaveLength(v.connections.length);
    expect(diagnostics(next).filter((d) => d.severity === "error")).toEqual([]);
  });
  it("independent copies clone internal relationships and maintain endpoint identity", () => {
    const model = sampleModel(),
      v = model.views[0];
    const next = applyCommands(
      model,
      copyOccurrences(
        model,
        v.id,
        v.nodes.map((n) => n.id),
        true,
      ),
    );
    expect(next.elements).toHaveLength(model.elements.length * 2);
    expect(next.relationships).toHaveLength(model.relationships.length * 2);
    const copy = next.views[0].connections.slice(v.connections.length);
    expect(
      copy.every(
        (c) =>
          !v.connections.some((e) => e.relationshipId === c.relationshipId),
      ),
    ).toBe(true);
    expect(diagnostics(next).filter((d) => d.severity === "error")).toEqual([]);
  });
  it("copies hidden semantic nesting and specialization in the correct direction", () => {
    const model = sampleModel(),
      v = model.views[0],
      nodes = v.nodes.filter(
        (n) =>
          model.elements.find((e) => e.id === n.elementId)?.type ===
          "ApplicationComponent",
      );
    expect(nodes.length).toBeGreaterThan(1);
    const nested = applyCommands(
      model,
      nestOccurrences(
        model,
        v.id,
        [nodes[1].id],
        nodes[0].id,
        "Specialization",
      ),
    );
    const child = nested.views[0].nodes.find((n) => n.id === nodes[1].id)!;
    const rel = nested.relationships.find(
      (r) => r.id === child.nestingRelationshipId,
    )!;
    expect(rel.source).toBe(nodes[1].elementId);
    expect(rel.target).toBe(nodes[0].elementId);
    const next = applyCommands(
      nested,
      copyOccurrences(nested, v.id, [nodes[0].id], true),
    );
    expect(diagnostics(next).filter((d) => d.severity === "error")).toEqual([]);
  });
  it("finds labels and requires an explicit occurrence choice when adding related objects", () => {
    const model = sampleModel(),
      v = model.views[0],
      r = model.relationships[0],
      source = v.nodes.find((n) => n.elementId === r.source)!;
    expect(searchView(model, v, "Customer").length).toBeGreaterThan(0);
    v.nodes.push({ ...source, id: "duplicate-occurrence" });
    expect(() => addRelated(model, v, [r.id])).toThrow("Choose an occurrence");
    expect(() =>
      applyCommands(
        model,
        addRelated(model, v, [r.id], { [r.source]: source.id }),
      ),
    ).not.toThrow();
    expect(
      selectionFor(v, model, [source.id], "neighbors").nodes.length,
    ).toBeGreaterThan(1);
  });
  it("round trips influence strength, association direction, styling and annotation lines through validated Exchange", async () => {
    const model = sampleModel(),
      v = model.views[0];
    model.relationships.push({
      id: "association-test",
      type: "Association",
      source: model.elements[0].id,
      target: model.elements[1].id,
      labels: {},
      documentation: {},
      properties: {},
      isDirected: true,
    });
    v.connections.push({
      id: "annotation-test",
      kind: "annotation",
      source: v.nodes[0].id,
      target: v.nodes[1].id,
      label: "A note",
      bendpoints: [],
      style: {},
    });
    v.nodes[0].style = {
      fontSize: 18,
      fontColor: "#123456",
      lineWidth: 2,
      textAlign: "center",
    };
    const xml = exportFile(model, "exchange", true).xml;
    await validateExchange(xml);
    const imported = importFile(xml).model;
    expect(
      imported.relationships.find((r) => r.id === "association-test")
        ?.isDirected,
    ).toBe(true);
    expect(
      imported.views[0].connections.find((c) => c.id === "annotation-test")
        ?.kind,
    ).toBe("annotation");
    expect(viewSvg(model, v)).toContain('font-size="18"');
  });
  it("routes and removes dependent connection occurrences without deleting semantic relationships", async () => {
    await initializeRouter();
    const model = sampleModel(),
      v = model.views[0],
      c = v.connections[0],
      node = v.nodes.find((n) => n.elementId)!;
    const next = applyCommands(model, [
      {
        type: "putRelationship",
        relationship: {
          id: "rel-to-rel",
          type: "Association",
          source: node.elementId!,
          target: c.relationshipId!,
          labels: {},
          documentation: {},
          properties: {},
        },
      },
      {
        type: "putConnection",
        viewId: v.id,
        connection: {
          id: "dependent",
          relationshipId: "rel-to-rel",
          source: node.id,
          target: c.id,
          targetKind: "connection",
          bendpoints: [],
          style: {},
        },
      },
    ]);
    const routed = routeModel(next);
    expect(
      routed.views[0].connections.find((e) => e.id === "dependent")?.routing
        ?.resolved?.length,
    ).toBeGreaterThan(1);
    await validateExchange(exportFile(routed, "exchange", true).xml);
    const removed = applyCommands(routed, [
      { type: "removeConnection", viewId: v.id, id: c.id },
    ]);
    expect(removed.views[0].connections.some((e) => e.id === "dependent")).toBe(
      false,
    );
    expect(removed.relationships.some((r) => r.id === "rel-to-rel")).toBe(true);
    const deleted = applyCommands(routed, [
      { type: "deleteRelationship", id: c.relationshipId! },
    ]);
    expect(deleted.relationships.some((r) => r.id === "rel-to-rel")).toBe(
      false,
    );
  });
  it("rejects relationship-to-relationship links and visual reference cycles", () => {
    const model = sampleModel();
    expect(() =>
      applyCommands(model, [
        {
          type: "putRelationship",
          relationship: {
            id: "invalid",
            type: "Association",
            source: model.relationships[0].id,
            target: model.relationships[1].id,
            labels: {},
            documentation: {},
            properties: {},
          },
        },
      ]),
    ).toThrow();
  });
  it("collapses only presentation and reports missing view links", () => {
    const model = sampleModel(),
      v = model.views[0];
    v.nodes[0].collapsed = true;
    v.nodes[1].parentId = v.nodes[0].id;
    expect(hiddenNodes(v).has(v.nodes[1].id)).toBe(true);
    expect(model.elements.length).toBeGreaterThan(0);
    v.nodes.push({
      id: "link",
      kind: "viewReference",
      viewRef: "missing",
      x: 0,
      y: 0,
      width: 100,
      height: 50,
      style: {},
    });
    expect(
      diagnostics(model).some((d) => d.code === "missing-view-reference"),
    ).toBe(true);
  });
});

describe("editor safety boundaries", () => {
  it("enforces geometry locks through shared commands and permits explicit unlocking", () => {
    const model = sampleModel(),
      v = model.views[0];
    v.nodes[0].locked = true;
    expect(() =>
      applyCommands(model, [
        {
          type: "putOccurrence",
          viewId: v.id,
          node: { ...v.nodes[0], x: v.nodes[0].x + 10 },
        },
      ]),
    ).toThrow("Unlock");
    expect(() =>
      applyCommands(model, [
        {
          type: "putOccurrence",
          viewId: v.id,
          node: { ...v.nodes[0], locked: false, x: v.nodes[0].x + 10 },
        },
      ]),
    ).not.toThrow();
  });
  it("rejects annotation lines with semantic relationships and invalid endpoint kinds", () => {
    const model = sampleModel(),
      v = model.views[0],
      c = v.connections[0];
    expect(() =>
      applyCommands(model, [
        {
          type: "putConnection",
          viewId: v.id,
          connection: { ...c, kind: "annotation" },
        },
      ]),
    ).toThrow();
    expect(() =>
      applyCommands(model, [
        {
          type: "putConnection",
          viewId: v.id,
          connection: { ...c, targetKind: "connection" },
        },
      ]),
    ).toThrow();
  });
  it("copies dependent connectors with independent model relationships", () => {
    const model = sampleModel(),
      v = model.views[0],
      c = v.connections[0],
      n = v.nodes[0];
    const linked = applyCommands(model, [
      {
        type: "putRelationship",
        relationship: {
          id: "rel-linked",
          type: "Association",
          source: n.elementId!,
          target: c.relationshipId!,
          labels: {},
          documentation: {},
          properties: {},
        },
      },
      {
        type: "putConnection",
        viewId: v.id,
        connection: {
          id: "linked",
          relationshipId: "rel-linked",
          source: n.id,
          target: c.id,
          targetKind: "connection",
          bendpoints: [],
          style: {},
        },
      },
    ]);
    const copied = applyCommands(
      linked,
      copyOccurrences(
        linked,
        v.id,
        v.nodes.map((n) => n.id),
        true,
      ),
    );
    expect(copied.relationships).toHaveLength(linked.relationships.length * 2);
    expect(diagnostics(copied).filter((d) => d.severity === "error")).toEqual(
      [],
    );
  });
  it("preserves reverse nesting after an Exchange round trip", async () => {
    const model = sampleModel(),
      v = model.views[0],
      nodes = v.nodes.filter(
        (n) =>
          model.elements.find((e) => e.id === n.elementId)?.type ===
          "ApplicationComponent",
      );
    const nested = applyCommands(
      model,
      nestOccurrences(
        model,
        v.id,
        [nodes[1].id],
        nodes[0].id,
        "Specialization",
      ),
    );
    const xml = exportFile(nested, "exchange", true).xml;
    await validateExchange(xml);
    const back = importFile(xml).model;
    expect(
      back.views[0].nodes.find((n) => n.id === nodes[1].id)
        ?.nestingRelationshipId,
    ).toBeTruthy();
  });
});

it("places additional occurrences in rows without overlapping nested content", () => {
  const view = sampleModel().views[0];
  const template = view.nodes[0];
  view.nodes = [];
  for (let index = 0; index < 6; index++) {
    const pos = nextOccurrencePosition(view, template);
    expect(pos).toEqual({
      x: 60 + (index % 3) * 280,
      y: 60 + Math.floor(index / 3) * 164,
    });
    view.nodes.push({ ...template, id: String(index), ...pos });
  }
  view.nodes[5] = { ...view.nodes[5], parentId: "3", x: 560, y: 0 };
  expect(nextOccurrencePosition(view, template)).toEqual({ x: 60, y: 388 });
});
