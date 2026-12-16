import { describe, it, expect } from "vitest";
import { sampleModel } from "../packages/core/src/sample.js";
import {
  applyCommands,
  reconnectRelationship,
  History,
  copyOccurrences,
  deletionImpact,
} from "../packages/core/src/commands.js";
import {
  analyze,
  diagnostics,
  emptyModel,
} from "../packages/core/src/model.js";
import {
  importFile,
  exportFile,
  exportZip,
} from "../packages/adapters/src/index.js";
import { execFileSync } from "node:child_process";
describe("canonical commands", () => {
  it("reverses repeated occurrences and their manual routing across views", () => {
    const m = sampleModel();
    const view = m.views[0];
    const c = view.connections[0];
    c.routing = {
      mode: "manual",
      style: "polyline",
      source: { mode: "side", side: "right" },
      target: { mode: "side", side: "left" },
      points: [
        { id: "p", x: 300, y: 80 },
        { id: "q", x: 340, y: 90 },
      ],
      label: { t: 0.25, dx: 1, dy: 2 },
      signature: "stale",
    };
    const second = structuredClone(view);
    second.id = "second";
    second.nodes.push({ ...second.nodes[0], id: "copy" });
    second.connections[0].source = "copy";
    m.views.push(second);
    const r = m.relationships[0];
    const next = applyCommands(
      m,
      reconnectRelationship(m, r.id, r.target, r.source),
    );
    expect(next.views.map((v) => v.connections[0].target)).toEqual([
      "node-0",
      "copy",
    ]);
    for (const v of next.views) {
      const line = v.connections[0];
      expect(line.source).toBe("node-1");
      expect(line.routing).toMatchObject({
        source: c.routing.target,
        target: c.routing.source,
        points: c.routing.points.slice().reverse(),
        label: { t: 0.75, dx: 1, dy: 2 },
      });
      expect(line.routing?.signature).toBeUndefined();
    }
  });
  it("updates one element across views and preserves content when removing an occurrence", () => {
    const m = sampleModel();
    m.views.push({
      ...structuredClone(m.views[0]),
      id: "other",
      nodes: [{ ...m.views[0].nodes[0], id: "other-node" }],
      connections: [],
    });
    const next = applyCommands(m, [
      {
        type: "putElement",
        element: { ...m.elements[0], labels: { en: "Renamed" } },
      },
      { type: "removeOccurrence", viewId: "view-service", id: "node-0" },
    ]);
    expect(next.elements[0].labels.en).toBe("Renamed");
    expect(next.views[1].nodes[0].elementId).toBe(m.elements[0].id);
    expect(next.relationships).toHaveLength(m.relationships.length);
    expect(m.elements[0].labels.en).toBe("Customer");
  });
  it("rolls back an invalid atomic batch", () => {
    const m = sampleModel();
    expect(() =>
      applyCommands(m, [
        { type: "renameModel", name: "Changed" },
        {
          type: "putOccurrence",
          viewId: "view-service",
          node: { ...m.views[0].nodes[0], elementId: "missing" },
        },
      ]),
    ).toThrow();
    expect(m.name).toBe("Customer service architecture");
  });
  it("deletes model references only after explicit confirmation", () => {
    const m = sampleModel();
    expect(deletionImpact(m, "element-0").occurrences).toEqual(["node-0"]);
    expect(() =>
      applyCommands(m, [{ type: "deleteElement", id: "element-0" }]),
    ).toThrow();
    const next = applyCommands(m, [
      { type: "deleteElement", id: "element-0", confirmed: true },
    ]);
    expect(diagnostics(next)).toEqual([]);
    expect(next.elements).toHaveLength(8);
    expect(next.views[0].nodes).toHaveLength(8);
  });
  it("supports undo redo and invalidates history on external revisions", () => {
    const h = new History(sampleModel());
    h.apply([{ type: "renameModel", name: "New" }]);
    expect(h.undo().name).toBe("Customer service architecture");
    expect(h.redo().name).toBe("New");
    h.reset(sampleModel(), 2);
    expect(h.canUndo).toBe(false);
  });
  it("copies occurrences with fresh IDs and shared elements", () => {
    const m = sampleModel();
    const next = applyCommands(
      m,
      copyOccurrences(m, "view-service", ["node-0", "node-1"]),
    );
    expect(next.elements).toHaveLength(9);
    expect(next.views[0].nodes).toHaveLength(11);
    expect(diagnostics(next)).toEqual([]);
  });
  it("traverses cycles once and distinguishes reachability", () => {
    const m = sampleModel();
    m.relationships.push({
      ...m.relationships[0],
      id: "cycle",
      source: "element-7",
      target: "element-0",
    });
    const r = analyze(m, "element-0");
    expect(new Set(r.reachable).size).toBe(r.reachable.length);
    expect(r.reachable).not.toContain("element-0");
    expect(r.traversalLabel).toContain("not formally derived");
  });
  it("rejects nesting cycles and unsupported semantic rules", () => {
    const m = sampleModel();
    expect(() =>
      applyCommands(m, [
        {
          type: "putOccurrence",
          viewId: m.views[0].id,
          node: { ...m.views[0].nodes[0], parentId: "node-0" },
        },
      ]),
    ).toThrow();
    expect(() =>
      applyCommands(m, [
        {
          type: "putRelationship",
          relationship: { ...m.relationships[0], id: "new", type: "Access" },
        },
      ]),
    ).toThrow("not allowed");
  });
  it("handles the performance fixture", () => {
    const m = emptyModel();
    for (let i = 0; i < 1000; i++) {
      m.elements.push({
        id: `e${i}`,
        type: "ApplicationComponent",
        labels: { en: `Component ${i}` },
        documentation: {},
        properties: {},
      });
      if (i < 300)
        m.views[0].nodes.push({
          id: `n${i}`,
          elementId: `e${i}`,
          kind: "element",
          x: (i % 20) * 200,
          y: Math.floor(i / 20) * 100,
          width: 160,
          height: 70,
          style: {},
        });
    }
    expect(analyze(m).elements).toBe(1000);
    expect(diagnostics(m)).toEqual([]);
  });
});
describe("file adapters", () => {
  for (const format of ["exchange", "archi"] as const)
    it(`${format} round trip keeps semantics and supported layout after editing`, () => {
      const m = sampleModel();
      m.elements[0].labels.nl = "Klant";
      m.views[0].nodes.push({
        ...m.views[0].nodes[0],
        id: "repeat",
        x: 10,
        y: 15,
        parentId: "node-3",
      });
      m.views[0].connections[0].bendpoints = [{ x: 320, y: 110 }];
      const first = importFile(exportFile(m, format).xml).model;
      const edited = applyCommands(first, [
        {
          type: "putElement",
          element: {
            ...first.elements[0],
            labels: { ...first.elements[0].labels, en: "Updated customer" },
          },
        },
      ]);
      const result = importFile(exportFile(edited, format, true).xml).model;
      expect(result.elements.map((e) => e.id)).toEqual(
        m.elements.map((e) => e.id),
      );
      expect(result.elements[0].labels.en).toBe("Updated customer");
      expect(
        result.views[0].nodes.map((n) => [n.id, n.x, n.y, n.parentId]),
      ).toEqual(first.views[0].nodes.map((n) => [n.id, n.x, n.y, n.parentId]));
      expect(result.views[0].connections[0].bendpoints).toEqual(
        m.views[0].connections[0].bendpoints,
      );
      expect(result.elements[4].properties.Owner).toBe("Customer operations");
      if (format === "exchange")
        expect(result.elements[0].labels.nl).toBe("Klant");
    });
  it("rejects unsafe XML and malformed input", () => {
    expect(() =>
      importFile(
        '<!DOCTYPE model [<!ENTITY x SYSTEM "file:///etc/passwd">]><model>&x;</model>',
      ),
    ).toThrow("entities");
    expect(() => importFile("<model>")).toThrow("malformed");
  });
  it("requires loss acknowledgement and retains original source", () => {
    const xml = exportFile(sampleModel(), "exchange").xml;
    const m = importFile(xml).model;
    expect(m.source?.xml).toBe(xml);
    expect(() => exportFile(m, "archi")).toThrow("acknowledge");
    expect(importFile(exportZip(m, true)).model.elements).toHaveLength(9);
  });
  it("exports selected views with referenced content", () => {
    const m = sampleModel();
    m.views.push({ ...emptyModel().views[0], id: "empty" });
    expect(
      importFile(exportFile(m, "exchange", true, ["empty"]).xml).model.elements,
    ).toHaveLength(0);
  });
  it("validates generated exchange XML against pinned official schemas", () => {
    expect(() =>
      execFileSync("python3", ["scripts/validate-xsd.py", "-"], {
        input: exportFile(sampleModel(), "exchange").xml,
      }),
    ).not.toThrow();
  });
});
it("validates XML using the browser-compatible WASM schema engine", async () => {
  const { validateExchange } =
    await import("../packages/adapters/src/validate.js");
  await expect(
    validateExchange(exportFile(sampleModel(), "exchange").xml),
  ).resolves.toBeUndefined();
  await expect(validateExchange("<model/>")).rejects.toThrow();
});
it.each(["guided", "manual"] as const)(
  "reconnection resets %s routes across views and undo restores them",
  async (mode) => {
    const m = sampleModel();
    const connection = m.views[0].connections[0];
    connection.routing = {
      mode,
      style: "orthogonal",
      points: [{ id: "pin", x: 200, y: 200 }],
      label: { t: 0.4, dx: 12, dy: 20 },
      resolved: [
        { x: 0, y: 0 },
        { x: 200, y: 200 },
      ],
      signature: "old",
      source: { mode: "side", side: "left" },
      target: { mode: "side", side: "right" },
    };
    const second = structuredClone(m.views[0]);
    second.id = "second-view";
    for (const n of second.nodes) n.id = `second-${n.id}`;
    for (const c of second.connections) {
      c.id = `second-${c.id}`;
      c.source = `second-${c.source}`;
      c.target = `second-${c.target}`;
    }
    m.views.push(second);
    const history = new History(m);
    const updated = history.apply(
      reconnectRelationship(m, m.relationships[0].id, "element-3", "element-4"),
    );
    expect(diagnostics(updated)).toEqual([]);
    for (const view of updated.views) {
      const c = view.connections[0];
      expect(c.source).toBe(
        view.id === "second-view" ? "second-node-3" : "node-3",
      );
      expect(c.bendpoints).toEqual([]);
      expect(c.routing).toMatchObject({
        mode: "automatic",
        points: [],
        label: connection.routing.label,
      });
      expect(c.routing?.resolved).toBeUndefined();
      expect(c.routing?.signature).toBeUndefined();
      expect(c.routing?.source).toBeUndefined();
    }
    history.undo();
    expect(history.model.views).toEqual(m.views);
  },
);

