import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { Model } from "../../core/src/model.js";
import { decoded, encoded } from "./xml.js";
export const MAX = 20 * 1024 * 1024;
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
  const paths = Object.keys(files);
  const candidates = paths.filter((p) => /\.archimate$/i.test(p));
  if (!candidates.length)
    candidates.push(...paths.filter((p) => /\.xml$/i.test(p)));
  if (candidates.length !== 1)
    throw Error(
      "Choose a ZIP with one ArchiMate model.",
    );
  const [path] = candidates;
  for (const [p, b] of Object.entries(files))
    if (p !== path) assets[p] = encoded(b);
  return { xml: strFromU8(files[path]), assets, archive };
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
