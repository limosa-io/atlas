import { propertyText } from "../../core/src/schemas.js";
import { exchangeFolders } from "./folders.js";
import {
  EXCHANGE_NAMESPACE,
  uid,
  type Element,
  type Model,
  type Occurrence,
  type View,
} from "../../core/src/model.js";
import { absolutePosition } from "../../core/src/nesting.js";
import { importContext } from "./import-context.js";
import { array, labels, num, textNodes, txt } from "./xml.js";
const blueShapes: Record<string, NonNullable<Occurrence["shape"]>> = {
  "Wide arrow": "arrow",
  "Thin-arrow": "arrow",
  Arrow: "arrow",
  Triangle: "triangle",
  QuarterCircle: "quarter circle",
  Roadsign: "chevron",
  WavingFlag: "flag",
  Square: "rounded",
  Heart: "heart",
  Minus: "minus",
  Laptop: "laptop",
  Euro: "euro",
  Woman: "person",
  Annotation: "callout",
  Factory: "factory",
  Transport: "truck",
  Person: "person",
  Mobile: "phone",
  Email: "mail",
  Message: "mail",
};
function exchangeStyle(style: Record<string, unknown>) {
  const result: Record<string, unknown> = {};
  for (const key of ["fillColor", "lineColor", "font", "@lineWidth"])
    if (style[key] != null) {
      const value = style[key];
      result[key] =
        typeof value === "string" && /^#[a-fA-F0-9]{6}$/.test(value)
          ? {
              "@r": parseInt(value.slice(1, 3), 16),
              "@g": parseInt(value.slice(3, 5), 16),
              "@b": parseInt(value.slice(5, 7), 16),
            }
          : value;
    }
  if (style.lineWidth)
    result["@lineWidth"] = Math.max(1, Math.round(Number(style.lineWidth)));
  if (style.fontSize || style.fontColor || style.bold !== undefined)
    result.font = {
      ...(typeof result.font === "object" ? result.font : {}),
      "@name": "sans-serif",
      "@size": Math.max(1, Math.round(Number(style.fontSize ?? 14) * 2) / 2),
      "@style": style.bold === false ? "plain" : "bold",
      color:
        typeof style.fontColor === "string" &&
        /^#[a-fA-F0-9]{6}$/.test(style.fontColor)
          ? {
              "@r": parseInt(style.fontColor.slice(1, 3), 16),
              "@g": parseInt(style.fontColor.slice(3, 5), 16),
              "@b": parseInt(style.fontColor.slice(5, 7), 16),
            }
          : undefined,
    };
  return Object.keys(result).length ? result : undefined;
}
export function importExchange(
  root: any,
  m: Model,
  assets: Record<string, string>,
  shapes = new Set<string>(),
) {
  const { common, properties } = importContext(root, "exchange");
  m.elements = array(root.elements?.element).map(common);
  m.relationships = array(root.relationships?.relationship).map((r) => ({
    ...common(r),
    source: r["@source"],
    target: r["@target"],
    accessType: r["@accessType"],
    isDirected: properties(r)["archimateai:isDirected"] === "true",
    influenceStrength: r["@modifier"],
  }));
  m.properties = properties(root);
  m.folders = array(root.organizations?.item);
  for (const source of array(root.views?.diagrams?.view)) {
    const v: View = {
      id: source["@identifier"] ?? uid(),
      labels: labels(source.name),
      documentation: labels(source.documentation),
      viewpoint: source["@viewpoint"] ?? "",
      nodes: [],
      connections: [],
    };
    const walk = (nodes: any, parentId?: string) => {
      for (const n of array(nodes)) {
        const id = n["@identifier"] ?? uid();
        const shape = shapes.has(id) && !n["@elementRef"];
        const style = n.style ?? {};
        if (shape) {
          style.rotation = num(n["@angle"]);
          const [x, y] = String(n["@alignment"] ?? "0.5 0.5")
            .split(" ")
            .map(Number);
          style.textAlign = x === 0 ? "left" : x === 1 ? "right" : "center";
          style.verticalAlign = y === 0 ? "top" : y === 1 ? "bottom" : "middle";
        }
        if (shape || (shapes.size && n["@type"] === "Label")) {
          if (style.font?.["@size"])
            style.fontSize = num(style.font["@size"], 14);
          const color = style.font?.color;
          if (color)
            style.fontColor =
              "#" +
              ["r", "g", "b"]
                .map((k) =>
                  num(color["@" + k])
                    .toString(16)
                    .padStart(2, "0"),
                )
                .join("");
        }
        v.nodes.push({
          shape: shape
            ? /_(Circle|Ellipse|Oval)$/i.test(n["@nameinternal"])
              ? "ellipse"
              : (blueShapes[
                  String(n["@nameinternal"]).replace(/^BD_shapes_av_/, "")
                ] ?? "rectangle")
            : undefined,
          id,
          elementId: n["@elementRef"],
          kind:
            n.viewRef && !n["@elementRef"]
              ? "viewReference"
              : shapes.size && n["@type"] === "Label"
                ? "text"
                : shape
                  ? "shape"
                  : n["@elementRef"]
                    ? "element"
                    : n["@type"] === "Container"
                      ? "group"
                      : "note",
          label: txt(n.label),
          viewRef: array(n.viewRef)[0]?.["@ref"],
          parentId,
          x: num(n["@x"]) - (parentId ? absolutePosition(v, parentId).x : 0),
          y: num(n["@y"]) - (parentId ? absolutePosition(v, parentId).y : 0),
          width: num(n["@w"], 160),
          height: num(n["@h"], 70),
          style,
          raw: n,
        });
        walk(n.node, id);
      }
    };
    walk(source.node);
    v.connections = array(source.connection).map((c) => ({
      id: c["@identifier"] ?? uid(),
      relationshipId: c["@relationshipRef"],
      kind: c["@relationshipRef"] ? "relationship" : "annotation",
      label: txt(c.label),
      source: c["@source"],
      target: c["@target"],
      bendpoints: array(c.bendpoint).map((p) => ({
        x: num(p["@x"]),
        y: num(p["@y"]),
      })),
      style: c.style ?? {},
      raw: c,
    }));
    m.views.push(v);
  }
}
export function exportExchange(m: Model) {
  let root: any;
  const propNames = [
    ...new Set(
      [m, ...m.elements, ...m.relationships].flatMap((e) =>
        Object.keys(e.properties),
      ),
    ),
  ];
  const props = (o: { properties: Model["properties"] }) =>
    Object.keys(o.properties).length
      ? {
          property: Object.entries(o.properties).map(([key, value]) => ({
            "@propertyDefinitionRef": `prop-${propNames.indexOf(key)}`,
            value: { "#text": propertyText(value) },
          })),
        }
      : undefined;
  const common = (e: Element) => ({
    "@identifier": e.id,
    "@xsi:type": e.type,
    name: textNodes(e.labels),
    documentation: textNodes(e.documentation),
    properties: props(e),
  });
  const node = (n: Occurrence, v: View): any => ({
    "@identifier": n.id,
    "@xsi:type":
      n.kind === "element"
        ? "Element"
        : n.kind === "group" || v.nodes.some((child) => child.parentId === n.id)
          ? "Container"
          : "Label",
    "@elementRef": n.elementId,
    "@x": Math.round(absolutePosition(v, n.id).x),
    "@y": Math.round(absolutePosition(v, n.id).y),
    "@w": Math.round(n.width),
    "@h": Math.round(n.height),
    label: n.label,
    viewRef: n.viewRef ? { "@ref": n.viewRef } : undefined,
    style: exchangeStyle(n.style),
    node: v.nodes.filter((c) => c.parentId === n.id).map((c) => node(c, v)),
  });
  const folders = exchangeFolders(m);
  root = {
    "@xmlns": EXCHANGE_NAMESPACE,
    "@xmlns:xsi": "http://www.w3.org/2001/XMLSchema-instance",
    "@identifier": m.id,
    name: { "@xml:lang": "en", "#text": m.name },
    properties: props(m),
    elements: m.elements.length
      ? { element: m.elements.map(common) }
      : undefined,
    relationships: m.relationships.length
      ? {
          relationship: m.relationships.map((r) => ({
            ...common(r),
            "@source": r.source,
            "@target": r.target,
            "@accessType": r.type === "Access" ? r.accessType : undefined,

            "@modifier":
              r.type === "Influence" ? r.influenceStrength : undefined,
          })),
        }
      : undefined,
    organizations: folders.length ? { item: folders } : undefined,
    propertyDefinitions: propNames.length
      ? {
          propertyDefinition: propNames.map((name, i) => ({
            "@identifier": `prop-${i}`,
            "@type": "string",
            name,
          })),
        }
      : undefined,
    views: {
      diagrams: {
        view: m.views.map((v) => ({
          "@identifier": v.id,
          "@xsi:type": "Diagram",
          "@viewpoint": v.viewpoint || undefined,
          name: textNodes(v.labels),
          documentation: textNodes(v.documentation),
          node: v.nodes.filter((n) => !n.parentId).map((n) => node(n, v)),
          connection: v.connections.map((c) => ({
            "@identifier": c.id,
            "@xsi:type": c.kind === "annotation" ? "Line" : "Relationship",
            label: c.label,
            "@relationshipRef": c.relationshipId,
            "@source": c.source,
            "@target": c.target,
            sourceAttachment: c.routing?.resolved?.length
              ? {
                  "@x": Math.round(c.routing.resolved[0].x),
                  "@y": Math.round(c.routing.resolved[0].y),
                }
              : undefined,
            bendpoint: c.bendpoints.map((p) => ({
              "@x": Math.round(p.x),
              "@y": Math.round(p.y),
            })),
            targetAttachment: c.routing?.resolved?.length
              ? {
                  "@x": Math.round(c.routing.resolved.at(-1)!.x),
                  "@y": Math.round(c.routing.resolved.at(-1)!.y),
                }
              : undefined,
          })),
        })),
      },
    },
  };
  return root;
}
