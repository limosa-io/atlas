import { viewSvg } from "../packages/diagram/src/svg.js";
import { multiplicityLabels } from "../packages/diagram/src/labels.js";
import {readProject} from "../packages/adapters/src/project.js";
import {currentData,readContent} from "../packages/adapters/src/structured.js";
import { analyze } from "../packages/core/src/analysis.js";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { applyCommands } from "../packages/core/src/commands.js";
import { emptyModel, uid } from "../packages/core/src/model.js";
import { languages } from "../packages/core/src/languages.js";
import {
  convertNative,
  inspectNative,
} from "../packages/adapters/src/bizzdesign.js";
import { writeNative } from "../packages/adapters/src/native-writer.js";
import { documentProjection } from "../packages/adapters/src/native-documents.js";
import { newDecision } from "../packages/adapters/src/dmn.js";
import { newProcess } from "../packages/adapters/src/bpmn.js";
import { finishImport, importFile } from "../packages/adapters/src/index.js";
import { writeUml } from "../packages/adapters/src/uml.js";
import { processOperation } from "../packages/processing/src/index.js";
const original = readFileSync("fixtures/bizzdesign/orders.xma", "utf8");
function imported(xml = original) {
  const m = convertNative(inspectNative(Buffer.from(xml)), "2", []);
  return finishImport(m, {
    format: "bizzdesign",
    modelId: "2",
    xml,
    assets: {},
    issues: [],
  }).model;
}
it("preserves exact bytes and updates the semantic, reference and diagram layers", () => {
  const m = imported(
    "\ufeff" + original.replace("<nm>Orders", "<!--extension--><nm>Orders"),
  );
  const run = () => writeNative(m, { mode: "update" });
  expect(Buffer.from(run().bytes).toString()).toBe(m.source!.xml);
  m.elements[0].labels.en = "A & B";
  m.elements[1].documentation.en = "Text";
  m.views[0].labels.en = "Test";
  m.views[0].nodes[0].x = 71;
  m.views[0].nodes[1].style.fillColor = "#123456";
  m.views[0].connections[0].routing!.points[0].x = 118;
  delete m.views[0].connections[0].routing!.resolved;
  const result = run();
  expect(Buffer.from(result.bytes).toString()).toContain("<!--extension-->");
  const again = convertNative(inspectNative(result.bytes), "2", []);
  expect(again.elements[0].labels.en).toBe("A & B");
  expect(again.elements[1].documentation.en).toBe("Text");
  expect(again.views[0].labels.en).toBe("Test");
  expect(again.views[0].nodes[0].x).toBe(71);
  expect(again.views[0].nodes[1].style.fillColor).toBe("#123456");
  expect(again.views[0].connections[0].bendpoints[0].x).toBe(118);
});
it("blocks dangling references from preserved extensions, supports clean deletion", () => {
  for (const extra of ["", '<Other ref="3"/>']) {
    const m = applyCommands(
      imported(original.replace("<nm>Orders", extra + "<nm>Orders")),
      [{ type: "deleteElement", id: "biz-3", confirmed: true }],
    );
    const run = () => writeNative(m, { mode: "update" });
    if (extra) expect(run).toThrow(/referenced/);
    else
      expect(
        convertNative(inspectNative(run().bytes), "2", []).elements,
      ).toHaveLength(1);
  }
});
it("creates XML packages and requires actual supplied definitions for embedded exports", () => {
  const model = imported();
  const result = writeNative(model, { mode: "create" });
  const inv = inspectNative(result.bytes);
  expect(convertNative(inv, inv.models[0].id, []).relationships[0].type).toBe(
    "Assignment",
  );
  expect(() => writeNative(model, { mode: "create", embedded: true })).toThrow(
    /metamodel/i,
  );
  expect(() =>
    writeNative(model, {
      mode: "create",
      template: original.replace('id="4"', 'id="3"'),
    }),
  ).toThrow(/Duplicate/);
});
it("round trips all UML palettes through XMI with shared occurrence IDs and geometry", () => {
  const m = emptyModel("Design");
  m.views = [];
  for (const family of languages.uml.families) {
    const v = emptyModel().views[0];
    v.family = family;
    v.notation = "uml";
    for (const type of languages.uml.palette(family)) {
      let e = m.elements.find((e) => e.type === type);
      if (!e) {
        e = {
          id: uid(),
          type,
          labels: { en: type },
          properties: {},
          documentation: {},
        };
        m.elements.push(e);
      }
      v.nodes.push({
        id: uid(),
        kind: "element",
        elementId: e.id,
        style: {},
        x: v.nodes.length * 220,
        y: 32,
        ...languages.uml.dimensions(type),
      });
    }
    m.views.push(v);
  }
  m.elements[0].properties.Attributes = "price : Integer";
  const again = importFile(writeUml(m)).model;
  expect(again.views.map((v) => v.nodes)).toEqual(m.views.map((v) => v.nodes));
  expect(again.elements[0].properties.Attributes).toBe("price : Integer");
  expect(again.elements.length).toBe(m.elements.length);
});
it("retains mixed documents and decision links through ZIP, deletion and recovery", async () => {
  const b = newProcess("Check"),
    d = newDecision("Eligible");
  d.content = readContent(btoa(atob(d.data).replaceAll("Eligible", "Discount")), "dmn");
  b.decisionLinks = [{ task: "rule", document: d.id, decision: "discount" }];
  const m = applyCommands(
    emptyModel(),
    [d, b].map((reference) => ({ type: "putReference", reference })),
  );
  const zip = await processOperation({
    type: "migration",
    model: m,
    acknowledgeLoss: false,
  });
  const again = importFile(zip).model;
  expect(again).toEqual(readProject(m));
  expect(atob(currentData(again.references![0]))).toContain("Discount");
  expect(
    applyCommands(again, [{ type: "removeReference", id: d.id }]).references![0]
      .decisionLinks,
  ).toEqual([]);
  const r = await processOperation({
    type: "review",
    name: "file.xml",
    input: Buffer.from(d.data, "base64"),
  });
  expect(r.kind === "reference" && r.reference.format).toBe("dmn");
});
it("creates and edits experimental native process and requirements graphs", async () => {
  const model = emptyModel("Mixed");
  model.references = [newProcess("Process"), newDecision("Eligibility")];
  const { bytes, warnings } = writeNative(model, { mode: "create" });
  const inventory = inspectNative(bytes);
  expect(inventory.models.map((m) => m.notation)).toEqual([
    "ArchiMate3.0",
    "BPMN",
    "DMN",
  ]);
  expect(warnings.join(" ")).toContain("FEEL");
  const result = await processOperation({
    type: "review",
    input: bytes,
    name: "from.autosave",
    modelId: inventory.models[1].id,
    additionalModels: [inventory.models[2].id],
  });
  if (result.kind !== "model") throw Error();
  const m = result.result.model;
  expect(m.references?.map((r) => r.format)).toEqual(["bpmn", "dmn"]);
  expect(writeNative(m, { mode: "update" }).bytes).toEqual(bytes);
  const d = m.references![1];
  d.content = readContent(btoa(atob(d.data).replaceAll("Eligibility", "Accepted")), "dmn");
  const updated = inspectNative(writeNative(m, { mode: "update" }).bytes);
  expect(updated.models.length).toBe(3);
  expect(
    updated.objects.find((e) => e.type.endsWith(":DMN_Decision"))?.name,
  ).toBe("Accepted");
});
it("interprets literal inventory rows without executing SQL or document contents", async () => {
  const sql =
    "DROP TABLE objects;\nINSERT INTO objects (id,type,name) VALUES ('a','BusinessActor','O''Brien');\nINSERT INTO objects (id,type,name) VALUES ('b','BusinessRole',eval(1));";
  const result = await processOperation({
    type: "review",
    input: Buffer.from(sql),
    name: "objects.sql",
  });
  if (result.kind !== "model") throw Error();
  expect(result.result.model.elements.map((e) => e.labels.en)).toEqual([
    "O'Brien",
  ]);
  const html = await processOperation({
    type: "review",
    input: Buffer.from("<html><script>doNotRun()</script></html>"),
    name: "content",
  });
  expect(html.kind === "reference" && html.reference.format).toBe("html");
});
it("checks structure, native mappings and unchanged backups with attachments", async () => {
  const review = await processOperation({
    type: "review",
    input: Buffer.from(original),
    name: "orders.bk1",
    modelId: "2",
    typeMappings: { "a:BusinessActor": "BusinessRole" },
  });
  if (review.kind !== "model") throw Error();
  const model = review.result.model;
  expect(model.elements[0].type).toBe("BusinessRole");
  model.migrationReport!.push({
    id: "companion",
    name: "Notes",
    model: model.id,
    notation: "html",
    outcome: "Attached",
  });
  expect(
    Buffer.from(writeNative(model, { mode: "update" }).bytes).toString(),
  ).toBe(original);
  const archive = await processOperation({
    type: "migration",
    model,
    acknowledgeLoss: true,
  });
  const restored = importFile(archive).model;
  expect(restored.source?.typeMappings).toEqual(model.source?.typeMappings);
  expect(
    Buffer.from(writeNative(restored, { mode: "update" }).bytes).toString(),
  ).toBe(original);
  model.elements[0].labels.en = "Updated";
  const next = inspectNative(writeNative(model, { mode: "update" }).bytes);
  expect(convertNative(next, "2", []).elements[0].type).toBe("BusinessActor");
  model.relationships[0].target = "missing";
  expect(() => writeNative(model, { mode: "create" })).toThrow(/endpoint/);
});
it("checks decision document dependencies at the end of the command batch", () => {
  const b = newProcess("Review"),
    d = newDecision("Terms");
  b.decisionLinks = [{ task: "review", document: d.id, decision: "terms" }];
  expect(() =>
    applyCommands(emptyModel(), [{ type: "putReference", reference: b }]),
  ).toThrow(/invalid references/);
  expect(
    applyCommands(
      emptyModel(),
      [b, d].map((reference) => ({ type: "putReference", reference })),
    ).references,
  ).toHaveLength(2);
});
it("orders sequence messages on the shared command path and aligns lifelines", () => {
  const m = imported();
  const v = m.views[0];
  v.notation = "uml";
  v.family = "Sequence";
  for (const e of m.elements) e.type = "UML.Lifeline";
  m.relationships[0].type = "Message";
  m.relationships.push({
    ...m.relationships[0],
    id: "reply",
    type: "ReturnMessage",
    source: "biz-4",
    target: "biz-3",
  });
  v.connections.unshift({
    id: "return",
    relationshipId: "reply",
    source: "biz-14",
    target: "biz-13",
    style: {},
    bendpoints: [],
  });
  const updated = applyCommands(m, [{ type: "putView", view: v }]).views[0];
  expect(updated.nodes[1].y).toBe(updated.nodes[0].y);
  expect(updated.connections[0].messageY).toBeLessThan(
    updated.connections[1].messageY!,
  );
});
it("keeps decision links and IDs through cloud repository revisions", async () => {
  const { openDatabase, repository } = await import("../apps/api/src/db.js");
  const db = openDatabase(":memory:");
  try {
    db.prepare("INSERT INTO accounts VALUES(?,?)").run(
      "test",
      "test@example.org",
    );
    const repo = repository(db);
    const d = newDecision("Eligibility"),
      b = newProcess("Review");
    const decision = atob(d.data).match(/<decision id="([^"]+)"/)![1];
    const m = imported();
    b.elementIds = [m.elements[1].id];
    b.decisionLinks = [{ task: "rule", document: d.id, decision }];
    const p = repo.create(
      "test",
      applyCommands(
        m,
        [d, b].map((reference) => ({ type: "putReference", reference })),
      ),
    );
    repo.save(
      "test",
      p.id,
      p.revision,
      applyCommands(p.model, [{ type: "renameModel", name: "Version two" }]),
    );
    const next = repo.get("test", p.id);
    expect(next.model.references).toEqual([d, b]);
    const dependencies = analyze(
      next.model,
      m.elements[1].id,
    ).documentDependencies;
    expect(dependencies).toHaveLength(1);
    expect(dependencies[0].decisions[0]).toMatchObject({
      name: d.name,
      decision,
    });
    expect(dependencies[0]).not.toHaveProperty("data");
    expect(next.model.source?.baseline).toBe(m.source!.baseline);
    expect(next.model.elements[1].id).toBe(m.elements[1].id);
  } finally {
    db.close();
  }
});
it("imports visible custom concepts without assigning ArchiMate semantics", async () => {
  const input = Buffer.from(
    original.replace("/metamodels/ArchiMate3.0", "/metamodels/Other"),
  );
  const review = await processOperation({
    type: "review",
    input,
    modelId: "2",
    name: "custom.xml",
  });
  if (review.kind !== "model") throw Error();
  const m = review.result.model;
  expect(m.views[0].notation).toBe("generic");
  expect(m.elements.map((e) => e.type)).toEqual([
    "Generic.Object",
    "Generic.Object",
  ]);
  expect(m.relationships[0].type).toBe("Association");
  expect(
    m.migrationReport?.every((o) => o.outcome.includes("preserved source")),
  ).toBe(true);
  expect(Buffer.from(writeNative(m, { mode: "update" }).bytes)).toEqual(input);
  m.elements[0].labels.en = "Generic edit";
  expect(() => writeNative(m, { mode: "update" })).toThrow(/generic edits/i);
});
it("restores unambiguous containment without changing the absolute position", async () => {
  const { improvements } =
    await import("../packages/adapters/src/migration-review.js");
  const m = imported();
  m.elements.forEach((e) => (e.type = "UML.Class"));
  m.relationships[0].type = "Composition";
  const v = m.views[0];
  v.notation = "uml";
  v.family = "Class";
  Object.assign(v.nodes[0], { x: 20, y: 20, width: 450, height: 300 });
  Object.assign(v.nodes[1], { x: 110, y: 80, width: 200, height: 100 });
  const commands = improvements(m, {
    containment: true,
    theme: false,
    snap: false,
    route: false,
    overlap: false,
    overview: false,
  });
  expect(v.nodes[1].parentId).toBeUndefined();
  expect(applyCommands(m, commands).views[0].nodes[1]).toMatchObject({
    parentId: "biz-13",
    x: 90,
    y: 60,
    nestingRelationshipId: "biz-5",
  });
});
it("checks XMI namespace aliases and source and target multiplicities", () => {
  const m = imported();
  m.elements.forEach((e) => (e.type = "UML.Class"));
  m.views[0].notation = "uml";
  const rel = m.relationships[0];
  rel.type = "Aggregation";
  rel.properties = {
    "Source multiplicity": "0..1",
    "Target multiplicity": "1..*",
  };
  const xml = writeUml(m).replaceAll('"', "'");
  const read = importFile(xml).model;
  expect(read.relationships[0].properties).toEqual(rel.properties);
  expect(read.views[0].connections[0].relationshipId).toBe(rel.id);
  expect(read.relationships[0].type).toBe("Aggregation");
  const svg = viewSvg(read, read.views[0]);
  expect(svg).toContain(">0..1</text>");
  expect(svg).toContain(">1..*</text>");
});

