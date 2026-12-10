import { label, type Model, type View } from "../../core/src/model.js";
import {
  absolutePosition,
  isNestedConnection,
} from "../../core/src/nesting.js";
import { connectionPath, pathLabel } from "../../core/src/routing-geometry.js";
import { hiddenNodes } from "../../core/src/editor.js";
export const relationshipLabel = (model: Model, id?: string, fallback = "") => {
  const r = model.relationships.find((r) => r.id === id);
  return r
    ? [label(r), r.type === "Influence" ? r.influenceStrength : ""]
        .filter(Boolean)
        .join(" ")
    : fallback;
};
/** Presentation-only placement: explicit label offsets always win. */
export function labelPositions(model: Model, view: View) {
  const hidden = hiddenNodes(view);
  const boxes = view.nodes
    .filter((n) => !hidden.has(n.id))
    .map((n) => ({
      ...absolutePosition(view, n.id),
      w: n.width,
      h: view.nodes.some((c) => c.parentId === n.id) ? 40 : n.height,
    }));
  const result = new Map<string, { x: number; y: number }>();
  const overlaps = (
    a: { x: number; y: number; w: number; h: number },
    b: typeof a,
  ) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  for (const c of view.connections) {
    const text = relationshipLabel(model, c.relationshipId, c.label);
    if (
      !text ||
      isNestedConnection(view, c) ||
      hidden.has(c.source) ||
      hidden.has(c.target)
    )
      continue;
    const path = connectionPath(view, c);
    const width = text.length * 6.6 + 12,
      height = 22;
    const options = c.routing?.label
      ? [c.routing.label]
      : [0.5, 0.25, 0.75].flatMap((t) =>
          [0, -20, 20, -40, 40].map((dy) => ({ t, dx: 0, dy })),
        );
    const scored = options.map((o) => {
      const p = pathLabel(path, o);
      const box = {
        x: p.x - width / 2,
        y: p.y - height / 2,
        w: width,
        h: height,
      };
      return { p, box, score: boxes.filter((b) => overlaps(box, b)).length };
    });
    scored.sort((a, b) => a.score - b.score);
    const best = scored[0];
    if (best) {
      result.set(c.id, best.p);
      boxes.push(best.box);
    }
  }
  return result;
}
