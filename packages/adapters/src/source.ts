import type { Model } from "../../core/src/model.js";
export function fingerprint(model: Model, format = model.source?.format) {
  const {
    source,
    references,
    migrationReport,
    projectVersion,
    ...content
  } = model;
  // Native process and decision models participate in the package baseline.
  // Reference attachments unrelated to conversion stay outside the comparison.
  const documents =
    format === "bizzdesign"
      ? references?.filter((r) => r.format === "dmn" || r.format === "bpmn")
      : undefined;
  const snapshot = documents?.length ? { ...content, documents } : content;
  const s = JSON.stringify(snapshot, (_key, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(
          Object.entries(value).sort(([a], [b]) => a.localeCompare(b)),
        )
      : value,
  );
  let h = 2166136261;
  for (let i = 0; i < s.length; i++)
    h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return String(h >>> 0) + ":" + s.length;
}
