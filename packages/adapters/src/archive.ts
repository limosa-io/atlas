import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { z } from "zod";
import {
  referenceData,
  referenceSchema,
  type Model,
} from "../../core/src/model.js";
import { decoded, encoded } from "./xml.js";
import { readReference } from "./detect.js";
export const MAX = 20 * 1024 * 1024;
const manifest = z.object({
  format: z.literal("limosa-atlas-migration"),
  version: z.literal(1),
  model: z.string(),
  metadata: z.record(z.string(), z.record(z.string(), z.string())).default({}),
  references: z
    .array(
      referenceSchema
        .omit({ data: true, format: true, bpmnEdit: true })
        .extend({ path: z.string() }),
    )
    .max(498),
});
export function extract(input: Uint8Array) {
  if (input.length > MAX) throw Error("ZIP exceeds the 20 MB limit.");
  let total = 0;
  const names = new Set<string>();
  return unzipSync(input, {
    filter: (f) => {
      total += f.originalSize;
      if (
        total > MAX ||
        names.size >= 500 ||
        names.has(f.name) ||
        f.name.includes("..") ||
        /^[\/]|[\\:\0]/.test(f.name) ||
        Object.hasOwn(Object.prototype, f.name)
      )
        throw Error("ZIP contains unsafe paths or exceeds extraction limits.");
      names.add(f.name);
      return true;
    },
  });
}
export function unpack(input: Uint8Array | string) {
  const assets: Record<string, string> = {};
  if (typeof input !== "string" && input.length > MAX)
    throw Error("File exceeds the 20 MB limit.");
  if (typeof input === "string" || input[0] !== 80 || input[1] !== 75)
    return {
      xml:
        typeof input === "string"
          ? input
          : /encoding=["']windows-1252/i.test(strFromU8(input.subarray(0, 120)))
            ? new TextDecoder("windows-1252").decode(input)
            : strFromU8(input),
      assets,
    };
  const files = extract(input);
  const archive = encoded(input);
  if (files["manifest.json"]) {
    const parsed = manifest.safeParse(
      JSON.parse(strFromU8(files["manifest.json"])),
    );
    if (!parsed.success)
      throw Error("Invalid migration manifest or unsupported package version.");
    const { model, metadata, references } = parsed.data;
    const get = (path: string) => {
      if (!Object.hasOwn(files, path))
        throw Error("Missing package file: " + path);
      return files[path];
    };
    if (
      new Set(references.map((r) => r.id)).size !== references.length ||
      new Set(["manifest.json", model, ...references.map((r) => r.path)])
        .size !== Object.keys(files).length ||
      Object.keys(files).length !== references.length + 2
    )
      throw Error("Duplicate or unlisted migration files or reference IDs.");
    return {
      xml: strFromU8(get(model)),
      assets,
      archive,
      metadata,
      references: references.map(({ path, ...r }) => ({
        ...readReference(get(path), r.name),
        ...r,
      })),
    };
  }
  const paths = Object.keys(files);
  const candidates = paths.filter((p) => /\.archimate$/i.test(p));
  if (!candidates.length)
    candidates.push(...paths.filter((p) => /\.xml$/i.test(p)));
  if (candidates.length !== 1)
    throw Error(
      "Choose a ZIP with one ArchiMate model or a migration manifest.",
    );
  const [path] = candidates;
  for (const [p, b] of Object.entries(files))
    if (p !== path) assets[p] = encoded(b);
  return { xml: strFromU8(files[path]), assets, archive };
}
export function packMigration(xml: string, model: Model) {
  const files: Record<string, Uint8Array> = { "model.xml": strToU8(xml) };
  const references = (model.references ?? []).map((reference, i) => {
    const { format, data, bpmnEdit, ...r } = reference;
    const path = "references/" + i + "." + format;
    files[path] = decoded(referenceData(reference));
    if (readReference(files[path], r.name).format !== format)
      throw Error("Reference format does not match the stored file.");
    return { ...r, path };
  });
  const metadata =
    model.migrationMetadata ??
    Object.fromEntries(
      [...model.elements, ...model.relationships].map((e) => [
        e.id,
        e.properties,
      ]),
    );
  files["manifest.json"] = strToU8(
    JSON.stringify(
      manifest.parse({
        format: "limosa-atlas-migration",
        version: 1,
        model: "model.xml",
        metadata,
        references,
      }),
      null,
      2,
    ),
  );
  if (Object.values(files).reduce((n, b) => n + b.length, 0) > MAX)
    throw Error("Migration exceeds the 20 MB extraction limit.");
  const zip = zipSync(files);
  if (zip.length > MAX) throw Error("Migration exceeds the 20 MB limit.");
  return zip;
}
export function pack(xml: string, model: Model) {
  return zipSync({
    "model.archimate": strToU8(xml),
    ...Object.fromEntries(
      Object.entries(model.source?.assets ?? {}).map(([p, b]) => [
        p,
        decoded(b),
      ]),
    ),
  });
}
