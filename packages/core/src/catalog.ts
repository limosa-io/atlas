import { propertyText } from "./schemas.js";
import { z } from "zod";
import type { Element, Model, Relationship } from "./schemas.js";
import type { Command } from "./command-execution.js";
const key = z.string().trim().min(1).max(200);
export const fieldSchema = z.object({
  name: key,
  scope: key,
  group: z.string(),
  kind: z.enum(["Text", "Number", "Currency", "Date", "Choice", "Boolean"]),
  options: z.array(key),
  required: z.boolean(),
  initial: z.string(),
});
export const catalogSchema = z.object({
  folders: z.array(
    z.object({
      id: key,
      name: key,
      parent: key.optional(),
      items: z.array(key),
    }),
  ),
  fields: z.array(fieldSchema),
  filters: z.array(
    z.object({
      name: key,
      scope: z.string(),
      query: z.string(),
      columns: z.array(key),
      relationships: z.boolean(),
      sort: z.string(),
      group: z.string(),
    }),
  ),
  templates: z.array(key),
});
export type Catalog = z.infer<typeof catalogSchema>;
export type Field = z.infer<typeof fieldSchema>;
export function catalog(model: Model): Catalog {
  return (
    model.catalog ?? { folders: [], fields: [], filters: [], templates: [] }
  );
}
export function validateCatalog(c: Catalog) {
  const folders = new Map(c.folders.map((f) => [f.id, f]));
  if (folders.size !== c.folders.length) throw Error("Duplicate folder ID.");
  for (const folder of folders.values()) {
    let id = folder.parent;
    for (let depth = 0; id; depth++) {
      if (!folders.has(id) || depth > 100)
        throw Error("Invalid folder hierarchy.");
      id = folders.get(id)?.parent;
    }
  }
  const names = new Set<string>();
  for (const field of c.fields) {
    const key = JSON.stringify([field.scope, field.name]);
    if (names.has(key)) throw Error("This field already exists.");
    names.add(key);
    if (field.kind === "Choice" && !field.options.length)
      throw Error("Add at least one choice.");
    if (field.initial) checkValue(field, field.initial);
  }
}
export function checkValue(f: Field, value: string) {
  const valid = !value.trim()
    ? !f.required
    : f.kind === "Number" || f.kind === "Currency"
      ? Number.isFinite(Number(value))
      : f.kind === "Boolean"
        ? ["true", "false"].includes(value)
        : f.kind === "Choice"
          ? f.options.includes(value)
          : f.kind === "Date"
            ? /^\d{4}-\d\d-\d\d$/.test(value) &&
              Number.isFinite(Date.parse(value)) &&
              new Date(value).toISOString().slice(0, 10) === value
            : true;
  if (!valid)
    throw Error(
      "Check " +
        f.name +
        " (" +
        f.kind.toLowerCase() +
        (f.required ? ", required" : "") +
        ").",
    );
}
export function validateFields(model: Model, item: Element, old?: Element) {
  for (const f of model.catalog?.fields ?? []) {
    if (f.scope !== item.type) continue;
    if (!old && f.initial && item.properties[f.name] === undefined)
      item.properties[f.name] = f.initial;
    if (
      !old ||
      old.type !== item.type ||
      old.properties[f.name] !== item.properties[f.name]
    )
      checkValue(f, propertyText(item.properties[f.name]));
  }
}
export function putRecord(e: Element | Relationship): Command {
  return typeof e.source === "string"
    ? { type: "putRelationship", relationship: e as Relationship }
    : { type: "putElement", element: e };
}
export function compareModel(current: Model, incoming: Model) {
  const changes: { id: string; description: string; command?: Command }[] = [];
  const seen = new Set<string>();
  const existing = new Map(
    [...current.elements, ...current.relationships].map((e) => [e.id, e]),
  );
  for (const e of [...incoming.elements, ...incoming.relationships]) {
    if (seen.has(e.id)) throw Error("Duplicate source ID " + e.id);
    seen.add(e.id);
    const old = existing.get(e.id);
    existing.delete(e.id);
    const description = Object.values(e.labels)[0] || e.id;
    if (
      old &&
      (old.type !== e.type ||
        old.source !== e.source ||
        old.target !== e.target)
    ) {
      changes.push({
        id: e.id,
        description: "Conflicting type or endpoints · " + description,
      });
      continue;
    }
    if (!old) {
      changes.push({
        id: e.id,
        description: "Add " + e.type + " · " + description,
        command: putRecord(e),
      });
      continue;
    }
    const merged = {
      ...old,
      labels: { ...old.labels, ...e.labels },
      documentation: { ...old.documentation, ...e.documentation },
      properties: { ...old.properties, ...e.properties },
    };
    const diff = (["labels", "documentation", "properties"] as const).flatMap(
      (k) =>
        Object.entries(merged[k])
          .filter(([key, value]) => old[k][key] !== value)
          .map(
            ([key, value]) =>
              k + " " + key + " " + (old[k][key] ?? "–") + " → " + value,
          ),
    );
    if (diff.length)
      changes.push({
        id: e.id,
        description: description + " · " + diff.join(", "),
        command: putRecord(merged),
      });
  }
  return { changes, missing: [...existing.values()] };
}

export function fieldProblems(m: Model) {
  const issues: { id: string; message: string }[] = [];
  for (const item of [...m.elements, ...m.relationships])
    for (const field of catalog(m).fields) {
      if (item.type !== field.scope) continue;
      try {
        checkValue(field, propertyText(item.properties[field.name]));
      } catch (e) {
        issues.push({ id: item.id, message: (e as Error).message });
      }
    }
  return issues;
}
export function roadmap(
  model: Model,
  start: string,
  end: string,
  stage: string,
) {
  const day = (s: string) =>
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().slice(0, 10) === s
      ? Date.parse(s)
      : NaN;
  const rows = model.elements
    .flatMap((e) => {
      const a = day(propertyText(e.properties[start])),
        b = day(propertyText(e.properties[end] || e.properties[start]));
      if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return [];
      return [
        {
          id: e.id,
          title: Object.values(e.labels)[0] || e.id,
          stage: propertyText(e.properties[stage]) || e.type,
          a,
          b,
        },
      ];
    })
    .sort((a, b) => a.a - b.a);
  const ids = new Set(rows.map((r) => r.id));
  const links = model.relationships.filter(
    (r) => ids.has(r.source) && ids.has(r.target),
  );
  return { rows, links };
}
