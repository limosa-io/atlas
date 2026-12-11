import { humanize, label } from "./schemas.js";
import type { Model, Occurrence } from "./schemas.js";

export function textFontSize(style: Record<string, any>) {
  return Math.max(
    8,
    Math.min(48, Number(style.fontSize ?? style.font?.["@size"]) || 14),
  );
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
/** Grow only on text edits; geometry edits and imported snapshots retain their sizes.
 * Uses the same deterministic wrapping as the SVG renderer (no browser dependency).
 */
export function growForText(model: Model, node: Occurrence) {
  const element = model.elements.find((e) => e.id === node.elementId);
  const concept = element?.type ?? "";
  if (node.kind === "image" || /^(And|Or)Junction$/.test(concept)) return;
  const size = textFontSize(node.style);
  const text = (element ? label(element) : node.label) || "Untitled";
  const caption =
    node.kind === "element" && node.style.showType !== false
      ? humanize(concept)
      : "";
  // Reserve room for the notation icon and for an unwrapped concept caption.
  const padding = node.kind === "element" ? 50 : 24;
  node.width = Math.max(
    node.width,
    padding + size * 2,
    caption.length * 6 + padding,
  );
  const lines = wrapText(text, Math.max(10, node.width - padding), size);
  node.height = Math.max(
    node.height,
    Math.ceil(26 + lines.length * size * 1.35 + (caption ? 18 : 0)),
  );
}
