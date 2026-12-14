import {
  emptyModel,
  layers,
  relationshipTypes,
  type View,
} from "../../core/src/model.js";
import { array, num } from "./xml.js";

import { allowedRelationshipTypes } from "../../core/src/relationships.js";
import type { Model } from "../../core/src/model.js";
export type ConnectorChoice = {
  id: string;
  name: string;
  source: string;
  target: string;
  sourceName: string;
  targetName: string;
  native: string;
  direction: string;
  forward: string[];
  reverse: string[];
  type: string;
  reversed: boolean;
  guid: string;
};
export function mapConnectors(model: Model, choices: ConnectorChoice[]) {
  const mapped = new Map<string, boolean>();
  for (const c of choices) {
    if (!c.type) continue;
    if (!(c.reversed ? c.reverse : c.forward).includes(c.type))
      throw Error("Choose a valid connector type.");
    model.relationships.push({
      id: c.id,
      labels: { en: c.name },
      documentation: {},
      properties: {
        "EA GUID": c.guid,
        "EA direction": c.direction,
        "EA connector": c.native,
      },
      source: c.reversed ? c.target : c.source,
      target: c.reversed ? c.source : c.target,
      type: c.type,
    });
    mapped.set(c.id, c.reversed);
  }
  for (const v of model.views)
    for (const edge of v.connections) {
      const key = String(edge.sparxConnector);
      if (!mapped.has(key)) continue;
      edge.relationshipId = key;
      edge.kind = "relationship";
      if (mapped.get(key)) {
        [edge.source, edge.target] = [edge.target, edge.source];
        edge.bendpoints.reverse();
      }
    }
}
type Row = Record<string, string>;
const fields = {
  t_package: "Package_ID Name Parent_ID ea_guid",
  t_object:
    "Object_ID Object_Type Name Note Package_ID Stereotype ea_guid ParentID",
  t_connector:
    "Connector_ID Name Connector_Type Direction Notes Start_Object_ID End_Object_ID Stereotype ea_guid",
  t_diagram: "Diagram_ID Package_ID Name Notes ea_guid",
  t_diagramobjects:
    "Diagram_ID Object_ID RectTop RectLeft RectRight RectBottom ObjectStyle Instance_ID",
  t_diagramlinks:
    "DiagramID ConnectorID Geometry Style Hidden Path Instance_ID",
  t_xref: "Name Client Description",
};
type Tables = Partial<Record<keyof typeof fields, Row[]>>;
export function sparxXml(
  root: any,
  issues: string[],
  choices: ConnectorChoice[] = [],
) {
  const tables: Tables = {};
  for (const t of array(root.Table)) {
    const name = t["@name"] as keyof typeof fields;
    if (!Object.hasOwn(fields, name)) continue;
    const rows = (tables[name] ??= []);
    for (const r of array(t.Row))
      rows.push(
        Object.fromEntries(
          array(r.Column).map((c) => [c["@name"], c["@value"] ?? ""]),
        ),
      );
  }
  return convert(tables, issues, choices, root["@name"]);
}

export async function sparxDatabase(
  input: Uint8Array,
  issues: string[],
  wasm?: string,
  choices: ConnectorChoice[] = [],
) {
  const { default: init } = await import("sql.js");
  const SQL = await init(wasm ? { locateFile: () => wasm } : undefined);
  const db = new SQL.Database(input);
  try {
    db.run("PRAGMA query_only=ON; PRAGMA trusted_schema=OFF");
    const tables: Tables = {};
    const names = new Set(
      db
        .exec(
          "SELECT name FROM sqlite_schema WHERE type='table' AND rootpage>0",
        )[0]
        ?.values.flat(),
    );
    let remaining = 150000;
    for (const name of Object.keys(fields) as (keyof typeof fields)[]) {
      if (!names.has(name)) continue;
      const keys = fields[name].split(" ");
      const rows: Row[] = (tables[name] = []);
      const statement = db.prepare(
        "SELECT " + keys.join(",") + " FROM " + name + " NOT INDEXED",
      );
      try {
        while (statement.step()) {
          if (--remaining < 0) throw Error("Too many Sparx records.");
          const values = statement.get();
          rows.push(
            Object.fromEntries(
              keys.map((k, i) => [k, String(values[i] ?? "")]),
            ),
          );
        }
      } finally {
        statement.free();
      }
    }
    return convert(tables, issues, choices);
  } finally {
    db.close();
  }
}