it("retains linked diagrams across model selections, forward references and cycles", async () => {
  const project = emptyModel("Linked designs");
  const overview = project.views[0],
    detail = emptyModel().views[0],
    other = emptyModel().views[0];
  overview.labels.en = "Overview";
  other.labels.en = "Other";
  detail.labels.en = "Class diagram";
  detail.notation = "uml";
  detail.family = "Class";
  const link = (viewRef: string) => ({
    kind: "viewReference" as const,
    id: uid(),
    viewRef,
    x: 20,
    y: 40,
    width: 100,
    height: 50,
    style: {},
  });
  overview.nodes.push(link(detail.id));
  detail.nodes.push(link(overview.id));
  project.views.push(other, detail);
  const bytes = writeNative(project, { mode: "create" }).bytes;
  const source = inspectNative(bytes);
  expect(source.references.map((o) => o.type)).toEqual([
    "UML:UML_ClassDiagramRef",
    "ArchiMate:AllViewRef",
  ]);
  const selected = source.diagrams.find((d) => d.name === "Overview")!.id;
  async function review(input: Uint8Array) {
    const result = await processOperation({
      type: "review",
      input,
      modelId: source.models[0].id,
      additionalModels: [source.models[1].id],
      name: "mixed.xma",
      diagramIds: [selected],
    });
    if (result.kind !== "model") throw Error();
    return result.result.model;
  }
  const m = await review(bytes);
  expect(m.views.map((v) => v.labels.en)).toEqual([
    "Overview",
    "Class diagram",
  ]);
  expect(m.views[0].nodes[0].viewRef).toBe(m.views[1].id);
  expect(m.views[1].nodes[0].viewRef).toBe(m.views[0].id);
  expect(m.migrationReport?.find((r) => r.name === "Other")?.outcome).toBe(
    "Excluded diagram",
  );
  expect(writeNative(m, { mode: "update" }).bytes).toEqual(bytes);
  m.views[1].labels.en = "Details";
  m.views[0].nodes.push({ ...link(m.views[1].id), x: 180 });
  const edited = writeNative(m, { mode: "update" }).bytes;
  expect(inspectNative(edited).diagrams).toHaveLength(3);
  const restored = await review(edited);
  expect(restored.views[0].nodes.map((n) => n.viewRef)).toEqual([
    m.views[1].id,
    m.views[1].id,
  ]);
  expect(restored.views[1].labels.en).toBe("Details");
  restored.views[0].nodes[0].viewRef = "unavailable";
  expect(() => writeNative(restored, { mode: "create" })).toThrow(
    /missing or unsupported diagram/,
  );
});

