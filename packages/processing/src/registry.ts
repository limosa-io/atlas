import type {
  FormatPlugin,
  Probe,
  ExportOptions,
} from "../../format-sdk/src/index.js";
import type { Model } from "../../core/src/model.js";
function freeze(value: unknown) {
  if (!value || typeof value !== "object" || Object.isFrozen(value)) return;
  Object.freeze(value);
  for (const child of Object.values(value)) freeze(child);
}
export function registry<C, R, O extends ExportOptions = ExportOptions>(
  plugins: FormatPlugin<C, R, O>[],
) {
  const byId = new Map(plugins.map((p) => [p.manifest.id, p]));
  if (byId.size !== plugins.length) throw Error("Duplicate format identifier");
  const manifests = plugins.map((p) => p.manifest);
  function detect(
    name: string,
    input: Uint8Array,
    entries: ReadonlySet<string> = new Set(),
  ) {
    const bytes = new Uint8Array(input.subarray(0, 4096));
    const probe: Probe = {
      name,
      bytes,
      head: new TextDecoder().decode(bytes),
      entries,
    };
    const matches = plugins
      .map((p) => ({ p, score: p.detect?.(probe) ?? 0 }))
      .filter((m) => m.score > 0);
    const max = Math.max(...matches.map((m) => m.score));
    return matches.filter((m) => m.score === max).map((m) => m.p.manifest.id);
  }
  async function inspect(id: string, context: C) {
    const plugin = byId.get(id);
    if (!plugin?.inspect) throw Error("Unsupported import: " + id);
    return plugin.inspect(context);
  }
  async function write(id: string, model: Model, options: O) {
    const plugin = byId.get(id);
    if (!plugin?.export) throw Error("Unsupported export: " + id);
    const snapshot = structuredClone(model);
    freeze(snapshot);
    const issues = plugin.analyzeExport?.(snapshot, options) ?? [];
    if (issues.length && !options.acknowledgeLoss)
      throw Error(
        issues
          .map((i) => [i.objectId, i.message].filter(Boolean).join(": "))
          .join("\n"),
      );
    return { data: await plugin.export(snapshot, options), issues };
  }
  function analyze(id: string, model: Model, options: O) {
    return byId.get(id)?.analyzeExport?.(model, options) ?? [];
  }
  return { manifests, detect, inspect, analyze, write };
}
