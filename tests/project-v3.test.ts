import { it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { readProject } from "../packages/adapters/src/project.js";
import { sampleModel } from "../packages/core/src/sample.js";
import { projectIndex } from "../packages/core/src/graph.js";
import { emptyModel } from "../packages/core/src/model.js";
import { History, applyCommands } from "../packages/core/src/commands.js";
import { decisionTables } from "../packages/core/src/content.js";
import { readDiagram } from "../packages/core/src/document-diagram.js";
import { registry } from "../packages/processing/src/registry.js";
import { writers } from "../packages/processing/src/writers.js";
import { manifests, fileFilter } from "../packages/processing/src/manifests.js";
import { processOperation } from "../packages/processing/src/index.js";
import { newDecision } from "../packages/adapters/src/dmn.js";
import { newProcess } from "../packages/adapters/src/bpmn.js";
import { currentData } from "../packages/adapters/src/structured.js";
import { repository, openDatabase } from "../apps/api/src/db.js";
import type { FormatPlugin } from "../packages/format-sdk/src/index.js";
import { zipSync, strToU8 } from "fflate";

it.each([undefined, 1, 2, 4])(
  "rejects project version %s",
  (projectVersion) => {
    expect(() => readProject({ ...emptyModel(), projectVersion })).toThrow(
      /version/,
    );
  },
);
it("requires structured documents and preserves original bytes across edits", () => {
  const doc = newDecision("Credit");
  const original = doc.data;
  const input = {
    ...emptyModel(),
    references: [doc],
    views: [],
  };
  const p = readProject(input);
  expect(p).toEqual(readProject(input));
  expect(p).toEqual(readProject(JSON.parse(JSON.stringify(p))));
  expect(p.references![0]).not.toBe(doc);
  const ref = p.references![0];
  expect(ref.data).toBe(original);
  const table = decisionTables(ref.content!)[0];
  expect(table.hitPolicy).toBe("UNIQUE");
  expect(table.rules[0].inputs[0]).toEqual({ language: "FEEL", text: "-" });
  const history = new History(p);
  history.apply([
    { type: "editPart", document: ref.id, part: table.id, hitPolicy: "ANY" },
  ]);
  expect(atob(currentData(history.model.references![0]))).toContain(
    'hitPolicy="ANY"',
  );
  expect(history.undo()).toEqual(p);
  expect(history.redo().references![0].data).toBe(original);
  for (const reference of [
    { ...doc, content: undefined },
    { ...doc, format: "bpmn" },
    { ...doc, dmnEdit: original },
  ]) {
    expect(() => readProject({ ...input, references: [reference] })).toThrow();
  }
});
it("supports independent occurrences and cyclic semantic links across models", async () => {
  const p = sampleModel();
  const v = structuredClone(p.views[0]);
  v.id = "second";
  v.nodes = [{ ...v.nodes[0], id: "copy", x: 123 }];
  v.connections = [];
  p.views.push(v);
  p.models = [
    { id: "a", language: "archimate", name: "A" },
    { id: "u", language: "uml", name: "U" },
    { id: "g", language: "generic", name: "G" },
  ];
  const e = p.elements[0];
  e.modelId = "a";
  p.elements.push(
    { ...e, id: "class", modelId: "u", type: "UML.Class" },
    { ...e, id: "custom", modelId: "g", type: "Generic.Object" },
  );
  p.references = [newProcess("P"), newDecision("D")];
  p.links = [
    { id: "l", source: e.id, type: "uses", target: { object: "class" } },
    { id: "back", source: "class", type: "uses", target: { object: e.id } },
    {
      id: "external",
      source: "custom",
      type: "source",
      target: { uri: "https://example.org/a" },
    },
  ];
  p.relationships[0].endpoints = [{ role: "participant", target: "custom" }];
  p.resources = [
    { id: "asset", data: btoa("body"), name: "example", mime: "text/plain" },
  ];
  e.properties = {
    number: 3,
    enabled: false,
    labels: { en: "Yes", nl: "Ja" },
    list: [1, 2],
    reference: { $ref: "class" },
  };
  e.extensions = { "vendor:custom": { opaque: "x" } };
  const next = applyCommands(p, [
    { type: "putElement", element: { ...e, labels: { en: "Renamed" } } },
  ]);
  expect(projectIndex(next).models.size).toBe(5);
  expect(projectIndex(next).reverse.get(e.id)).toContain("copy");
  expect(next.views[0].nodes[0].x).not.toEqual(next.views[1].nodes[0].x);
  for (const format of ["json", "migration"]) {
    const { data } = await writers.write(format, next, {});
    const review = await processOperation({
      type: "review",
      input: typeof data === "string" ? strToU8(data) : data,
      name: "project",
    });
    expect(review.kind === "model" && review.result.model).toEqual(
      readProject(next),
    );
  }
  await expect(writers.write("exchange", next, {})).rejects.toThrow();
  expect(() =>
    readProject({ ...next, elements: [...next.elements, e] }),
  ).toThrow();
  expect(() =>
    readProject({
      ...next,
      links: [
        {
          id: "bad",
          type: "link",
          source: "unknown",
          target: { object: e.id },
        },
      ],
    }),
  ).toThrow(/Unresolved/);
  v.nodes[0].parentId = "copy";
  expect(() => readProject(p)).toThrow();
});
it("edits a canonical process without an XML parser, preserving its recovery source", () => {
  const ref = newProcess("Orders");
  const d = readDiagram(ref);
  const task = d.add("bpmn:Task", "Check", {
    x: 400,
    y: 40,
    width: 100,
    height: 70,
  });
  d.connect(d.shapes[0].element, task);
  const result = applyCommands(emptyModel(), [
    { type: "putReference", reference: { ...ref, content: d.doc.snapshot() } },
  ]);
  const current = result.references![0];
  expect(readDiagram(current).edges).toHaveLength(1);
  expect(atob(currentData(current))).toContain("Check");
  expect(current.data).toBe(ref.data);
});
it("rejects unsupported cloud projects without rewriting them", () => {
  const db = openDatabase(":memory:");
  try {
    db.prepare("INSERT INTO accounts VALUES(?,?)").run("a", "a@example.org");
    const repo = repository(db),
      p = repo.create("a", emptyModel());
    const legacy = { ...p.model, projectVersion: undefined };
    expect(() => repo.create("a", legacy)).toThrow(/version/);
    expect(() => repo.save("a", p.id, 1, legacy)).toThrow(/version/);
    expect(repo.get("a", p.id).revision).toBe(1);
    const json = JSON.stringify(legacy);
    db.prepare("UPDATE projects SET model=? WHERE id=?").run(json, p.id);
    expect(() => repo.get("a", p.id)).toThrow(/version/);
    expect(repo.list("a")).toEqual([]);
    expect(
      db.prepare("SELECT model FROM projects WHERE id=?").get(p.id),
    ).toEqual({ model: json });
  } finally {
    db.close();
  }
});
it("presents ambiguous archive matches before attempting either conversion", async () => {
  const input = zipSync({
    "visio/document.xml": strToU8("<a/>"),
    "xl/workbook.xml": strToU8("<b/>"),
  });
  const result = await processOperation({
    type: "review",
    input,
    name: "mixed.zip",
  });
  expect(result.kind === "choice" && result.choices.sort()).toEqual([
    "leanix",
    "visio",
  ]);
});
it("registers and removes a bounded example reader without affecting editing", async () => {
  const example: FormatPlugin<string, ReturnType<typeof emptyModel>> = {
    manifest: {
      id: "example",
      directions: ["import", "export"],
      name: "Title",
      extensions: [".title"],
      languages: ["generic"],
      runtime: "shared",
      scopes: ["project"],
      options: [],
      mime: "text/plain",
    },
    detect: ({ head }) =>
      head.length <= 4096 && head.startsWith("title ") ? 1 : 0,
    inspect: async (input) => emptyModel(input.slice(6)),
    analyzeExport: (m) => [{ message: "Only title retained", objectId: m.id }],
    export: async (m) => m.name,
  };
  const installed = registry([example]);
  expect(installed.detect("m", strToU8("title " + "x".repeat(9000)))).toEqual([
    "example",
  ]);
  const m = await installed.inspect("example", "title Hello");
  await expect(installed.write("example", m, {})).rejects.toThrow(/Only title/);
  expect(
    (await installed.write("example", m, { acknowledgeLoss: true })).data,
  ).toBe("Hello");
  expect(registry([]).detect("m", strToU8("title Hello"))).toEqual([]);
  expect(applyCommands(m, [{ type: "renameModel", name: "After" }]).name).toBe(
    "After",
  );
});
it("keeps core and SDK independent and exposes every registered import extension", () => {
  for (const pkg of ["core", "format-sdk"])
    for (const f of readdirSync("packages/" + pkg + "/src").filter((f) =>
      f.endsWith(".ts"),
    )) {
      expect(readFileSync("packages/" + pkg + "/src/" + f, "utf8")).not.toMatch(
        /(?:from |import\()["'][^"']*(?:adapters|processing|apps)\//,
      );
    }
  for (const m of manifests) {
    if (m.directions.includes("import"))
      for (const ext of m.extensions)
        expect(fileFilter.split(",")).toContain(ext);
    if (m.runtime === "shared" && m.directions.includes("export"))
      expect(writers.manifests).toContain(m);
  }
});
it.each([1, 2, 4])(
  "rejects ZIP version %s before reading the payload",
  async (version) => {
    const manifest = {
      version,
      format: "limosa-atlas-migration",
      ...(version === 1
        ? { model: "model.xml", references: [] }
        : { project: "project.json" }),
    };
    const input = zipSync({
      "manifest.json": strToU8(JSON.stringify(manifest)),
      ...(version === 1
        ? { "model.xml": readFileSync("fixtures/sample.xml") }
        : { "project.json": strToU8(JSON.stringify(emptyModel())) }),
    });
    await expect(
      processOperation({ type: "review", input, name: "unsupported.zip" }),
    ).rejects.toThrow(/version/);
  },
);
it("follows cyclic view references and relationship endpoints during selection", async () => {
  const { selectViews } = await import("../packages/core/src/selection.js");
  const p = sampleModel(),
    first = p.views[0],
    second = emptyModel().views[0];
  p.views.push(second, emptyModel().views[0]);
  const [rel, other] = p.relationships;
  other.source = rel.id;
  first.nodes = [];
  first.connections = [{ ...first.connections[0], relationshipId: other.id }];
  for (const [a, b] of [
    [first, second],
    [second, first],
  ])
    a.nodes.push({
      id: "to-" + b.id,
      viewRef: b.id,
      kind: "viewReference",
      style: {},
      x: 0,
      y: 0,
      width: 10,
      height: 10,
    });
  selectViews(p, [first.id]);
  expect(p.views).toEqual([first, second]);
  expect(p.relationships).toContain(rel);
  expect(p.elements.map((e) => e.id)).toContain(rel.source);
});
it("preserves the source name and bytes inside a renamed project archive", async () => {
  const p = sampleModel();
  p.source = {
    format: "sparx",
    xml: "fixture",
    name: "source.xml",
    assets: {},
    issues: [],
  };
  const input = await processOperation({
    type: "migration",
    model: p,
    acknowledgeLoss: false,
  });
  const review = await processOperation({
    type: "review",
    input,
    name: "renamed.zip",
  });
  expect(review.kind === "model" && review.result.model.source).toEqual(
    p.source,
  );
});
