import { selectViews } from "../../core/src/selection.js";
import { readUml } from "./uml.js";
import { extraTypes } from "../../core/src/languages.js";
import { readFolders } from "./folders.js";
import { detect } from "./detect.js";
import { layers, relationshipTypes } from "../../core/src/model.js";
import {
  diagnostics,
  emptyModel,
  modelSchema,
  uid,
  type Model,
} from "../../core/src/model.js";
import { absolutePosition, nestingTypes } from "../../core/src/nesting.js";
import { allowedRelationshipTypes } from "../../core/src/relationships.js";
import { connectionPath } from "../../core/src/routing-geometry.js";
import { exportArchi, importArchi } from "./archi.js";
import { readProjectArchive } from "./project-zip.js";
import { MAX, pack, unpack, extract } from "./archive.js";
import { exportExchange, importExchange } from "./exchange.js";
import { fingerprint } from "./source.js";
import { array, builder, num, parser, txt } from "./xml.js";
import { sparxXml, type ConnectorChoice } from "./sparx.js";
type Source = NonNullable<Model["source"]>;
export interface ImportResult {
  connectors?: ConnectorChoice[];
  format?: Source["format"] | "bluedolphin" | "json" | "migration";
  provenance?: { name?: string; modelId: string };
  selections?: { id: string; name: string }[];
  diagnostics?: { severity: string; message: string; objectId?: string }[];
  model: Model;
  summary: { elements: number; relationships: number; views: number };
  issues: string[];
}
export function importFile(input: Uint8Array | string): ImportResult {
  if (typeof input !== "string" && input[0] === 80 && input[1] === 75) {
    const model = readProjectArchive(extract(input));
    if (model)
      return {
        model,
        format: "migration",
        summary: {
          elements: model.elements.length,
          relationships: model.relationships.length,
          views: model.views.length,
        },
        issues: [
          "Atlas migration ZIP with original documents and current revisions.",
        ],
      };
  }
  const { xml, assets, archive } = unpack(input);
  if (new TextEncoder().encode(xml).length > MAX)
    throw Error("File exceeds the 20 MB limit.");
  const shapes = new Set<string>();
  const format = detect(xml, shapes);
  if (format === "uml") {
    const issues: string[] = [];
    return finishImport(readUml(xml, issues), {
      format,
      issues,
      assets,
      xml,
      archive,
    });
  }
  if (format === "sparx") {
    const issues: string[] = [];
    const connectors: ConnectorChoice[] = [];
    const model = sparxXml(parser.parse(xml).Package, issues, connectors);
    return {
      ...finishImport(model, { format, xml, archive, assets, issues }),
      connectors,
    };
  }
  if (format !== "exchange" && format !== "archi")
    throw Error("Expected an ArchiMate model.");
  const root = parser.parse(xml).model;
  const m = emptyModel(
    format === "exchange"
      ? txt(array(root.name)[0])
      : (root["@name"] ?? "Imported model"),
  );
  m.id = root["@identifier"] ?? root["@id"] ?? uid();
  m.views = [];
  const issues: string[] = [
    "Formal ArchiMate 3.2 language conformance has not been verified.",
  ];
  if (shapes.size)
    issues.push(
      "BlueDolphin shapes are editable. Unrecognized outlines use rectangles. Rotated shapes, icons and text placement are approximate.",
    );
  if (format === "exchange") importExchange(root, m, assets, shapes);
  else importArchi(root, m, assets);
  return finishImport(
    m,
    { format, xml, archive, assets, issues },
    shapes.size ? "bluedolphin" : format,
  );
}
export function finishImport(
  m: Model,
  source: Source,
  detected: ImportResult["format"] = source.format,
): ImportResult {
  const { format, xml, archive, assets, issues } = source;
  if (m.folders.length && !m.catalog) readFolders(m, format === "archi");
  const known = new Set<string>([
    ...Object.values(layers).flat(),
    ...relationshipTypes,
    ...extraTypes,
  ]);
  const unknown = [
    ...new Set(
      [...m.elements, ...m.relationships]
        .map((e) => e.type)
        .filter((t) => !known.has(t)),
    ),
  ];
  if (unknown.length)
    issues.push("Unsupported concept types: " + unknown.join(", "));
  if (!m.views.length) {
    issues.push("No diagrams found. Atlas will add an empty view.");
    m.views = emptyModel().views;
  }
  const bySource = new Map<string, Model["relationships"]>();
  const byElement = new Map(m.elements.map((e) => [e.id, e.type]));
  for (const r of m.relationships) {
    if (!bySource.has(r.source)) bySource.set(r.source, []);
    bySource.get(r.source)!.push(r);
  }
  for (const view of m.views)
    for (const child of view.nodes) {
      const parent = view.nodes.find((n) => n.id === child.parentId);
      if (!parent?.elementId || !child.elementId) continue;
      const candidates = [
        ...(bySource.get(child.elementId) ?? []),
        ...(bySource.get(parent.elementId) ?? []),
      ].filter(
        (r) =>
          (r.type === "Specialization"
            ? r.source === child.elementId && r.target === parent.elementId
            : r.source === parent.elementId && r.target === child.elementId) &&
          nestingTypes.includes(r.type) &&
          allowedRelationshipTypes(
            byElement.get(r.source) ?? "",
            byElement.get(r.target) ?? "",
          ).includes(r.type),
      );
      if (candidates.length === 1) {
        const r = candidates[0];
        child.nestingRelationshipId = r.id;
        if (
          !view.connections.some(
            (c) =>
              c.relationshipId === r.id &&
              c.source ===
                (r.type === "Specialization" ? child.id : parent.id) &&
              c.target === (r.type === "Specialization" ? parent.id : child.id),
          )
        )
          view.connections.push({
            id: uid(),
            relationshipId: r.id,
            source: r.type === "Specialization" ? child.id : parent.id,
            target: r.type === "Specialization" ? parent.id : child.id,
            bendpoints: [],
            style: {},
          });
      } else if (candidates.length > 1)
        issues.push(
          `Multiple relationships could describe nesting of ${child.id}; explicit connections are retained. Choose the meaning in the editor.`,
        );
    }
  // Imported geometry starts as manual intent and is never rerouted merely by opening a file.
  for (const v of m.views)
    for (const c of v.connections) {
      c.routing = {
        mode: "manual",
        style: "polyline",
        points: c.bendpoints.map((p, i) => ({ ...p, id: `imported-${i}` })),
      };
      const raw = c.raw as any;
      if (format === "exchange")
        for (const end of ["source", "target"] as const) {
          const p = raw?.[`${end}Attachment`],
            n = v.nodes.find((n) => n.id === c[end]);
          if (!p || !n) continue;
          const o = absolutePosition(v, n.id),
            x = num(p["@x"]) - o.x,
            y = num(p["@y"]) - o.y;
          const candidates = [
            { side: "left" as const, d: Math.abs(x), offset: y / n.height },
            {
              side: "right" as const,
              d: Math.abs(x - n.width),
              offset: y / n.height,
            },
            { side: "top" as const, d: Math.abs(y), offset: x / n.width },
            {
              side: "bottom" as const,
              d: Math.abs(y - n.height),
              offset: x / n.width,
            },
          ].sort((a, b) => a.d - b.d);
          const best = candidates[0],
            id = `attachment-${c.id}-${end}`;
          n.ports ??= [];
          n.ports.push({
            id,
            name: "Imported attachment",
            side: best.side,
            offset: Math.max(0, Math.min(1, best.offset)),
          });
          c.routing[end] = { mode: "port", portId: id };
        }
      c.routing.resolved = connectionPath(v, {
        ...c,
        routing: { ...c.routing, resolved: undefined },
      });
    }
  const unsupported =
    xml.match(/<(?:[\w-]+:)?(?:image|extension|connectionRouter|feature)\b/gi)
      ?.length ?? 0;
  if (xml || archive)
    issues.push(
      "The original source is retained. Export rebuilds supported content; unsupported extensions and some style details may be omitted.",
    );
  if (Object.keys(assets).length || unsupported)
    issues.push(
      "Image assets and unsupported content are retained in the project source; canvas placeholders may be shown.",
    );
  modelSchema.parse(m);
  const checks = diagnostics(m);
  const warnings = issues.map((message) => ({ severity: "warning", message }));
  issues.push(
    ...checks.map((d) => `${d.severity}: ${d.objectId}: ${d.message}`),
  );
  m.source = { ...source, baseline: fingerprint(m, source.format) };
  return {
    format: detected,
    provenance: { name: source.name, modelId: source.modelId ?? m.id },
    diagnostics: [...warnings, ...checks],
    model: m,
    summary: {
      elements: m.elements.length,
      relationships: m.relationships.length,
      views: m.views.length,
    },
    issues,
  };
}
export function exportFile(
  model: Model,
  format: "exchange" | "archi",
  acknowledgeLoss = false,
  viewIds?: string[],
): { xml: string; issues: string[] } {
  const omitted =
    model.references?.length || model.migrationReport?.length
      ? [
          "This format omits reference documents, their links and the migration report.",
        ]
      : [];
  for (const item of [model, ...model.elements, ...model.relationships]) {
    if (Object.values(item.properties).some((v) => typeof v !== "string"))
      omitted.push(item.id + ": typed properties are converted to text.");
  }
  if (
    model.models ||
    model.links ||
    model.resources ||
    model.extensions ||
    model.relationships.some((r) => r.endpoints?.length)
  )
    omitted.push(
      "This format omits project models, additional endpoints, links, extensions and resources.",
    );
  if (
    model.views.some((v) => v.notation && v.notation !== "archimate") ||
    model.elements.some((e) => extraTypes.has(e.type))
  ) {
    omitted.push(
      "Architecture exports omit UML and generic views. Use a migration ZIP to keep all notations.",
    );
    const views = model.views.filter(
      (v) => !v.notation || v.notation === "archimate",
    );
    if (!views.length)
      throw Error("Choose a supported export for this notation.");
    const excluded = new Set(
      model.elements.filter((e) => extraTypes.has(e.type)).map((e) => e.id),
    );
    const elements = model.elements.filter((e) => !excluded.has(e.id));
    const relationships = model.relationships.filter(
      (r) => !excluded.has(r.source) && !excluded.has(r.target),
    );
    const allowed = new Set(relationships.map((r) => r.id));
    model = {
      ...model,
      elements,
      relationships,
      folders: [],
      catalog: undefined,
      views: views.map((v) => ({
        ...v,
        nodes: v.nodes.filter((n) => !excluded.has(n.elementId ?? "")),
        connections: v.connections.filter(
          (c) => !c.relationshipId || allowed.has(c.relationshipId),
        ),
      })),
    };
  }
  if (
    model.catalog?.fields.length ||
    model.catalog?.filters.length ||
    model.catalog?.templates.length ||
    model.elements.some((e) => e.detailViewId)
  )
    omitted.push(
      "Use Editor JSON to retain field definitions, saved filters, template settings and detail view links.",
    );
  if (omitted.length && !acknowledgeLoss) throw Error(omitted[0]);
  if (
    model.source?.format === format &&
    !viewIds &&
    model.source.baseline === fingerprint(model)
  )
    return { xml: model.source.xml, issues: omitted };
  const issues = model.source
    ? [
        "Export rebuilds supported content. Recover the original source to retain unsupported extensions exactly.",
      ]
    : [];
  issues.push(...omitted);
  if (model.source && format !== model.source.format)
    issues.push(
      "Format conversion may omit folders, native styling and unsupported visual content.",
    );
  if (issues.length && !acknowledgeLoss)
    throw Error(
      "Review and acknowledge the compatibility report before exporting.",
    );
  if (
    model.views.some(
      (v) =>
        v.diagramTheme === "presentation" ||
        v.presentation?.enabled ||
        v.nodes.some(
          (n) =>
            n.imageData ||
            n.locked ||
            n.collapsed ||
            ["shape", "text", "viewReference"].includes(n.kind),
        ),
    )
  )
    issues.push(
      "XML retains supported concepts and diagrams; image data, locks, collapsed state, diagram themes, conditional presentation and some annotation appearance are not portable. Export JSON to retain all editor data.",
    );
  if (
    format === "archi" &&
    model.views.some((v) =>
      v.connections.some((c) => !v.nodes.some((n) => n.id === c.source)),
    )
  )
    issues.push(
      "Native Archi export omits visual connectors whose source is another connector. Exchange XML retains these references.",
    );
  if (issues.length && !acknowledgeLoss)
    throw Error(
      "Review and acknowledge the compatibility report before exporting.",
    );
  const m = structuredClone(model);
  if (format === "exchange")
    for (const r of m.relationships)
      if (r.type === "Association" && r.isDirected)
        r.properties["archimateai:isDirected"] = "true";
  if (viewIds) selectViews(m, viewIds);
  if (format === "exchange")
    for (const v of m.views) {
      const dx = -Math.min(
          0,
          ...v.nodes.map((n) => absolutePosition(v, n.id).x),
        ),
        dy = -Math.min(0, ...v.nodes.map((n) => absolutePosition(v, n.id).y));
      for (const n of v.nodes)
        if (!n.parentId) {
          n.x += dx;
          n.y += dy;
        }
      for (const c of v.connections)
        c.bendpoints = c.bendpoints.map((p) => ({
          x: Math.round(p.x + dx),
          y: Math.round(p.y + dy),
        }));
    }
  const root = format === "exchange" ? exportExchange(m) : exportArchi(m);
  return {
    xml:
      '<?xml version="1.0" encoding="UTF-8"?>\n' +
      builder.build({
        [format === "archi" ? "archimate:model" : "model"]: root,
      }),
    issues,
  };
}
export function exportZip(model: Model, acknowledgeLoss = false) {
  return pack(exportFile(model, "archi", acknowledgeLoss).xml, model);
}
