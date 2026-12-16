import { propertyText } from "../../core/src/schemas.js";
import { archiFolders } from "./folders.js";
import {
  label,
  layerOf,
  uid,
  type Element,
  type Model,
  type Occurrence,
  type View,
} from "../../core/src/model.js";
import { absolutePosition } from "../../core/src/nesting.js";
import { importContext } from "./import-context.js";
import { array, labels, num, txt } from "./xml.js";
function nativeStyle(o: any) {
  const font = o["@font"]?.split("|");
  return {
    fillColor: o["@fillColor"],
    fontColor: o["@fontColor"],
    lineColor: o["@lineColor"],
    lineWidth: o["@lineWidth"] ? num(o["@lineWidth"], 1) : undefined,
    fontSize: font?.[2] ? num(font[2], 14) : undefined,
    bold: font?.[3] ? Boolean(Number(font[3]) & 1) : undefined,
  };
}
function writeStyle(style: Record<string, unknown>) {
  return Object.fromEntries(
    ["fillColor", "lineColor", "fontColor", "lineWidth"]
      .filter(
        (k) => typeof style[k] === "string" || typeof style[k] === "number",
      )
      .map((k) => ["@" + k, style[k]]),
  );
}
export function importArchi(
  root: any,
  m: Model,
  assets: Record<string, string>,
) {
  const { common, properties } = importContext(root, "archi");
  const walkFolders = (folders: any) => {
    for (const f of array(folders)) {
      for (const e of array(f.element)) {
        const type = (e["@type"] ?? "").replace(/^archimate:/, "");
        if (type === "ArchimateDiagramModel" || type === "SketchModel") {
          const v: View = {
            id: e["@id"],
            labels: { en: e["@name"] ?? "View" },
            documentation: labels(e.documentation),
            viewpoint: e["@viewpoint"] ?? "",
            nodes: [],
            connections: [],
            raw: e,
          };
          const walk = (children: any, parentId?: string) => {
            for (const n of array(children)) {
              const id = n["@id"];
              const b = n.bounds ?? {};
              const path = n["@imagePath"];
              const data =
                path && (assets[path] ?? assets[path.replace(/^\//, "")]);
              const mime = /\.jpe?g$/i.test(path)
                ? "jpeg"
                : /\.webp$/i.test(path)
                  ? "webp"
                  : "png";
              v.nodes.push({
                id,
                elementId: n["@archimateElement"],
                kind: n["@archimateElement"]
                  ? "element"
                  : n["@type"]?.includes("Group")
                    ? "group"
                    : "note",
                label:
                  n["@name"] ??
                  (path && !data
                    ? "Image placeholder: " + n["@imagePath"]
                    : txt(n.content)),
                parentId,
                x: num(b["@x"]),
                y: num(b["@y"]),
                width: num(b["@width"], 160),
                height: num(b["@height"], 70),
                style: nativeStyle(n),
                imageData:
                  data && data.length <= 14000000
                    ? `data:image/${mime};base64,${data}`
                    : undefined,
                raw: n,
              });
              for (const c of array(n.sourceConnection))
                v.connections.push({
                  id: c["@id"],
                  relationshipId: c["@archimateRelationship"],
                  kind: c["@archimateRelationship"]
                    ? "relationship"
                    : "annotation",
                  label: c["@name"],
                  source: c["@source"] ?? id,
                  target: c["@target"],
                  bendpoints: array(c.bendpoint).map((p) => ({
                    x: num(p["@startX"]),
                    y: num(p["@startY"]),
                  })),
                  style: nativeStyle(c),
                  raw: c,
                });
              walk(n.child, id);
            }
          };
          walk(e.child);
          for (const n of v.nodes)
            if (n.imageData && !n.elementId) n.kind = "image";
          // Archi stores a pair of offsets from source/target centres, weighted by bend index.
          for (const c of v.connections) {
            const a = v.nodes.find((n) => n.id === c.source),
              b = v.nodes.find((n) => n.id === c.target);
            if (!a || !b) continue;
            const ap = absolutePosition(v, a.id),
              bp = absolutePosition(v, b.id);
            const raw = array((c.raw as any)?.bendpoint);
            c.bendpoints = raw.map((p: any, i: number) => {
              const w = (i + 1) / (raw.length + 1);
              return {
                x: Math.round(
                  (ap.x + Math.floor((a?.width ?? 0) / 2) + num(p["@startX"])) *
                    (1 - w) +
                    (bp.x + Math.floor((b?.width ?? 0) / 2) + num(p["@endX"])) *
                      w,
                ),
                y: Math.round(
                  (ap.y +
                    Math.floor((a?.height ?? 0) / 2) +
                    num(p["@startY"])) *
                    (1 - w) +
                    (bp.y +
                      Math.floor((b?.height ?? 0) / 2) +
                      num(p["@endY"])) *
                      w,
                ),
              };
            });
          }
          m.views.push(v);
        } else if (type.endsWith("Relationship"))
          m.relationships.push({
            ...common(e),
            type: type.replace(/Relationship$/, ""),
            source: e["@source"],
            target: e["@target"],
            isDirected: e["@directed"] === "true" || e["@directed"] === true,
            influenceStrength: e["@strength"],
            accessType:
              type === "AccessRelationship"
                ? ({
                    "0": "Write",
                    "1": "Read",
                    "2": "Access",
                    "3": "ReadWrite",
                  }[e["@accessType"] as string] ?? "Write")
                : undefined,
          });
        else m.elements.push(common(e));
      }
      walkFolders(f.folder);
    }
  };
  walkFolders(root.folder);
  m.folders = array(root.folder);
  m.properties = properties(root);
}
export function exportArchi(m: Model) {
  let root: any;
  const prop = (e: { properties: Model["properties"] }) =>
    Object.entries(e.properties).map(([key, value]) => ({
      "@key": key,
      "@value": propertyText(value),
    }));
  const nativeRaw = (raw: unknown): Record<string, any> => {
    if (m.source?.format !== "archi" || !raw || typeof raw !== "object")
      return {};
    const result = { ...(raw as Record<string, any>) };
    delete result["@type"];
    return result;
  };
  const base = (e: Element) => ({
    ...nativeRaw(e.raw),
    "@xsi:type": `archimate:${e.type}`,
    "@id": e.id,
    "@name": label(e),
    documentation: Object.values(e.documentation).join("\n"),
    property: prop(e),
  });
  const node = (n: Occurrence, v: View): any => ({
    ...nativeRaw(n.raw),
    "@xsi:type":
      n.kind === "image"
        ? "archimate:DiagramModelImage"
        : n.kind === "element"
          ? "archimate:DiagramObject"
          : n.kind === "group"
            ? "archimate:Group"
            : "archimate:Note",
    "@id": n.id,
    "@archimateElement": n.elementId,
    "@name": n.label,
    content: n.kind === "note" ? n.label : undefined,
    "@targetConnections":
      v.connections
        .filter((c) => c.target === n.id)
        .map((c) => c.id)
        .join(" ") || undefined,
    ...writeStyle(n.style),
    bounds: { "@x": n.x, "@y": n.y, "@width": n.width, "@height": n.height },
    child: v.nodes.filter((c) => c.parentId === n.id).map((c) => node(c, v)),
    sourceConnection: v.connections
      .filter((c) => c.source === n.id)
      .map((c) => ({
        ...nativeRaw(c.raw),
        "@xsi:type":
          c.kind === "annotation"
            ? "archimate:DiagramModelConnection"
            : "archimate:Connection",
        ...writeStyle(c.style),
        "@name": c.label,
        "@id": c.id,
        "@archimateRelationship": c.relationshipId,
        "@source": c.source,
        "@target": c.target,
        bendpoint: c.bendpoints.map((p) => {
          const a = v.nodes.find((n) => n.id === c.source)!,
            b = v.nodes.find((n) => n.id === c.target)!;
          const ap = absolutePosition(v, c.source),
            bp = absolutePosition(v, c.target);
          return {
            "@startX": Math.round(p.x - ap.x - Math.floor((a?.width ?? 0) / 2)),
            "@startY": Math.round(
              p.y - ap.y - Math.floor((a?.height ?? 0) / 2),
            ),
            "@endX": Math.round(p.x - bp.x - Math.floor((b?.width ?? 0) / 2)),
            "@endY": Math.round(p.y - bp.y - Math.floor((b?.height ?? 0) / 2)),
          };
        }),
      })),
  });
  const folderType = (e: Element) =>
    layerOf(e.type) === "Implementation"
      ? "implementation_migration"
      : layerOf(e.type).toLowerCase();
  root = {
    "@xmlns:xsi": "http://www.w3.org/2001/XMLSchema-instance",
    "@xmlns:archimate": "http://www.archimatetool.com/archimate",
    "@name": m.name,
    "@id": m.id,
    "@version": "5.0.0",
    property: prop(m),
    folder: [
      ...[...new Set(m.elements.map(folderType))].map((type) => ({
        "@name":
          type === "implementation_migration"
            ? "Implementation & Migration"
            : type[0].toUpperCase() + type.slice(1),
        "@id": `${m.id}-${type}`,
        "@type": type,
        element: m.elements.filter((e) => folderType(e) === type).map(base),
      })),
      {
        "@name": "Relations",
        "@id": `${m.id}-relationships`,
        "@type": "relations",
        element: m.relationships.map((r) => ({
          ...base(r),
          "@xsi:type": `archimate:${r.type}Relationship`,
          "@source": r.source,
          "@target": r.target,
          "@directed": r.type === "Association" ? r.isDirected : undefined,
          "@strength": r.type === "Influence" ? r.influenceStrength : undefined,
          "@accessType":
            r.type === "Access"
              ? ({ Write: "0", Read: "1", Access: "2", ReadWrite: "3" }[
                  r.accessType ?? "Access"
                ] ?? "2")
              : undefined,
        })),
      },
      {
        "@name": "Views",
        "@id": `${m.id}-views`,
        "@type": "diagrams",
        element: m.views.map((v) => ({
          ...nativeRaw(v.raw),
          "@xsi:type": "archimate:ArchimateDiagramModel",
          "@id": v.id,
          "@name": label(v),
          "@viewpoint": v.viewpoint,
          documentation: Object.values(v.documentation).join("\n"),
          child: v.nodes.filter((n) => !n.parentId).map((n) => node(n, v)),
        })),
      },
    ],
  };
  const folders = archiFolders(m);
  if (folders.length) {
    const replacements = new Map<string, any>(
      root.folder.flatMap((f: any) => f.element).map((e: any) => [e["@id"], e]),
    );
    const assigned = new Set<string>();
    const preserve = (folders: any[]): any[] =>
      folders.map((f) => ({
        ...f,
        element: array(f.element).flatMap((e) => {
          const replacement = replacements.get(e["@id"]);
          if (!replacement) return [];
          assigned.add(e["@id"]);
          return [replacement];
        }),
        folder: preserve(array(f.folder)),
      }));
    const preserved = preserve(folders);
    for (const folder of root.folder) {
      const additions = folder.element.filter(
        (e: any) => !assigned.has(e["@id"]),
      );
      if (additions.length) {
        const destination = preserved.find(
          (f) => f["@type"] === folder["@type"],
        );
        if (destination) destination.element.push(...additions);
        else preserved.push({ ...folder, "@id": uid(), element: additions });
      }
    }
    root.folder = preserved;
  }
  return root;
}
