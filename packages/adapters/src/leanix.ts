import {
  emptyModel,
  layers,
  relationshipTypes,
  type Element,
} from "../../core/src/model.js";
import { array, parser, txt } from "./xml.js";
import { SaxesParser } from "saxes";

const defaults = new Map(
  Object.entries({
    Application: "ApplicationComponent",
    BusinessCapability: "Capability",
    BusinessContext: "BusinessProcess",
    ITComponent: "SystemSoftware",
    DataObject: "DataObject",
    Organization: "BusinessActor",
    Provider: "BusinessActor",
    Initiative: "WorkPackage",
    Project: "WorkPackage",
  }),
);
export type Mapping = {
  elements: Record<string, string>;
  relationships: Record<string, string>;
  overview: boolean;
  reviewed: boolean;
};
type SheetRow = Record<string, string>;
function xml(bytes: Uint8Array) {
  const value = new TextDecoder("utf8", { fatal: true }).decode(bytes);
  const check = new SaxesParser();
  let depth = 0;
  check.on("doctype", () => {
    throw Error("Workbook document types are unsupported.");
  });
  check.on("opentag", () => {
    if (++depth > 64) throw Error("Invalid worksheet nesting.");
  });
  check.on("closetag", () => {
    depth--;
  });
  check.write(value).close();
  return parser.parse(value);
}
function rich(cell: any) {
  return (
    txt(cell?.t) ||
    array(cell?.r)
      .map((r) => txt(r.t))
      .join("")
  );
}
export function readWorkbook(
  files: Record<string, Uint8Array>,
  inventory = false,
) {
  if (xml(files["xl/workbook.xml"]).workbook === undefined)
    throw Error("Invalid Excel workbook.");
  const shared = files["xl/sharedStrings.xml"]
    ? array(xml(files["xl/sharedStrings.xml"]).sst?.si).map(rich)
    : [];
  const rows: SheetRow[] = [],
    types = new Set<string>(),
    relations = new Set<string>();
  let formulas = 0,
    ignored = 0,
    total = 0;
  for (const [path, bytes] of Object.entries(files)) {
    if (!/^xl\/worksheets\/[^/]+\.xml$/i.test(path)) continue;
    let headers: Map<string, string> | undefined;
    for (const row of array(xml(bytes).worksheet?.sheetData?.row)) {
      const cells = new Map<string, string>();
      for (const c of array(row.c)) {
        if (c.f !== undefined) {
          formulas++;
          continue;
        }
        const column = c["@r"]?.match(/^[A-Z]+/)?.[0];
        const value =
          c["@t"] === "s"
            ? shared[Number(c.v)]
            : c["@t"] === "inlineStr"
              ? rich(c.is)
              : txt(c.v);
        if ((total += value?.length ?? 0) > 20000000)
          throw Error("Workbook text exceeds the import limit.");
        if (column && value?.trim()) cells.set(column, value.trim());
      }
      if (!headers) {
        const names = new Set(cells.values());
        if (names.has("type") && names.has("name") && names.has("id"))
          headers = cells;
        continue;
      }
      const data: SheetRow = Object.create(null);
      for (const [col, value] of cells) {
        const key = headers.get(col);
        if (key) data[key] = value;
      }
      if (
        !data.type ||
        (!inventory && !data.name) ||
        (data.type === "Type" && data.name === "Name")
      )
        continue;
      if (inventory) {
        data.name ??= "";
        rows.push(data);
        continue;
      }
      types.add(data.type);
      for (const key of Object.keys(data)) {
        const match = key.match(/^(rel\w+To(\w+)):(id|displayName|name)$/);
        if (match) {
          relations.add(match[1]);
          types.add(match[2]);
        }
      }
      rows.push(data);
    }
    if (!headers) ignored++;
  }
  if (!rows.length)
    throw Error(
      "No LeanIX rows found. Include the machine headers id, type and name.",
    );
  if (types.size + relations.size > 500)
    throw Error("Too many distinct LeanIX mappings.");
  const mapping: Mapping = {
    elements: Object.fromEntries(
      [...types].map((k) => [k, defaults.get(k.replaceAll(" ", "")) ?? ""]),
    ),
    relationships: Object.fromEntries(
      [...relations].map((k) => [k, "Association"]),
    ),
    overview: false,
    reviewed: false,
  };
  return { mapping, rows, formulas, ignored };
}

