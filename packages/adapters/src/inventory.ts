import Papa from "papaparse";
import { strToU8, zipSync } from "fflate";
import { extract, MAX } from "./archive.js";
import { readWorkbook } from "./leanix.js";
import { emptyModel, uid, relationshipTypes } from "../../core/src/model.js";
export function inventoryFile(data: string[][], excel: boolean) {
  if (!excel)
    return strToU8(
      Papa.unparse(data, { escapeFormulae: /^\s*[=+@-]|^[\t\r]/ }),
    );
  const main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const rel =
    "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const link = (type: string, target: string) =>
    strToU8(
      `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/${type}" Target="${target}"/></Relationships>`,
    );
  function column(n: number): string {
    return (
      (n >= 26 ? column(Math.floor(n / 26) - 1) : "") +
      String.fromCharCode(65 + (n % 26))
    );
  }
  const rows = data
    .map(
      (row, i) =>
        `<row r="${i + 1}">${row.map((v, j) => `<c r="${column(j)}${i + 1}" t="inlineStr"><is><t xml:space="preserve">${v.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</t></is></c>`).join("")}</row>`,
    )
    .join("");
  return zipSync({
    "[Content_Types].xml": strToU8(
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    ),
    "_rels/.rels": link("officeDocument", "xl/workbook.xml"),
    "xl/workbook.xml": strToU8(
      `<workbook xmlns="${main}" xmlns:r="${rel}"><sheets><sheet name="Inventory" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    "xl/_rels/workbook.xml.rels": link("worksheet", "worksheets/sheet1.xml"),
    "xl/worksheets/sheet1.xml": strToU8(
      `<worksheet xmlns="${main}"><sheetData>${rows}</sheetData></worksheet>`,
    ),
  });
}
export function readInventory(input: Uint8Array) {
  if (input.length > MAX) throw Error("Choose a file up to 20 MB.");
  const m = emptyModel("Inventory");
  let rows: Record<string, string>[];
  if (input[0] === 80 && input[1] === 75)
    rows = readWorkbook(extract(input), true).rows;
  else {
    const csv = Papa.parse<Record<string, string>>(
      new TextDecoder().decode(input),
      { header: true, skipEmptyLines: "greedy" },
    );
    if (csv.errors.length) throw Error(csv.errors[0].message);
    rows = csv.data;
  }
  const used = new Set<string>();
  for (const row of rows) {
    const {
      id: raw,
      type,
      name,
      source,
      target,
      documentation,
      ...properties
    } = row;
    if (!type || name === undefined)
      throw Error("Include id, type and name columns.");
    const id = raw || uid();
    if (used.has(id)) throw Error("Duplicate ID " + id);
    used.add(id);
    const item = {
      id,
      type,
      labels: { en: name },
      documentation: documentation
        ? { en: documentation }
        : ({} as Record<string, string>),
      properties: Object.fromEntries(
        Object.entries(properties).map(([k, v]) => [
          k.replace(/^property\./, ""),
          v,
        ]),
      ),
    };
    if (relationshipTypes.some((t) => t === type)) {
      if (!source || !target)
        throw Error("Include source and target IDs for links.");
      m.relationships.push({ ...item, source, target });
    } else m.elements.push(item);
  }
  if (!used.size) throw Error("No records found.");
  return m;
}