function convert(
  t: Tables,
  issues: string[],
  choices: ConnectorChoice[],
  name?: string,
) {
  const packages = t.t_package ?? [];
  if (!packages.length || !t.t_object)
    throw Error("Expected a Sparx project with package and object tables.");
  const m = emptyModel(name || packages[0].Name || "Enterprise Architect");
  m.views = [];
  const id = (r: Row, key: string) =>
    "ea-" + (r.ea_guid?.replace(/[{}]/g, "") || key + "-" + r[key]);
  m.id = id(packages[0], "Package_ID");
  const folders = new Map(
    packages.map((p) => [
      p.Package_ID,
      { label: p.Name, item: [] as unknown[] },
    ]),
  );
  const packageIndex = new Map(packages.map((p) => [p.Package_ID, p]));
  for (const p of packages) {
    const folder = folders.get(p.Package_ID)!;
    let ancestor: Row | undefined = p;
    for (let depth = 0; ancestor; depth++) {
      if (depth > 128) throw Error("Invalid Sparx package hierarchy.");
      ancestor = packageIndex.get(ancestor.Parent_ID);
    }
    (folders.get(p.Parent_ID)?.item ?? m.folders).push(folder);
  }
  const refs = new Map(
    (t.t_xref ?? [])
      .filter((r) => r.Name === "Stereotypes")
      .map((r) => [r.Client, r.Description]),
  );
  function stereotype(r: Row, types: readonly string[]) {
    const value = [r.Stereotype, refs.get(r.ea_guid)].join(" ");
    const match = value
      .match(/ArchiMate_([a-z]+)/i)?.[1]
      ?.replace(/Relationship$/i, "");
    return types.find((x) => x.toLowerCase() === match?.toLowerCase());
  }
  const common = (r: Row, key: string, type: string) => ({
    id: id(r, key),
    type,
    labels: { en: r.Name || "" },
    documentation: { en: r.Note || r.Notes || "" },
    properties: {
      "EA GUID": r.ea_guid || "",
      "EA ID": r[key],
      "EA stereotype": r.Stereotype || refs.get(r.ea_guid) || "",
    },
  });
  const objects = new Map<string, string>();
  let skipped = 0;
  for (const r of t.t_object) {
    const type = stereotype(r, Object.values(layers).flat());
    if (!type) {
      if (r.Object_Type !== "Package") skipped++;
      continue;
    }
    const e = common(r, "Object_ID", type);
    objects.set(r.Object_ID, e.id);
    m.elements.push(e);
    folders.get(r.Package_ID)?.item.push({ "@identifierRef": e.id });
  }
  if (!objects.size)
    throw Error(
      "No recognized ArchiMate stereotypes in this Sparx project. Export an ArchiMate package as Exchange XML.",
    );
  if (skipped)
    issues.push(
      "Skipped " +
        skipped +
        " objects without recognized ArchiMate stereotypes.",
    );
  const connectors = new Map<string, Row>();
  const byId = new Map(m.elements.map((e) => [e.id, e]));
  let omitted = 0;
  for (const r of t.t_connector ?? []) {
    connectors.set(r.Connector_ID, r);
    const type = stereotype(r, relationshipTypes),
      source = objects.get(r.Start_Object_ID),
      target = objects.get(r.End_Object_ID);
    if (!type || !source || !target) {
      if (source && target) {
        const a = byId.get(source)!,
          b = byId.get(target)!;
        choices.push({
          id: id(r, "Connector_ID"),
          guid: r.ea_guid || "",
          name: r.Name || "",
          source,
          target,
          sourceName: a.labels.en,
          targetName: b.labels.en,
          native: r.Stereotype || r.Connector_Type || "Unknown",
          direction: r.Direction || "",
          forward: allowedRelationshipTypes(a.type, b.type),
          reverse: allowedRelationshipTypes(b.type, a.type),
          type: "",
          reversed: false,
        });
      }
      omitted++;
      continue;
    }
    const relationship = common(r, "Connector_ID", type);
    m.relationships.push({
      ...relationship,
      source,
      target,
      properties: {
        ...relationship.properties,
        "EA direction": r.Direction || "",
      },
    });
  }
  if (omitted)
    issues.push(
      omitted +
        " connectors lack a recognized stereotype or endpoint. Visible links between imported objects remain annotations.",
    );
  issues.push(
    "Review connector direction. Atlas uses the Sparx start and end objects. Endpoint offsets and native styling are approximate.",
  );
  const views = new Map<string, View>();
  for (const r of t.t_diagram ?? []) {
    const v: View = {
      id: id(r, "Diagram_ID"),
      labels: { en: r.Name || "Diagram" },
      documentation: { en: r.Notes || "" },
      viewpoint: "",
      nodes: [],
      connections: [],
    };
    views.set(r.Diagram_ID, v);
    m.views.push(v);
    folders.get(r.Package_ID)?.item.push({ "@identifierRef": v.id });
  }
  for (const [i, r] of (t.t_diagramobjects ?? []).entries()) {
    const v = views.get(r.Diagram_ID),
      elementId = objects.get(r.Object_ID);
    if (!v || !elementId) continue;
    v.nodes.push({
      id: "ea-node-" + (r.Instance_ID || i),
      kind: "element",
      elementId,
      x: num(r.RectLeft),
      y: -num(r.RectTop),
      width: Math.abs(+r.RectRight - +r.RectLeft),
      height: Math.abs(+r.RectBottom - +r.RectTop),
      style: {},
      raw: r.ObjectStyle,
    });
  }
  // Only project explicit object containment when the enclosing occurrence
  // is unambiguous. Overlapping rectangles alone do not imply a parent.
  const parents = new Map(
    t.t_object
      .filter((r) => r.ParentID && r.ParentID !== "0")
      .map((r) => [objects.get(r.Object_ID), objects.get(r.ParentID)]),
  );
  for (const v of m.views) {
    const positions = v.nodes.map((n) => ({ ...n }));
    for (const node of v.nodes) {
      const parent = parents.get(node.elementId);
      if (!parent) continue;
      const matches = positions.filter(
        (p) =>
          p.elementId === parent &&
          p.width * p.height > node.width * node.height &&
          p.x <= node.x &&
          p.y <= node.y &&
          p.x + p.width >= node.x + node.width &&
          p.y + p.height >= node.y + node.height,
      );
      if (matches.length === 1) {
        node.parentId = matches[0].id;
        node.x -= matches[0].x;
        node.y -= matches[0].y;
      }
    }
  }
  const rels = new Set(m.relationships.map((r) => r.id));
  let missing = 0;
  for (const [i, r] of (t.t_diagramlinks ?? []).entries()) {
    const v = views.get(r.DiagramID),
      c = connectors.get(r.ConnectorID);
    if (!v || !c || /^(true|1|-1)$/i.test(r.Hidden)) continue;
    function endpoint(key: string, duid?: string) {
      const nodes = v!.nodes.filter((n) => n.elementId === objects.get(key));
      return nodes.length === 1
        ? nodes[0].id
        : duid
          ? nodes.find((n) =>
              String(n.raw)
                .split(";")
                .includes("DUID=" + duid),
            )?.id
          : undefined;
    }
    const source = endpoint(
        c.Start_Object_ID,
        r.Style?.match(/SOID=([^;]+)/)?.[1],
      ),
      target = endpoint(c.End_Object_ID, r.Style?.match(/EOID=([^;]+)/)?.[1]);
    if (!source || !target) {
      missing++;
      continue;
    }
    const key = id(c, "Connector_ID"),
      relationshipId = rels.has(key) ? key : undefined;
    v.connections.push({
      id: "ea-link-" + (r.Instance_ID || i),
      source,
      target,
      relationshipId,
      kind: relationshipId ? "relationship" : "annotation",
      sparxConnector: key,
      label: c.Name,
      style: {},
      bendpoints: Array.from(
        (r.Path || "").matchAll(/(-?\d+):(-?\d+)/g),
        (p) => ({ x: +p[1], y: -Number(p[2]) }),
      ),
    });
  }
  if (missing)
    issues.push(
      "Skipped " +
        missing +
        " links with missing or ambiguous diagram endpoints.",
    );
  return m;
}
