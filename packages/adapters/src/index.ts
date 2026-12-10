import { XMLValidator } from "fast-xml-parser";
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
import { MAX, pack, unpack } from "./archive.js";
import { exportExchange, importExchange } from "./exchange.js";
import { fingerprint } from "./source.js";
import { array, builder, num, parser, txt } from "./xml.js";
export interface ImportResult {
  model: Model;
  summary: { elements: number; relationships: number; views: number };
  issues: string[];
}
export function importFile(input: Uint8Array | string): ImportResult {
  const { xml, assets } = unpack(input);
  if (new TextEncoder().encode(xml).length > MAX)
    throw Error("File exceeds the 20 MB limit.");
  if (/<!DOCTYPE|<!ENTITY/i.test(xml))
    throw Error(
      "XML declarations with external entities or document types are not supported.",
    );
  if (XMLValidator.validate(xml) !== true)
    throw Error("The XML is malformed. Check the original file and try again.");
  const root = parser.parse(xml).model;
  if (!root) throw Error("No ArchiMate model was found.");
  const format = root["@identifier"] ? "exchange" : "archi";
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
  if (format === "exchange") importExchange(root, m, assets);
  else importArchi(root, m, assets);
  if (!m.views.length) m.views = emptyModel().views;
  for (const view of m.views)
    for (const child of view.nodes) {
      const parent = view.nodes.find((n) => n.id === child.parentId);
      if (!parent?.elementId || !child.elementId) continue;
      const candidates = m.relationships.filter(
        (r) =>
          (r.type === "Specialization"
            ? r.source === child.elementId && r.target === parent.elementId
            : r.source === parent.elementId && r.target === child.elementId) &&
          nestingTypes.includes(r.type) &&
          allowedRelationshipTypes(
            m.elements.find((e) => e.id === r.source)?.type ?? "",
            m.elements.find((e) => e.id === r.target)?.type ?? "",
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
  issues.push(
    "The original source is retained. Export rebuilds supported content; unsupported extensions and some style details may be omitted.",
  );
  if (Object.keys(assets).length || unsupported)
    issues.push(
      "Image assets and unsupported content are retained in the project source; canvas placeholders may be shown.",
    );
  modelSchema.parse(m);
  issues.push(
    ...diagnostics(m).map((d) => `${d.severity}: ${d.objectId}: ${d.message}`),
  );
  m.source = { format, xml, assets, issues, baseline: fingerprint(m) };
  return {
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
  if (
    model.source?.format === format &&
    !viewIds &&
    model.source.baseline === fingerprint(model)
  )
    return { xml: model.source.xml, issues: [] };
  const issues = model.source
    ? [
        "Export rebuilds supported content. Recover the original source to retain unsupported extensions exactly.",
      ]
    : [];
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
      "XML retains supported concepts and diagrams; image data, locks, collapsed state, conditional presentation and some annotation appearance are not portable. Export JSON to retain all editor data.",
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
  if (viewIds) {
    m.views = m.views.filter((v) => viewIds.includes(v.id));
    const ids = new Set(
      m.views.flatMap((v) => v.nodes.map((n) => n.elementId)),
    );
    m.elements = m.elements.filter((e) => ids.has(e.id));
    m.relationships = m.relationships.filter(
      (r) => ids.has(r.source) && ids.has(r.target),
    );
  }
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
