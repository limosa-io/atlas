import { it, expect } from "vitest";
import { sampleModel } from "../packages/core/src/sample";
import { applyCommands } from "../packages/core/src/commands";
import { catalog, compareModel, roadmap } from "../packages/core/src/catalog";
import { exportFile, importFile } from "../packages/adapters/src/index";
import {
  readInventory,
  inventoryFile,
} from "../packages/adapters/src/inventory";
import { processOperation } from "../packages/processing/src/index";
import { figureSvg } from "../packages/diagram/src/notation";
import { sparx } from "../fixtures/vendor-imports";
import { readFileSync } from "node:fs";
import { validateExchange } from "../packages/adapters/src/validate";
it("validates field defaults, dates, folders and detail targets", () => {
  const m = sampleModel(),
    settings = catalog(m);
  settings.fields.push({
    name: "Start",
    kind: "Date",
    scope: "BusinessActor",
    required: true,
    initial: "2026-03-01",
    options: [],
    group: "Schedule",
  });
  const next = applyCommands(m, [
    { type: "setCatalog", catalog: settings },
    { type: "putElement", element: { ...m.elements[0], id: "new" } },
  ]);
  expect(roadmap(next, "Start", "End", "Lifecycle").rows[0].id).toBe("new");
  expect(() =>
    applyCommands(next, [
      {
        type: "putElement",
        element: {
          ...next.elements.at(-1),
          properties: { Start: "2026-02-31" },
        },
      },
    ]),
  ).toThrow("Start");
  expect(() =>
    applyCommands(next, [
      {
        type: "setCatalog",
        catalog: {
          ...settings,
          folders: [{ id: "f", parent: "f", name: "Cycle", items: [] }],
        },
      },
    ]),
  ).toThrow("hierarchy");
});
it("exports edited folder trees with references through Exchange and Archi", async () => {
  const m = sampleModel();
  m.catalog = {
    ...catalog(m),
    folders: [
      { name: "Business", id: "a", items: [] },
      { id: "b", name: "Actors", parent: "a", items: [m.elements[0].id] },
    ],
  };
  for (const fmt of ["exchange", "archi"] as const) {
    const { xml } = exportFile(m, fmt, true);
    if (fmt === "exchange") await validateExchange(xml);
    const folders = importFile(xml).model.catalog?.folders;
    expect(folders?.find((f) => f.name === "Actors")?.items).toContain(
      m.elements[0].id,
    );
  }
});
it("keeps root organization references until they move into a folder", async () => {
  const m = sampleModel();
  const id = m.elements[0].id;
  const xml = exportFile(m, "exchange", true).xml.replace(
    "<views>",
    `<organizations><item identifierRef="${id}"/><item><label>Group</label></item></organizations><views>`,
  );
  const model = importFile(xml).model;
  model.name = "Edited";
  const first = exportFile(model, "exchange", true).xml;
  expect(first).toContain(`identifierRef="${id}"`);
  model.catalog!.folders[0].items.push(id);
  const moved = exportFile(model, "exchange", true).xml;
  expect(moved.split(`identifierRef="${id}"`)).toHaveLength(2);
  await validateExchange(moved);
});
it("keeps spreadsheet data inert, matches stable IDs and never proposes deletions", () => {
  for (const excel of [true, false]) {
    const input = inventoryFile(
      [
        ["id", "name", "type", "property.Owner"],
        ["element-0", "Modified", "BusinessActor", "A&B"],
      ],
      excel,
    );
    const m = readInventory(input);
    expect(m.elements[0].properties.Owner).toEqual("A&B");
    const diff = compareModel(sampleModel(), m);
    expect(diff.changes).toHaveLength(1);
    expect(diff.changes[0].command?.type).toBe("putElement");
    expect(diff.missing.length).toBeGreaterThan(0);
  }
  const rows = [
    ["id", "name", "type", "source", "target", "property.Note"],
    ["link", "", "Association", "a", "b", "=SUM(2)"],
  ];
  expect(
    readInventory(inventoryFile(rows, true)).relationships[0].properties.Note,
  ).toBe("=SUM(2)");
  expect(new TextDecoder().decode(inventoryFile(rows, false))).toContain(
    "'=SUM",
  );
});
it("maps Sparx connectors only on review and reconciles reversed visual endpoints", async () => {
  const xml = new TextDecoder()
    .decode(sparx)
    .replace("ArchiMate_Assignment", "");
  const request = {
    type: "review" as const,
    name: "package.xml",
    input: new TextEncoder().encode(xml),
  };
  const r = await processOperation(request);
  if (r.kind !== "model") throw Error();
  expect(r.result.summary.relationships).toBe(0);
  const connectors = r.result.connectors!;
  connectors[0].type = "Association";
  connectors[0].reversed = true;
  const revised = await processOperation({ ...request, connectors });
  if (revised.kind !== "model") throw Error();
  expect(revised.result.model.relationships[0].source).toBe("ea-obj1");
  expect(revised.result.model.views[0].connections[0]).toMatchObject({
    source: "ea-node-1",
    target: "ea-node-2",
    relationshipId: "ea-rel",
  });
});
it("maps vendor prefixes, Realisation and native diagram references", async () => {
  const input = readFileSync("fixtures/bizzdesign/orders.xma", "utf8")
    .replaceAll("BusinessActor", "StrategyCapability")
    .replaceAll("Assignment", "Realisation")
    .replace(
      "<a:BusinessProcessRef",
      '<a:AllViewRef id="98" to="6"/><a:BusinessProcessRef',
    )
    .replace('mm_semanticObject="8"', 'mm_semanticObject="98"');
  const r = await processOperation({
    type: "review",
    input: new TextEncoder().encode(input),
    name: "sample.xma",
    modelId: "2",
  });
  if (r.kind !== "model") throw Error();
  expect(r.result.model.elements[0].type).toBe("Capability");
  expect(r.result.model.relationships[0].type).toBe("Realization");
  expect(r.result.model.views[0].nodes[1].viewRef).toBe("biz-10");
  expect(r.result.model.views[0].connections[0].kind).toBe("annotation");
  expect(r.result.issues.join(" ")).toContain("biz-15 kept as an annotation");
});
it("renders rotated shapes with escaped text and a bounded opacity", () => {
  const svg = figureSvg(
    {
      kind: "shape",
      label: "<sample>",
      shape: "arrow",
      style: { rotation: 90, opacity: 0.5 },
    },
    160,
    100,
  );
  expect(svg).toContain("rotate(90 80 50)");
  expect(svg).toContain('opacity="0.5"');
  expect(svg).toContain("&lt;sample&gt;");
});
