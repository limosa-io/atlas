import { propertyText } from "../../core/src/schemas.js";
import {
  label,
  type Point,
  type Model,
  type View,
} from "../../core/src/model.js";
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
export function multiplicities(view: View, r?: Model["relationships"][number]) {
  if (
    view.notation !== "uml" ||
    !r ||
    !["Association", "Aggregation", "Composition"].includes(r.type)
  )
    return;
  const source = propertyText(r.properties["Source multiplicity"]).trim();
  const target = propertyText(r.properties["Target multiplicity"]).trim();
  if (source || target) return { source, target };
}

export function multiplicityLabels(
  points: Point[],
  values: ReturnType<typeof multiplicities>,
) {
  if (!values || points.length < 2) return [];
  return (["source", "target"] as const).flatMap((end) => {
    const text = values[end];
    if (!text) return [];
    const step = end === "source" ? 1 : -1;
    const index = step === 1 ? 0 : points.length - 1;
    const p = points[index];
    let i = index + step;
    while (points[i] && points[i].x === p.x && points[i].y === p.y) i += step;
    if (!points[i]) return [];
    const dx = points[i].x - p.x,
      dy = points[i].y - p.y;
    // Offset away from the segment so a diagonal cannot run through the text.
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    const halfWidth = text.length * 3.6;
    const x =
      p.x +
      (horizontal
        ? Math.sign(dx) * (9 + halfWidth)
        : (dx > 0 ? -1 : 1) * (10 + halfWidth));
    const y = p.y + (horizontal ? (dy < 0 ? 13 : -13) : Math.sign(dy) * 16);
    return [{ end, text, x, y, halfWidth }];
  });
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
