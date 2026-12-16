import { readFileSync } from "node:fs";
import { modelSchema } from "../packages/core/src/schemas.js";
import { readProject } from "../packages/adapters/src/project.js";

if (!global.gc)
  throw Error("Run node --expose-gc --import tsx scripts/benchmark-project.ts");
const input = JSON.parse(readFileSync("fixtures/performance.json", "utf8"));
const median = (a: number[]) =>
  a.sort((a, b) => a - b)[Math.floor(a.length / 2)];
for (const [label, parse] of [
  ["Schema", modelSchema.parse],
  ["Migration and validation", readProject],
] as const) {
  const elapsed: number[] = [],
    heap: number[] = [];
  for (let i = 0; i < 17; i++) {
    global.gc();
    const before = process.memoryUsage().heapUsed,
      start = performance.now();
    const model = parse(input);
    elapsed.push(performance.now() - start);
    heap.push((process.memoryUsage().heapUsed - before) / 1024 / 1024);
    if (model.elements.length !== input.elements.length)
      throw Error("Element count changed");
  }
  console.log(
    label,
    median(elapsed).toFixed(2),
    "ms",
    median(heap).toFixed(2),
    "MiB heap delta",
  );
}
