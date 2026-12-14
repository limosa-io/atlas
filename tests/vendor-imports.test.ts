import { it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { strToU8, zipSync } from "fflate";
import { blue, workbook, sparx, qea } from "../fixtures/vendor-imports";
import {
  importFile,
  exportFile,
  exportZip,
} from "../packages/adapters/src/index";
import { processOperation } from "../packages/processing/src/index";
import { modelSchema, type Model } from "../packages/core/src/model";
import { validateExchange } from "../packages/adapters/src/validate";
async function reopen(model: Model) {
  model.name = "Edited";
  const saved = modelSchema.parse(JSON.parse(JSON.stringify(model)));
  const { xml } = exportFile(saved, "exchange", true);
  await validateExchange(xml);
  const next = importFile(xml).model;
  expect(next.name).toBe("Edited");
  expect(next.elements.map((x) => x.id)).toEqual(
    model.elements.map((x) => x.id),
  );
  expect(next.relationships.map((x) => [x.id, x.source, x.target])).toEqual(
    model.relationships.map((x) => [x.id, x.source, x.target]),
  );
  expect(next.views.map((v) => v.nodes.length)).toEqual(
    model.views.map((v) => v.nodes.length),
  );
}
it("recognizes BlueDolphin by a locally bound namespace without inventing concepts", async () => {
  const r = importFile(blue);
  expect(r.format).toBe("bluedolphin");
  expect(r.model.elements).toHaveLength(0);
  expect(r.model.views[0].nodes[0]).toMatchObject({
    kind: "shape",
    shape: "ellipse",
    label: "Start",
    x: 30,
    y: 40,
  });
  await reopen(r.model);
});
it("scopes native references and diagrams to the selected ArchiMate model", async () => {
  const input = strToU8(
    readFileSync("fixtures/bizzdesign/orders.xma", "utf8").replace(
      "</p:MM_Models>",
      '<a:ArchiMateMM_Model id="100"><a:BusinessRole id="101"/></a:ArchiMateMM_Model></p:MM_Models>',
    ),
  );
  const req = { type: "review" as const, name: "shop.xml", input };
  const r = await processOperation({ ...req, modelId: "2" });
  if (r.kind !== "model") throw Error();
  expect(r.result.selections).toHaveLength(2);
  expect(r.result.summary).toEqual({ elements: 2, relationships: 1, views: 1 });
  expect(r.result.model.views[0].connections[0]).toMatchObject({
    relationshipId: "biz-5",
    source: "biz-13",
    target: "biz-14",
    bendpoints: [{ x: 147, y: 20 }],
  });
  await reopen(r.result.model);
  await expect(processOperation({ ...req, modelId: "999" })).rejects.toThrow(
    "Select",
  );
});
for (const [name, input] of [
  ["library.xml", sparx],
  ["library.qeax", qea()],
] as const)
  it(
    "resolves GUIDs, repeated occurrences and link geometry in " + name,
    async () => {
      const r = await processOperation({ type: "review", input, name });
      if (r.kind !== "model") throw Error();
      const m = r.result.model;
      expect(m.elements[1].type).toBe("BusinessProcess");
      expect(m.views[0].nodes[2]).toMatchObject({
        elementId: "ea-obj0",
        y: 80,
      });
      expect(m.views[0].connections[0]).toMatchObject({
        source: "ea-node-2",
        target: "ea-node-1",
        bendpoints: [{ x: 370, y: 160 }],
      });
      expect(m.relationships[0].properties["EA GUID"]).toBe("{rel}");
      expect(m.source?.archive).toEqual(Buffer.from(input).toString("base64"));
      await reopen(m);
    },
  );
it("requires review, ignores formulas, prefers IDs and reports ambiguous LeanIX names", async () => {
  const req = {
    type: "review" as const,
    input: workbook,
    name: "inventory.xlsx",
  };
  const a = await processOperation(req);
  if (a.kind !== "mapping") throw Error();
  await expect(
    processOperation({ ...req, mapping: a.mapping }),
  ).rejects.toThrow("Review");
  a.mapping.elements.Provider = "BusinessRole";
  const r = await processOperation({
    ...req,
    mapping: { ...a.mapping, reviewed: true },
  });
  if (r.kind !== "model") throw Error();
  expect(r.result.issues.join(" ")).toMatch(/formula.*ambiguous/);
  const m = r.result.model;
  expect(m.elements[0].properties.owner).toBe("Alex");
  expect(m.elements[1].type).toBe("BusinessRole");
  expect(m.relationships).toHaveLength(1);
  expect(
    m.relationships[0].properties["relApplicationToProvider:description"],
  ).toBe("Hosting");
  await reopen(m);
});
it("retains Archi image paths, nested offsets, styling and folder IDs after editing", async () => {
  const xml =
    '<model id="m" name="Library" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><folder id="f" type="diagrams"><element id="v" xsi:type="ArchimateDiagramModel"><child id="g" xsi:type="Group" name="Box"><bounds x="10" y="12"/><child id="n" imagePath="/images/p.png" lineColor="#778899"><bounds x="5" y="6"/></child></child></element></folder></model>';
  const model = importFile(
    zipSync({
      "model.archimate": strToU8(xml),
      "images/p.png": strToU8("test"),
    }),
  ).model;
  await reopen(model);
  const again = importFile(exportZip(model, true)).model;
  expect(again.views[0].nodes[1]).toMatchObject({
    kind: "image",
    parentId: "g",
    x: 5,
    y: 6,
    style: { lineColor: "#778899" },
    imageData: "data:image/png;base64,dGVzdA==",
  });
  expect(again.folders[0]).toMatchObject({ "@id": "f" });
});
it("rejects unsafe worksheet XML and malformed packages", async () => {
  const req = {
    type: "review" as const,
    input: zipSync({
      "xl/workbook.xml": strToU8("<workbook/>"),
      "xl/worksheets/sheet.xml": strToU8("<!DOCTYPE x><worksheet/>"),
    }),
    name: "test.xlsx",
  };
  await expect(processOperation(req)).rejects.toThrow("document types");
  expect(() => importFile("<Package><Table></Package>")).toThrow("malformed");
});
