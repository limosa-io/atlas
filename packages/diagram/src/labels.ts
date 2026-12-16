import { label, type Model, type View } from "../../core/src/model.js";
import {
  absolutePosition,
  isNestedConnection,
} from "../../core/src/nesting.js";
import { connectionPath, pathLabel } from "../../core/src/routing-geometry.js";
import { hiddenNodes } from "../../core/src/editor.js";
export const relationshipLabel = (model: Model, id?: string, fallback = "") => {
  const r = model.relationships.find((r) => r.id === id);
  return displayLabel(r, fallback);
};
function displayLabel(
  r: Model["relationships"][number] | undefined,
  fallback = "",
) {
  return r
    ? [label(r), r.type === "Influence" ? r.influenceStrength : ""]
        .filter(Boolean)
        .join(" ")
    : fallback;
}
/** Presentation-only placement: explicit label offsets always win. */
export function labelPositions(
  model: Model,
  view: View,
  resolve = (c: View["connections"][number]) => connectionPath(view, c),
  hidden = hiddenNodes(view),
  relationships = new Map(model.relationships.map((r) => [r.id, r])),
) {
  const parents = new Set(view.nodes.map((n) => n.parentId));
  const boxes = view.nodes
    .filter((n) => !hidden.has(n.id))
    .map((n) => ({
      ...(n.parentId ? absolutePosition(view, n.id) : { x: n.x, y: n.y }),
      w: n.width,
      h: parents.has(n.id) ? 40 : n.height,
    }));
  const result = new Map<string, { x: number; y: number }>();
  const overlaps = (
    a: { x: number; y: number; w: number; h: number },
    b: typeof a,
  ) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  for (const c of view.connections) {
    const text = displayLabel(
      relationships.get(c.relationshipId ?? ""),
      c.label,
    );
    if (
      !text ||
      isNestedConnection(view, c) ||
      hidden.has(c.source) ||
      hidden.has(c.target)
    )
      continue;
    const path = resolve(c);
    const width = text.length * 6.6 + 12,
      height = 22;
    const options = c.routing?.label
      ? [c.routing.label]
      : [0.5, 0.25, 0.75].flatMap((t) =>
          [0, -20, 20, -40, 40].map((dy) => ({ t, dx: 0, dy })),
        );
    let best;
    for (const o of options) {
      const p = pathLabel(path, o);
      const box = {
        x: p.x - width / 2,
        y: p.y - height / 2,
        w: width,
        h: height,
      };
      let score = 0;
      for (const b of boxes) if (overlaps(box, b)) score++;
      if (!best || score < best.score) best = { p, box, score };
      if (!score) break;
    }
    if (best) {
      result.set(c.id, best.p);
      boxes.push(best.box);
    }
  }
  return result;
}
