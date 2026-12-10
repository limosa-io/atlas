import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
const names = [
  "archimate3_Model.xsd",
  "archimate3_View.xsd",
  "archimate3_Diagram.xsd",
  "xml.xsd",
];
const schemas = Object.fromEntries(
  names.map((name) => [name, readFileSync(`fixtures/schema/${name}`, "utf8")]),
);
writeFileSync(
  "packages/adapters/src/schemas.ts",
  "// Pinned Open Group exchange 3.0 schemas; see fixtures/schema/README.md.\nexport const schemas = " +
    JSON.stringify(schemas) +
    ";\n",
);
writeFileSync(
  "fixtures/schema/SHA256SUMS",
  names
    .map(
      (n) => createHash("sha256").update(schemas[n]).digest("hex") + "  " + n,
    )
    .join("\n") + "\n",
);
