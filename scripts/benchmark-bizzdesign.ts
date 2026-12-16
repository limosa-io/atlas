import { resolveDiagramSelection } from "../packages/adapters/src/native-selection.js";
import { newDecision } from "../packages/adapters/src/dmn.js";
import { newProcess } from "../packages/adapters/src/bpmn.js";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import {
  convertNative,
  inspectNative,
} from "../packages/adapters/src/bizzdesign.js";
import { writeNative } from "../packages/adapters/src/native-writer.js";
import { finishImport } from "../packages/adapters/src/index.js";
import { label } from "../packages/core/src/model.js";

// The corpus is supplied by the caller. Never commit or rewrite vendor data.
if (!process.argv[2])
  throw Error(
    "Supply the local path of the pinned BIAN .xmam from docs/import-samples.md",
  );
const bytes = readFileSync(process.argv[2]);
assert.equal(
  createHash("sha256").update(bytes).digest("hex"),
  "f35c96d12d4f282a6dafda9d24b7b81afc321b0b30b84e503440d7c741edc9ef",
);
console.time("Inspect");
const pkg = inspectNative(bytes);
console.timeEnd("Inspect");
assert.equal(pkg.models.length, 200);
assert.equal(pkg.diagrams.length, 1369);
assert.equal(pkg.metamodels.length, 9);
const archimate = convertNative(
  pkg,
  pkg.models.find((m) => m.archimate)!.id,
  [],
);
assert.deepEqual(
  [
    archimate.elements.length,
    archimate.relationships.length,
    archimate.views.length,
  ],
  [8813, 18444, 592],
);
// An actual UML diagram points through an AllViewRef to a semantic
// ArchiMate view, whose canvas lives in a separate graphical module.
const linked = convertNative(pkg, "38478", []);
const selected = resolveDiagramSelection(
  pkg,
  [linked, archimate],
  ["43916"],
  [],
);
assert.deepEqual(selected, ["43916", "42466"]);
assert.equal(
  linked.views[0].nodes.find((n) => n.id === "biz-179452")?.viewRef,
  "biz-42466",
);
assert.equal(archimate.views[0].id, "biz-42466");
const modelId = pkg.objects.find((o) =>
  o.type.endsWith(":UML_Class"),
)!.modelId!;
const m = convertNative(pkg, modelId, []);
finishImport(m, {
  format: "bizzdesign",
  modelId,
  xml: bytes.toString(),
  assets: {},
  issues: [],
});
assert.equal(
  Buffer.compare(bytes, writeNative(m, { mode: "update" }).bytes),
  0,
);
m.elements[0].labels.en = "Benchmark";
assert.throws(
  () => writeNative(m, { mode: "update" }),
  /unresolved native references/i,
);
const generated = writeNative(m, { mode: "create", embedded: true });
const next = inspectNative(generated.bytes);
assert.equal(next.models.length, 1);
assert.deepEqual(next.metamodels, pkg.metamodels);
const restored = convertNative(next, next.models[0].id, []);
assert.equal(label(restored.elements[0]), "Benchmark");
assert.equal(restored.relationships.length, m.relationships.length);
assert.equal(restored.views.length, m.views.length);
const orders = convertNative(
  inspectNative(readFileSync("fixtures/bizzdesign/orders.xma")),
  "2",
  [],
);
orders.references = [newProcess("Review"), newDecision("Discount")];
const mixed = inspectNative(
  writeNative(orders, {
    mode: "create",
    embedded: true,
    template: m.source!.xml,
  }).bytes,
);
assert.deepEqual(
  mixed.models.map((o) => o.notation),
  ["ArchiMate3.0", "BPMN", "DMN"],
);
assert.equal(mixed.diagrams.length, 3);
assert.deepEqual(mixed.metamodels, pkg.metamodels);
for (const item of mixed.models)
  assert.ok(convertNative(mixed, item.id, []).elements.length);
console.log(
  "200 models, 1,369 diagrams. Unchanged bytes, unresolved source references and template generation checked.",
);