export function convertWorkbook(
  book: ReturnType<typeof readWorkbook>,
  mapping: Mapping,
  issues: string[],
) {
  if (!mapping.reviewed)
    throw Error("Review the LeanIX mappings before importing.");
  const m = emptyModel("LeanIX inventory"),
    v = m.views[0];
  const byId = new Map<string, Element>(),
    byName = new Map<string, Element[]>(),
    sources = new Map<SheetRow, Element>();
  const known = new Set<string>(Object.values(layers).flat());
  let omitted = 0,
    ambiguous = 0,
    duplicates = 0,
    generated = 0;
  function add(type: string, name: string, key: string, properties: SheetRow) {
    const existing = key && byId.get(key);
    if (existing) {
      if (existing.labels.en !== name || existing.properties.type !== type)
        throw Error("Conflicting LeanIX rows for ID " + key);
      duplicates++;
      return existing;
    }
    const mapped = mapping.elements[type];
    if (!known.has(mapped)) {
      omitted++;
      return;
    }
    const e: Element = {
      id: key
        ? "lx-id-" +
          key.replace(
            /[^A-Za-z0-9.-]/gu,
            (c) => "_" + c.codePointAt(0)!.toString(16) + "_",
          )
        : "lx-local-" + ++generated,
      type: mapped,
      labels: { en: name },
      documentation: { en: properties.description || "" },
      properties: { ...properties, type, ...(key ? { id: key } : {}) },
    };
    m.elements.push(e);
    if (key) byId.set(key, e);
    const index = type + "\n" + name;
    if (!byName.has(index)) byName.set(index, []);
    byName.get(index)!.push(e);
    return e;
  }
  for (const row of book.rows) {
    const e = add(row.type, row.name, row.id, row);
    if (e) sources.set(row, e);
  }
  const split = (s?: string) => s?.split(";").map((x) => x.trim()) ?? [];
  let inferred = 0;
  for (const [row, source] of sources) {
    const keys = new Set(
      Object.keys(row)
        .filter((k) => /^rel\w+To\w+:(id|displayName|name)$/.test(k))
        .map((k) => k.split(":")[0]),
    );
    for (const key of keys) {
      const type = mapping.relationships[key];
      if (!type) continue;
      if (!relationshipTypes.some((t) => t === type))
        throw Error("Unknown relationship mapping.");
      const targetType = key.split("To").at(-1)!;
      const ids = split(row[key + ":id"]),
        names = split(row[key + ":displayName"] || row[key + ":name"]);
      const attributes = Object.entries(row)
        .filter(([k]) => k.startsWith(key + ":"))
        .map(([k, value]) => ({ k, values: split(value) }));
      for (let i = 0; i < Math.max(ids.length, names.length); i++) {
        const name = names[i],
          stable = ids[i];
        if (!name && !stable) continue;
        const matches = byName.get(targetType + "\n" + name) ?? [];
        if (!stable && matches.length > 1) {
          ambiguous++;
          continue;
        }
        let target = stable ? byId.get(stable) : matches[0];
        if (!target) {
          target = add(targetType, name || stable, stable, {});
          if (target) inferred++;
        }
        if (!target) continue;
        const properties = Object.fromEntries(
          attributes.map(({ k, values }) => [k, values[i] ?? ""]),
        );
        m.relationships.push({
          id: "lx-rel-" + (m.relationships.length + 1),
          type,
          labels: {},
          documentation: {},
          properties,
          source: source.id,
          target: target.id,
        });
        if (m.relationships.length > 20000)
          throw Error("Select fewer LeanIX relationships.");
      }
    }
  }
  if (!m.elements.length) throw Error("Choose at least one fact sheet type.");
  if (book.formulas)
    issues.push(
      "Ignored " + book.formulas + " formula cells, including cached values.",
    );
  if (book.ignored)
    issues.push("Ignored " + book.ignored + " sheets without machine headers.");
  if (duplicates)
    issues.push(
      "Repeated IDs share one fact sheet. The first row supplies its fields.",
    );
  if (ambiguous)
    issues.push(
      "Skipped " +
        ambiguous +
        " ambiguous relationship targets with duplicate names.",
    );
  if (omitted)
    issues.push("Skipped " + omitted + " unmapped fact sheets or targets.");
  if (inferred)
    issues.push(
      "Created " + inferred + " target fact sheets from relationship fields.",
    );
  if (mapping.overview) {
    if (m.elements.length + m.relationships.length > 1500)
      throw Error(
        "Disable the overview for inventories above 1,500 objects and relationships.",
      );
    v.nodes = m.elements.map((e) => ({
      id: "node-" + e.id,
      kind: "element",
      elementId: e.id,
      x: 0,
      y: 0,
      width: 175,
      height: 75,
      style: {},
    }));
    v.connections = m.relationships.map((r) => ({
      id: "edge-" + r.id,
      kind: "relationship",
      relationshipId: r.id,
      source: "node-" + r.source,
      target: "node-" + r.target,
      style: {},
      bendpoints: [],
    }));
  }
  return m;
}
