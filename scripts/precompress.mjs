// Build-time compression keeps Brotli/gzip CPU work off the small production VM.
import { readdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { brotliCompressSync, gzipSync, constants } from "node:zlib";
export async function precompress(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await precompress(path);
    else if (/\.(?:js|css|html|json|svg|wasm)$/.test(entry.name)) {
      const source = await readFile(path);
      if (source.length < 1024) continue;
      for (const [extension, data] of [
        [
          "br",
          brotliCompressSync(source, {
            params: { [constants.BROTLI_PARAM_QUALITY]: 9 },
          }),
        ],
        ["gz", gzipSync(source, { level: 9 })],
      ]) {
        if (data.length < source.length)
          await writeFile(`${path}.${extension}`, data);
      }
    }
  }
}
await precompress("dist/web");