it("limits requirement types by DMN source and target", () => {
  const relation = languages.dmn.rules!.relationships;
  const [decision, input, model, source] = languages.dmn
    .palette()
    .map((t) => "dmn:" + t);
  for (const a of [decision, input, model, source])
    expect(relation(a, input)).toEqual([]);
  for (const a of [decision, input]) {
    expect(relation(a, decision)).toEqual(["Information requirement"]);
    expect(relation(a, model)).toEqual([]);
    expect(relation(a, source)).toEqual(["Authority requirement"]);
  }
  for (const b of [decision, model]) {
    expect(relation(model, b)).toEqual(["Knowledge requirement"]);
    expect(relation(source, b)).toEqual(["Authority requirement"]);
  }
  expect(relation(source, source)).toEqual(["Authority requirement"]);
  expect(relation(model, source)).toEqual([]);
});

it("preserves requirements with descriptions in native graph conversion", () => {
  const d = newDecision("Eligibility");
  d.content = readContent(btoa(
    atob(d.data)
      .replace("<decision ", '<inputData id="income" name="Income"/><decision ')
      .replace(
        "<decisionTable ",
        '<informationRequirement id="usesIncome"><description>Annual</description><requiredInput href="#income"/></informationRequirement><decisionTable ',
      ),
  ), "dmn");
  expect(documentProjection(d, () => {}).relationships).toMatchObject([
    { id: "usesIncome", source: "income", type: "DMN_InformationRequirement" },
  ]);
});

it("positions UML end labels using each local segment of a bent route", () => {
  const [source, target] = multiplicityLabels(
    [{ x: 100, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 100 }],
    { source: "3", target: "4" },
  );
  expect(source.x).toBeLessThan(100);
  expect(source.y).toBeLessThan(0);
  expect(target.x).toBeGreaterThan(0);
  expect(target.y).toBeLessThan(100);
  expect(target.y).toBeGreaterThan(50);
});
