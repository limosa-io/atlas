import { it, expect } from "vitest";
import { examples, instantiateExample } from "../packages/examples/src/index";
import { diagnostics } from "../packages/core/src/model";
import { exportFile, importFile } from "../packages/adapters/src/index";
it("provides twenty independent valid models with round-trip identities", () => {
  expect(examples).toHaveLength(20);
  for (const e of examples) {
    const m = instantiateExample(e.id),
      copy = instantiateExample(e.id);
    expect(m.id).not.toBe(copy.id);
    expect(diagnostics(m).filter((d) => d.severity === "error")).toEqual([]);
    for (const format of ["exchange", "archi"] as const) {
      const back = importFile(exportFile(m, format, true).xml).model;
      expect(back.elements.map((x) => x.id).sort()).toEqual(
        m.elements.map((x) => x.id).sort(),
      );
      expect(
        back.relationships.map((x) => [x.id, x.source, x.target]).sort(),
      ).toEqual(m.relationships.map((x) => [x.id, x.source, x.target]).sort());
      expect(
        back.views.map((v) =>
          v.nodes.map((n) => [n.id, n.elementId, n.x, n.y, n.width, n.height]),
        ),
      ).toEqual(
        m.views.map((v) =>
          v.nodes.map((n) => [n.id, n.elementId, n.x, n.y, n.width, n.height]),
        ),
      );
    }
  }
});

it("validates every exchange export against the official pinned schemas", async () => {
  const { validateExchange } =
    await import("../packages/adapters/src/validate");
  for (const e of examples) {
    const validation = validateExchange(
      exportFile(instantiateExample(e.id), "exchange", true).xml,
    );
    if (e.id === "sustainable-manufacturing")
      await expect(validation).rejects.toThrow("ValueStream");
    else await validation;
  }
});

it("has distinct opening architectures and complete view coverage", () => {
  const signatures = new Set<string>();
  for (const entry of examples) {
    const model = instantiateExample(entry.id);
    const types = new Map(model.elements.map((e) => [e.id, e.type]));
    const opening = model.views.find((v) => v.id === entry.openingView)!;
    signatures.add(
      JSON.stringify({
        nodes: opening.nodes.map((n) => types.get(n.elementId!)).sort(),
        edges: opening.connections
          .map((c) => {
            const r = model.relationships.find(
              (r) => r.id === c.relationshipId,
            )!;
            return [types.get(r.source), r.type, types.get(r.target)].join(":");
          })
          .sort(),
      }),
    );
    expect(
      new Set(model.views.flatMap((v) => v.nodes.map((n) => n.elementId))).size,
      entry.id,
    ).toBe(model.elements.length);
    expect(
      new Set(
        model.views.flatMap((v) => v.connections.map((c) => c.relationshipId)),
      ).size,
      entry.id,
    ).toBe(model.relationships.length);
    expect(model.properties.sourceBasis).toBeTruthy();
    for (const view of model.views) {
      expect(new Set(view.nodes.map((n) => n.id)).size).toBe(view.nodes.length);
      for (const node of view.nodes) {
        expect(types.has(node.elementId!)).toBe(true);
        for (const other of view.nodes.filter((n) => n.id !== node.id)) {
          expect(
            node.x + node.width <= other.x ||
              other.x + other.width <= node.x ||
              node.y + node.height <= other.y ||
              other.y + other.height <= node.y,
          ).toBe(true);
        }
      }
    }
  }
  expect(signatures.size).toBe(examples.length);
});

it("isolates edits to model, relationship and occurrence data", () => {
  const first = instantiateExample(examples[0].id);
  first.elements[0].labels.en = "Changed";
  first.views[0].nodes[0].x = -999;
  first.relationships[0].target = "changed";
  const second = instantiateExample(examples[0].id);
  expect(second.elements[0].labels.en).not.toBe("Changed");
  expect(second.views[0].nodes[0].x).not.toBe(-999);
  expect(second.relationships[0].target).not.toBe("changed");
});
