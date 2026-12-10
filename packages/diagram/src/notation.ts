import { humanize, layerColors, layerOf } from "../../core/src/model.js";

// Versioned notation data shared by the interactive and exported figures.
export const NOTATION_VERSION = "3.2";
export const symbolConcepts = [
  "BusinessActor",
  "BusinessRole",
  "ApplicationComponent",
  "Node",
  "Device",
  "Artifact",
];
const box = "M3 3H25V21H3Z";
const process = "M3 8H17V3L26 12L17 21V16H3Z";
const fn = "M4 20V4H24V20M4 10H24";
const service = "M8 5H20A7 7 0 0 1 20 19H8A7 7 0 0 1 8 5Z";
const event = "M3 4H21L27 12L21 20H3L9 12Z";
const interaction = "M3 5H13V19H3ZM15 5H25V19H15Z";
const collaboration =
  "M11 3A9 9 0 1 0 11 21A9 9 0 1 0 11 3M17 3A9 9 0 1 0 17 21A9 9 0 1 0 17 3";
const iface = "M14 3A6 6 0 1 0 14 15A6 6 0 1 0 14 3M14 15V23";
const object = "M3 3H25V21H3ZM3 8H25";
const cube = "M3 8L9 3H25V17L19 22H3ZM3 8H19V22M19 8L25 3";
export const conceptIcons: Record<string, string> = {
  Resource: box + "M7 7H21V17H7Z",
  Capability: "M3 5H25V19H3ZM8 5V19M20 5V19",
  ValueStream: "M3 4H20L27 12L20 20H3L10 12Z",
  CourseOfAction: "M3 20L13 4H25L15 20ZM5 15H20",
  BusinessActor:
    "M14 2A3 3 0 1 0 14 8A3 3 0 1 0 14 2M14 8V16M6 11H22M14 16L7 23M14 16L21 23",
  BusinessRole: "M7 3H21A4 4 0 0 1 21 21H7A4 4 0 0 1 7 3ZM7 3A4 4 0 0 1 7 21",
  BusinessCollaboration: collaboration,
  BusinessInterface: iface,
  BusinessProcess: process,
  BusinessFunction: fn,
  BusinessInteraction: interaction,
  BusinessEvent: event,
  BusinessService: service,
  BusinessObject: object,
  Contract: object + "M8 12H20M8 16H17",
  Product: box + "M3 8H14V3",
  Representation: "M3 3H25V18Q20 24 14 18Q8 13 3 19Z",
  ApplicationComponent: "M8 3H25V21H8ZM3 7H13V11H3ZM3 14H13V18H3Z",
  ApplicationCollaboration: collaboration,
  ApplicationInterface: iface,
  ApplicationFunction: fn,
  ApplicationProcess: process,
  ApplicationInteraction: interaction,
  ApplicationEvent: event,
  ApplicationService: service,
  DataObject: object,
  Node: cube,
  Device: "M3 3H25V18H3ZM8 22H20M14 18V22",
  SystemSoftware:
    "M7 3H21A4 4 0 0 1 21 21H7A4 4 0 0 1 7 3ZM7 3A4 4 0 0 1 7 21M7 8H21",
  TechnologyCollaboration: collaboration,
  TechnologyInterface: iface,
  TechnologyFunction: fn,
  TechnologyProcess: process,
  TechnologyInteraction: interaction,
  TechnologyEvent: event,
  TechnologyService: service,
  Path: "M2 12H26M7 7L2 12L7 17M21 7L26 12L21 17",
  CommunicationNetwork: "M14 3L3 20H25ZM8 12H20M14 3V20",
  Artifact: "M5 2H18L24 8V22H5ZM18 2V8H24",
  Equipment: "M3 20V10H8V4H19V10H25V20ZM8 10H19M8 15H19",
  Facility: "M3 21V9L14 2L25 9V21ZM11 21V14H17V21",
  DistributionNetwork:
    "M3 3H9V9H3ZM19 15H25V21H19ZM3 15H9V21H3ZM6 9V15M9 6H22V15M9 18H19",
  Material: "M3 5H25V19H3ZM3 5L25 19M25 5L3 19",
  Stakeholder: "M4 21V15Q14 9 24 15V21ZM14 2A5 5 0 1 0 14 12A5 5 0 1 0 14 2",
  Driver: "M3 12A11 9 0 1 0 25 12A11 9 0 1 0 3 12M14 5V12L21 16",
  Assessment: "M4 5H24V19H4ZM9 8V16M19 8V16M9 12H19",
  Goal: "M3 12A11 9 0 1 0 25 12A11 9 0 1 0 3 12M8 12A6 5 0 1 0 20 12A6 5 0 1 0 8 12",
  Outcome: "M3 12A11 9 0 1 0 25 12A11 9 0 1 0 3 12M8 12L12 16L21 7",
  Principle: "M5 3H23V21H5ZM10 7V17M18 7V17M10 12H18",
  Requirement: "M3 5H25V19H3ZM8 12H20M14 7V17",
  Constraint: "M3 5H25V19H3ZM8 12H20",
  Meaning: "M3 7Q5 1 11 5Q17 0 23 5Q29 9 23 14Q26 23 17 20Q9 25 5 19Q0 16 3 7Z",
  Value: "M3 12A11 8 0 1 0 25 12A11 8 0 1 0 3 12",
  WorkPackage: box + "M7 3V8H21V3",
  Deliverable: box + "M8 4V20M3 9H25",
  ImplementationEvent: event,
  Plateau: "M3 9L10 3H25L18 9ZM3 9V15L18 21L25 15V3M18 9V21",
  Gap: "M3 4H11V20H3M25 4H17V20H25M11 12H17",
  Grouping: "M3 21V3H15L19 7H25V21Z",
  Location:
    "M14 23L5 12A10 10 0 1 1 23 12ZM14 4A4 4 0 1 0 14 12A4 4 0 1 0 14 4",
  AndJunction: "M14 3A9 9 0 1 0 14 21A9 9 0 1 0 14 3",
  OrJunction: "M14 3A9 9 0 1 0 14 21A9 9 0 1 0 14 3",
};
export const escapeXml = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&apos;",
      })[c]!,
  );
