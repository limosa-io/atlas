import {
  emptyModel,
  uid,
  type ReferenceDocument,
} from "../../core/src/model.js";
import { encoded, parser, array, txt } from "./xml.js";
import { readReference } from "./detect.js";
import { extract, MAX } from "./archive.js";
import { inventoryFile, readInventory } from "./inventory.js";

const decoder = new TextDecoder();
export function companionFormat(
  input: Uint8Array,
  files?: Record<string, Uint8Array>,
): ReferenceDocument["format"] | undefined {
  if (files?.["word/document.xml"]) return "docx";
  if (files?.["ppt/presentation.xml"]) return "pptx";
  if (input[0] === 255 && input[1] === 216 && input[2] === 255) return "jpg";
  const head = decoder.decode(input.subarray(0, 1024)).trimStart();
  if (head.startsWith("%PDF-")) return "pdf";
  if (head.startsWith("{\\rtf")) return "rtf";
  if (/^<(?:!doctype\s+html|html\b)/i.test(head)) return "html";
  if (input[0] === 1 && decoder.decode(input.subarray(40, 44)) === " EMF")
    return "emf";
}
export function companion(
  input: Uint8Array,
  name: string,
  format = companionFormat(
    input,
    input[0] === 80 && input[1] === 75 ? extract(input) : undefined,
  ),
): ReferenceDocument {
  if (input.length > MAX) throw Error("Attachment is larger than 20 MB.");
  if (!format) return readReference(input, name);
  return {
    id: uid(),
    format,
    name,
    data: encoded(input),
    elementIds: [],
    viewIds: [],
  };
}
// Accept only literal single-row inventory INSERT exports. No SQL runtime.
export function sqlCatalog(text: string) {
  const rows = [["id", "type", "name", "source", "target", "documentation"]];
  for (const line of text.split(/\r?\n/)) {
    const insert = line
      .trim()
      .match(
        /^INSERT\s+INTO\s+(?:objects|relationships|elements)\s*\(([^)]+)\)\s*VALUES\s*\((.*)\)\s*;$/i,
      );
    if (!insert) continue;
    const keys = insert[1].split(",").map((k) => k.trim().toLowerCase());
    if (!["id", "type", "name"].every((k) => keys.includes(k))) continue;
    const record = new Map<string, string>();
    const token = /\s*(?:'((?:[^']|'')*)'|(\d+)|NULL)\s*(,|$)/iy;
    let ok = true;
    for (const [i, k] of keys.entries()) {
      const value = token.exec(insert[2]);
      if (!value || !!value[3] !== i < keys.length - 1) {
        ok = false;
        break;
      }
      record.set(k, (value[1] ?? value[2] ?? "").replaceAll("''", "'"));
    }
    if (ok) rows.push(rows[0].map((k) => record.get(k) ?? ""));
  }
  if (rows.length === 1)
    throw Error(
      "Expected literal INSERT rows for elements, objects or relationships with id, type and name.",
    );
  return readInventory(inventoryFile(rows, false));
}
export function visio(files: Record<string, Uint8Array>) {
  const m = emptyModel("Visio");
  m.views = [];
  for (const [name, data] of Object.entries(files)) {
    if (!/^visio\/pages\/page\d+\.xml$/.test(name)) continue;
    const text = decoder.decode(data);
    if (/<!DOCTYPE|<!ENTITY/i.test(text)) throw Error("Unsafe Visio XML.");
    const page = parser.parse(text).PageContents;
    if (!page) continue;
    const v = emptyModel().views[0];
    v.labels.en = name.split("/").pop()!.slice(0, -4);
    v.notation = "generic";
    v.family = "Custom";
    const points = new Map<string, string[]>();
    for (const link of array(page.Connects?.Connect)) {
      const id = link["@FromSheet"];
      if (!points.has(id)) points.set(id, []);
      points.get(id)!.push(link["@ToSheet"]);
    }
    const shapes = new Map<string, string>();
    for (const s of array(page.Shapes?.Shape)) {
      if (points.has(s["@ID"])) continue;
      const cell = new Map(
        array(s.Cell).map((c) => [c["@N"], Number(c["@V"])]),
      );
      const width = Math.max(16, Number(cell.get("Width")) * 96 || 140),
        height = Math.max(16, Number(cell.get("Height")) * 96 || 64);
      const id = uid();
      m.elements.push({
        id,
        type: "Generic.Object",
        labels: { en: txt(s.Text) || s["@NameU"] || "Object" },
        properties: { "Visio ID": s["@ID"] },
        documentation: {},
      });
      const node = uid();
      shapes.set(s["@ID"], node);
      v.nodes.push({
        id: node,
        elementId: id,
        kind: "element",
        x: (Number(cell.get("PinX")) || 0) * 96 - width / 2,
        y: -(Number(cell.get("PinY")) || 0) * 96 - height / 2,
        width,
        height,
        style: {},
      });
    }
    for (const [a, b] of points.values()) {
      const source = shapes.get(a),
        target = shapes.get(b);
      if (source && target)
        v.connections.push({
          id: uid(),
          kind: "annotation",
          source,
          target,
          style: {},
          bendpoints: [],
        });
    }
    if (v.nodes.length) m.views.push(v);
  }
  if (!m.views.length) throw Error("No recognized Visio shapes.");
  return m;
}
