import {currentData,readContent} from "../packages/adapters/src/structured.js";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { strToU8, zipSync, unzipSync } from "fflate";
import { processOperation } from "../packages/processing/src/index.js";
import { applyCommands } from "../packages/core/src/commands.js";
import { sampleModel } from "../packages/core/src/sample.js";
import { importFile, exportFile } from "../packages/adapters/src/index.js";
import { readReference } from "../packages/adapters/src/detect.js";
const fixture = (file: string) => readFileSync("fixtures/bizzdesign/" + file);
it("keeps native semantics separate from geometry", async () => {
  const review = await processOperation({
    type: "review",
    input: fixture("orders.xma"),
    name: "example.xml",
  });
  if (review.kind !== "native") throw Error();
  const i = review.inventory;
  expect(i.diagrams[0].name).toBe("Overview");
  expect(i.models.map((m) => m.name)).toEqual(["Shop"]);
  expect(i.relationships[0]).toMatchObject({
    id: "5",
    attributes: { from: "3", to: "4" },
  });
  expect(i.references[0]).toMatchObject({ id: "7", attributes: { to: "3" } });
  expect(i.occurrences[1]).toMatchObject({
    id: "13",
    name: "Clerk",
    parentId: "11",
    diagramId: "10",
    rect: { x: "10", w: "180" },
    colors: [{ mm_b: "181" }],
  });
  expect(i.occurrences[3].points?.[0].mm_x).toBe("440");
});
it("rejects foreign namespaces, unsupported native packages and BPMN without layout", async () => {
  expect(() =>
    importFile('<model xmlns="urn:unknown" identifier="x"/>'),
  ).toThrow("supported");
  await expect(
    processOperation({
      type: "review",
      name: "model.xmam",
      input: strToU8('<MM_Document version="4"/>'),
    }),
  ).rejects.toThrow("Enterprise Studio");
  expect(() =>
    readReference(
      strToU8(
        '<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"/>',
      ),
      "a.xml",
    ),
  ).toThrow("DI");
  expect(() =>
    readReference(
      strToU8(
        '<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/"/>',
      ),
      "a.xml",
    ),
  ).toThrow("DMN");
});
it("preserves source bytes, links, migration reports and IDs through migration", async () => {
  const m = sampleModel(),
    reference = readReference(fixture("review.bpmn"), "review.bpmn");
  reference.elementIds = [m.elements[0].id];
  reference.viewIds = [m.views[0].id];
  const linked = applyCommands(m, [{ type: "putReference", reference }]);
  linked.migrationReport = [{
    id: m.views[0].id,
    model: m.id,
    name: "Overview",
    notation: "archimate",
    outcome: "Imported",
  }];
  expect(() => exportFile(linked, "exchange")).toThrow("omits");
  const zip = await processOperation({
    type: "migration",
    model: linked,
    acknowledgeLoss: true,
  });
  const imported = importFile(zip);
  expect(imported.format).toBe("migration");
  const result = imported.model;
  expect(result.references).toEqual([reference]);
  expect(result.migrationReport).toEqual(linked.migrationReport);
  expect(result).toEqual(linked);
  expect(JSON.parse(new TextDecoder().decode(unzipSync(zip)["manifest.json"])).version).toBe(3);
  expect(
    applyCommands(result, [
      { type: "deleteElement", id: m.elements[0].id, confirmed: true },
    ]).references?.[0].elementIds,
  ).toEqual([]);
  const files = unzipSync(zip);
  files["manifest.json"] = strToU8('{"version":2}');
  expect(() => importFile(zipSync(files))).toThrow("version");
});
it("keeps reference data through SQLite project saves", async () => {
  const { openDatabase, repository } = await import("../apps/api/src/db.js");
  const db = openDatabase(":memory:");
  try {
    const r = repository(db);
    db.prepare("INSERT INTO accounts VALUES(?,?)").run(
      "test",
      "test@example.org",
    );
    const p = r.create("test", sampleModel());
    const reference = readReference(fixture("review.bpmn"), "process.xml");
    const model = applyCommands(p.model, [{ type: "putReference", reference }]);
    r.save("test", p.id, 1, model);
    expect(r.get("test", p.id).model.references).toEqual([reference]);
  } finally {
    db.close();
  }
});
it("flags unsupported native models without inventing objects", async () => {
  const input = strToU8(
    fixture("orders.xma")
      .toString()
      .replace("/metamodels/ArchiMate3.0", "/metamodels/Other"),
  );
  const review = await processOperation({
    type: "review",
    input,
    name: "orders.xma",
  });
  if (review.kind !== "native") throw Error();
  expect(review.inventory.unsupported).toEqual(["Other"]);
  expect(review.inventory.objects).toEqual([]);
});

it("packages the current BPMN revision and keeps original input bytes in Atlas", async () => {
  const { newProcess } = await import("../packages/adapters/src/bpmn.js");
  const m = sampleModel();
  const r = newProcess("Orders & returns");
  expect(atob(r.data)).toContain("Orders &amp; returns");
  r.content = readContent(btoa(atob(r.data).replace("Orders", "Requests")), "bpmn");
  m.references = [r];
  const zip = await processOperation({
    type: "migration",
    model: m,
    acknowledgeLoss: true,
  });
  const again = importFile(zip).model.references![0];
  expect(again.data).toBe(r.data);
  expect(atob(currentData(again))).toContain("Requests");
  expect(again.content).toEqual(r.content);
  expect(atob(r.data)).toContain("Orders");
});
