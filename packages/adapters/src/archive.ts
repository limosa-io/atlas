import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { Model } from "../../core/src/model.js";
import { decoded, encoded } from "./xml.js";
export const MAX = 20 * 1024 * 1024;
export function unpack(input: Uint8Array | string) {
  let xml: string,
    assets: Record<string, string> = {};
  if (typeof input !== "string" && input[0] === 80 && input[1] === 75) {
    if (input.length > MAX) throw Error("ZIP exceeds the 20 MB limit.");
    let total = 0,
      count = 0;
    const files = unzipSync(input, {
      filter: (f) => {
        total += f.originalSize;
        count++;
        if (
          total > MAX ||
          count > 500 ||
          f.name.includes("..") ||
          f.name.startsWith("/")
        )
          throw Error(
            "ZIP contains unsafe paths or exceeds extraction limits.",
          );
        return true;
      },
    });
    const modelPath = Object.keys(files).find(
      (p) => p.endsWith(".archimate") || p === "model.xml",
    );
    if (!modelPath) throw Error("ZIP has no Archi model.");
    xml = strFromU8(files[modelPath]);
    for (const [p, b] of Object.entries(files))
      if (p !== modelPath) assets[p] = encoded(b);
  } else xml = typeof input === "string" ? input : strFromU8(input);
  return { xml, assets };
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
