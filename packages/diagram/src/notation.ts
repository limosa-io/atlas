import { umlFigure } from "./uml.js";
import { decoration } from "./decorations.js";
import { wrapText, textFontSize } from "../../core/src/text-sizing.js";
export { wrapText } from "../../core/src/text-sizing.js";
import { humanize, layerColors, layerOf } from "../../core/src/model.js";

import { glyph, glyphPaths } from "./glyphs.js";
export { conceptIcons, symbolConcepts } from "./glyphs.js";

// Versioned notation data shared by the interactive and exported figures.
export const NOTATION_VERSION = "3.2";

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
// Tinted containers keep lines visible. Authored and conditional colors take
// precedence over the palette, and standalone symbols retain their canvas ink.
const presentationPalette: Record<string, [string, string, string, string]> = {
  // face, lettering, container, outline
  Business: ["#ffd16a", "#422d06", "#fff7e2", "#976208"],
  Application: ["#195795", "#ffffff", "#eaf3ff", "#144779"],
  Technology: ["#096952", "#ffffff", "#e4f6ed", "#095543"],
  Strategy: ["#ffad79", "#4b230e", "#fff1e8", "#a54812"],
  Motivation: ["#705198", "#ffffff", "#f4edfc", "#594079"],
  Implementation: ["#a73855", "#ffffff", "#fcecf0", "#862b45"],
  Other: ["#435974", "#ffffff", "#eef2f6", "#31455e"],
};
export function figureStyle(data: any) {
  const s = data.style ?? {};
  const layer = layerOf(data.concept ?? "");
  const presentation =
    data.diagramTheme === "presentation" &&
    data.kind === "element" &&
    !/Junction$/.test(data.concept) &&
    (data.container || s.notation !== "symbol");
  const [face, lettering, tint, outline] = presentationPalette[layer];
  const container = data.container || data.concept === "Grouping";
  const customFill = color(s.fillColor, "");
  const customText = color(s.fontColor ?? s.font?.color, "");
  const palette = presentation && !customFill && !customText;
  return {
    presentation,
    fill:
      customFill ||
      (palette
        ? container
          ? tint
          : face
        : data.kind === "note"
          ? "#fffcea"
          : data.kind === "group"
            ? "#f3f5f7"
            : layerColors[layer]),
    stroke: color(s.lineColor, palette ? outline : "#536477"),
    text:
      customText || (palette ? (container ? outline : lettering) : "#243443"),
    size: textFontSize(s),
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
export function figureSvg(data: any, width: number, height: number): string {
  const body = figureBody(data, width, height);
  if (data.kind !== "shape") return body;
  const angle = Number(data.style?.rotation) % 360 || 0;
  const opacity = Math.min(1, Math.max(0, Number(data.style?.opacity ?? 1)));
  return `<g transform="rotate(${angle} ${width / 2} ${height / 2})" opacity="${opacity}">${body}</g>`;
}
function figureBody(data: any, width: number, height: number) {
  const s = figureStyle(data),
    concept = data.concept ?? "",
    kind = data.kind ?? "element";
  const w = Math.max(1, width),
    h = Math.max(1, height);
  if (concept.startsWith("UML.")) return umlFigure(data, w, h);
  const junction = /^(And|Or)Junction$/.test(concept);
  if (junction)
    return `<circle cx="${w / 2}" cy="${h / 2}" r="${Math.max(1, Math.min(w, h) / 2 - 2)}" fill="${concept === "AndJunction" ? s.stroke : "#ffffff"}" stroke="${s.stroke}" stroke-width="${s.lineWidth}"/>`;
  const mark = kind === "element" ? glyph(concept) : undefined;
  const draw = (fill: string, strokeWidth: number, ink = s.stroke) =>
    mark
      ? `<g color="${ink}" fill="${fill}" stroke="${ink}" stroke-width="${strokeWidth}" stroke-linejoin="round" stroke-linecap="round">${glyphPaths(mark)}</g>`
      : "";
  if (data.style?.notation === "symbol" && mark && !data.container) {
    const lines = wrapText(
        data.label || "Untitled",
        Math.max(1, w - 16),
        s.size,
      ),
      textHeight = lines.length * s.size * 1.35;
    const iconHeight = Math.max(16, h - textHeight - 16),
      scale = Math.min(Math.max(1, w - 16) / 28, iconHeight / 24);
    // Only unstyled symbols follow the editor theme. Export uses the explicit
    // SVG presentation attributes and remains independent of the UI theme.
    const autoInk = !data.style?.lineColor && !data.style?.fillColor;
    const autoText = !data.style?.fontColor && !data.style?.font?.color;
    return `<g style="--symbol-fill:${s.fill}" class="${autoInk ? "symbol-default-ink" : ""}" transform="translate(${(w - 28 * scale) / 2},4) scale(${scale})">${draw(s.fill, Math.min(1.6, s.lineWidth / scale))}</g><text class="${autoText ? "symbol-default-label" : ""}" font-family="ui-sans-serif, system-ui, sans-serif" font-size="${s.size}" fill="${s.text}" text-anchor="middle">${lines.map((l, i) => `<tspan x="${w / 2}" y="${iconHeight + 16 + i * s.size * 1.35}">${escapeXml(l)}</tspan>`).join("")}</text>`;
  }
  const behavior =
    /Process|Function|Interaction|Service|Event|ValueStream|Capability|CourseOfAction/.test(
      concept,
    );
  const cut = Math.max(0, Math.min(8, (w - 2) / 3, (h - 2) / 3));
  const shape =
    data.shape === "ellipse"
      ? `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2 - 1}" ry="${h / 2 - 1}"`
      : layerOf(concept) === "Motivation"
        ? `<path d="M${1 + cut} 1H${w - 1 - cut}l${cut} ${cut}V${h - 1 - cut}l-${cut} ${cut}H${1 + cut}l-${cut} -${cut}V${1 + cut}Z"`
        : `<rect x="1" y="1" width="${w - 2}" height="${h - 2}" rx="${behavior ? 14 : 0}"`;
  const outline =
    kind === "shape" ? (decoration(data.shape, w, h) ?? shape) : shape;
  const border =
    kind === "text"
      ? ""
      : `${outline} fill="${s.fill}" stroke="${data.style?.border === "none" ? "none" : s.stroke}" stroke-width="${s.lineWidth}"${data.style?.border === "dashed" || kind === "group" || kind === "note" || concept === "Grouping" ? ' stroke-dasharray="5 3"' : ""}/>`;
  const iconY =
    s.presentation && !data.container ? Math.max(2, (h - 24) / 2) : 6;
  const icon = mark
    ? `<svg x="${w - 34}" y="${iconY}" width="28" height="24" viewBox="0 0 28 24">${draw("none", s.presentation ? 1.7 : 1.3, s.presentation ? s.text : s.stroke)}</svg>`
    : "";
  const image =
    kind === "image" &&
    /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(
      data.imageData ?? "",
    )
      ? `<image href="${data.imageData}" x="2" y="2" width="${w - 4}" height="${h - 4}" preserveAspectRatio="xMidYMid meet"/>`
      : "";
  if (image) return border + image;
  if (kind === "shape" && !data.label) return border;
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
      ? w / 2 - (s.presentation && icon ? 12 : 0)
      : s.align === "right"
        ? w - (icon ? 38 : 12)
        : 14;
  const anchor =
    s.align === "center" ? "middle" : s.align === "right" ? "end" : "start";
  return (
    border +
    (data.viewRef && kind === "element"
      ? `<path d="M5 14L14 5M6 5H14V13" fill="none" stroke="${s.presentation ? s.text : "#245c52"}" stroke-width="2"/>`
      : "") +
    icon +
    `<g font-family="ui-sans-serif, system-ui, sans-serif" fill="${s.text}" text-anchor="${anchor}"><text font-size="${s.size}" font-weight="${s.bold ? (s.presentation ? 700 : 600) : 400}">${lines.map((l, i) => `<tspan x="${x}" y="${top + s.size + i * lineHeight}">${escapeXml(l)}</tspan>`).join("")}</text>${typeLabel ? `<text x="${x}" y="${top + lines.length * lineHeight + 14}" font-size="10"${s.presentation ? ' opacity="0.88" font-weight="500"' : ""}>${escapeXml(typeLabel)}</text>` : ""}${kind === "viewReference" ? `<text x="${x}" y="${h - 10}" font-size="10">Open linked view</text>` : ""}</g>`
  );
}
