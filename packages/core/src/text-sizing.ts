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
/** Fit the final batch so a later occurrence or view write cannot undo a rename.
 * Existing geometry-only edits and imported snapshots retain their sizes.
 */
export function fitChangedText(before: Model, after: Model) {
  const priorElements = new Map(before.elements.map((e) => [e.id, e]));
  const elements = new Map(after.elements.map((e) => [e.id, e]));
  const priorViews = new Map(before.views.map((v) => [v.id, v]));
  for (const view of after.views) {
    const previous = priorViews.get(view.id);
    const nodes = new Map(previous?.nodes.map((n) => [n.id, n]));
    for (const node of view.nodes) {
      const old = nodes.get(node.id);
      if (node.elementId) {
        const element = elements.get(node.elementId);
        const prior = priorElements.get(node.elementId);
        if (
          element &&
          (old?.elementId !== node.elementId ||
            !prior ||
            prior.type !== element.type ||
            label(prior) !== label(element))
        )
          fitNodeText(node, element);
      } else if (old ? old.label !== node.label : node.kind === "note") {
        fitNodeText(node);
      }
    }
  }
}

/** Grow to fit without shrinking larger boxes.
 * Uses the same deterministic wrapping as the SVG renderer (no browser dependency).
 */
export function growForText(model: Model, node: Occurrence) {
  const element = model.elements.find((e) => e.id === node.elementId);
  fitNodeText(node, element);
}

export function fitNodeText(
  node: Occurrence,
  element?: Model["elements"][number],
) {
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