it("keeps XML escapes, colors, nested notes and image assets recoverable", async () => {
  const { validateExchange } =
    await import("../packages/adapters/src/validate.js");
  const m = sampleModel();
  m.elements[0].labels.en = "Sales & Support <EU>";
  m.views[0].nodes[0].style.fillColor = "#aabbcc";
  m.views[0].nodes.push(
    {
      id: "group",
      kind: "group",
      label: "Group",
      x: 20,
      y: 600,
      width: 500,
      height: 300,
      style: {},
    },
    {
      id: "note",
      kind: "note",
      label: "Check ownership",
      parentId: "group",
      x: 20,
      y: 30,
      width: 200,
      height: 70,
      style: {},
    },
  );
  const xml = exportFile(m, "exchange").xml;
  await validateExchange(xml);
  const recovered = importFile(xml).model;
  expect(recovered.elements[0].labels.en).toBe("Sales & Support <EU>");
  expect(recovered.views[0].nodes.find((n) => n.id === "note")?.parentId).toBe(
    "group",
  );
  expect(exportFile(recovered, "exchange").xml).toBe(xml);
  recovered.source!.assets["images/test.png"] =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";
  const zip = exportZip(recovered, true);
  const native = importFile(zip).model;
  expect(native.source?.assets["images/test.png"]).toBe(
    recovered.source!.assets["images/test.png"],
  );
});
it("rejects unsafe ZIP paths and expanded archive sizes", async () => {
  const { zipSync, strToU8 } = await import("fflate");
  expect(() =>
    importFile(zipSync({ "../model.archimate": strToU8("<model/>") })),
  ).toThrow("unsafe paths");
  expect(() =>
    importFile(
      zipSync({ "model.archimate": new Uint8Array(21 * 1024 * 1024) }),
    ),
  ).toThrow("extraction limits");
});
it("preserves imported native folder IDs after an edit", () => {
  const source = exportFile(sampleModel(), "archi").xml;
  const m = importFile(source).model;
  const edited = applyCommands(m, [{ type: "renameModel", name: "Renamed" }]);
  const recovered = importFile(exportFile(edited, "archi", true).xml).model;
  expect(recovered.folders.map((f: any) => f["@id"])).toEqual(
    m.folders.map((f: any) => f["@id"]),
  );
  expect(recovered.elements.map((e) => e.id)).toEqual(
    m.elements.map((e) => e.id),
  );
});
it("preserves invalid imported relationships and reports their missing endpoints before replacement", () => {
  const m = sampleModel();
  m.relationships[0].target = "missing-imported-element";
  const imported = importFile(exportFile(m, "exchange").xml);
  expect(imported.model.relationships[0].target).toBe(
    "missing-imported-element",
  );
  expect(
    imported.issues.some((issue) => issue.includes("endpoint does not exist")),
  ).toBe(true);
});

it("validates empty and isolated views before and after rebuilding Exchange XML", async () => {
  const { validateExchange } =
    await import("../packages/adapters/src/validate.js");
  for (const model of [emptyModel(), sampleModel()]) {
    const view = model.views[0];
    view.nodes = view.nodes.slice(0, 1);
    view.connections = [];
    const xml = exportFile(model, "exchange", true, [view.id]).xml;
    await validateExchange(xml);
    const copy = importFile(xml).model;
    expect(copy.elements).toHaveLength(view.nodes.length);
    expect(copy.views[0].id).toBe(view.id);
    copy.name = "Rebuilt";
    await validateExchange(exportFile(copy, "exchange", true).xml);
  }
});
