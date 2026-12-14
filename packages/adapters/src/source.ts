import type { Model } from "../../core/src/model.js";
export function fingerprint(model: Model) {
  const { source, references, migrationMetadata, ...content } = model;
  const s = JSON.stringify(content, (_key, value) =>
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