export function color(value: unknown, fallback: string): string {
  if (typeof value === "string" && /^#[\da-f]{6}$/i.test(value)) return value;
  if (value && typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (["@r", "@g", "@b"].every((k) => Number.isFinite(Number(v[k]))))
      return (
        "#" +
        ["@r", "@g", "@b"]
          .map((k) =>
            Math.max(0, Math.min(255, Number(v[k])))
              .toString(16)
              .padStart(2, "0"),
          )
          .join("")
      );
  }
  return fallback;
}
export function figureStyle(data: any) {
  const s = data.style ?? {};
  return {
    fill: color(
      s.fillColor,
      data.kind === "note"
        ? "#fffcea"
        : data.kind === "group"
          ? "#f3f5f7"
          : layerColors[layerOf(data.concept ?? "")],
    ),
    stroke: color(s.lineColor, "#536477"),
    text: color(s.fontColor ?? s.font?.color, "#243443"),
    size: Math.max(
      8,
      Math.min(48, Number(s.fontSize ?? s.font?.["@size"]) || 14),
    ),
    lineWidth: Math.max(
      0.5,
      Math.min(8, Number(s.lineWidth ?? s["@lineWidth"]) || 1.4),
    ),
    bold:
      s.bold !== undefined
        ? s.bold !== false
        : s.font?.["@style"]
          ? String(s.font["@style"]).includes("bold")
          : true,
    align: ["left", "center", "right"].includes(s.textAlign)
      ? s.textAlign
      : "left",
    vertical: ["top", "middle", "bottom"].includes(s.verticalAlign)
      ? s.verticalAlign
      : "middle",
  };
}
export function wrapText(text: string, width: number, size: number): string[] {
  const max = Math.max(1, Math.floor(width / (size * 0.6)));
  return text.split("\n").flatMap((line) => {
    const result: string[] = [];
    let current = "";
    for (const word of line.split(/\s+/)) {
      if (current && current.length + word.length + 1 > max) {
        result.push(current);
        current = "";
      }
      let rest = word;
      while (rest.length > max) {
        result.push(rest.slice(0, max));
        rest = rest.slice(max);
      }
      current += (current ? " " : "") + rest;
    }
    result.push(current);
    return result;
  });
}
export function figureSvg(data: any, width: number, height: number): string {
  const s = figureStyle(data),
    concept = data.concept ?? "",
    kind = data.kind ?? "element";
  const w = Math.max(1, width),
    h = Math.max(1, height);
  const junction = /^(And|Or)Junction$/.test(concept);
  if (junction)
    return `<circle cx="${w / 2}" cy="${h / 2}" r="${Math.max(1, Math.min(w, h) / 2 - 2)}" fill="${concept === "AndJunction" ? s.stroke : "#ffffff"}" stroke="${s.stroke}" stroke-width="${s.lineWidth}"/>`;
  if (
    data.style?.notation === "symbol" &&
    symbolConcepts.includes(concept) &&
    !data.container
  ) {
    const lines = wrapText(data.label || "Untitled", w - 16, s.size),
      textHeight = lines.length * s.size * 1.35;
    const iconHeight = Math.max(16, h - textHeight - 12),
      scale = Math.min((w - 16) / 28, iconHeight / 24);
    return `<path d="${conceptIcons[concept]}" transform="translate(${(w - 28 * scale) / 2},4) scale(${scale})" fill="${s.fill}" stroke="${s.stroke}" stroke-width="${s.lineWidth / scale}"/><text font-family="ui-sans-serif, system-ui, sans-serif" font-size="${s.size}" fill="${s.text}" text-anchor="middle">${lines.map((l, i) => `<tspan x="${w / 2}" y="${iconHeight + 12 + i * s.size * 1.35}">${escapeXml(l)}</tspan>`).join("")}</text>`;
  }
  const behavior = /Process|Function|Interaction|Service|ValueStream/.test(
    concept,
  );
  const textOnly = kind === "text";
  const shape =
    data.shape === "ellipse"
      ? `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2 - 1}" ry="${h / 2 - 1}"`
      : `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${behavior ? 14 : 0}"`;
  const border = textOnly
    ? ""
    : `${shape} fill="${s.fill}" stroke="${s.stroke}" stroke-width="${s.lineWidth}"${kind === "group" || kind === "note" ? ' stroke-dasharray="5 3"' : ""}/>`;
  const icon =
    kind === "element" && conceptIcons[concept]
      ? `<svg x="${w - 34}" y="6" width="28" height="24" viewBox="0 0 28 24"><path d="${conceptIcons[concept]}" fill="none" stroke="${s.stroke}" stroke-width="1.3"/></svg>`
      : "";
  const image =
    kind === "image" &&
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(
      data.imageData ?? "",
    )
      ? `<image href="${data.imageData}" x="2" y="2" width="${w - 4}" height="${h - 4}" preserveAspectRatio="xMidYMid meet"/>`
      : "";
  if (image) return border + image;
  const lines = wrapText(
    data.label || "Untitled",
    Math.max(10, w - (icon ? 50 : 24)),
    s.size,
  );
  const typeLabel =
    kind === "element" && data.style?.showType !== false
      ? humanize(concept)
      : "";
  const lineHeight = s.size * 1.35,
    block = lines.length * lineHeight + (typeLabel ? 18 : 0);
  const top =
    data.container || kind === "group" || s.vertical === "top"
      ? 16
      : s.vertical === "bottom"
        ? Math.max(16, h - block - 10)
        : Math.max(16, (h - block) / 2 + 4);
  const x =
    s.align === "center"
      ? w / 2
      : s.align === "right"
        ? w - (icon ? 38 : 12)
        : 14;
  const anchor =
    s.align === "center" ? "middle" : s.align === "right" ? "end" : "start";
  return (
    border +
    icon +
    `<g font-family="ui-sans-serif, system-ui, sans-serif" fill="${s.text}" text-anchor="${anchor}"><text font-size="${s.size}" font-weight="${s.bold ? 600 : 400}">${lines.map((l, i) => `<tspan x="${x}" y="${top + s.size + i * lineHeight}">${escapeXml(l)}</tspan>`).join("")}</text>${typeLabel ? `<text x="${x}" y="${top + lines.length * lineHeight + 14}" font-size="10">${escapeXml(typeLabel)}</text>` : ""}${kind === "viewReference" ? `<text x="${x}" y="${h - 10}" font-size="10">Open linked view</text>` : ""}</g>`
  );
}
