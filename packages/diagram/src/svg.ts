import { propertyText } from "../../core/src/schemas.js";
import {
  hiddenNodes,
  presentationLegend,
  presentationStyle,
} from "../../core/src/editor.js";
import {
  label,
  type Model,
  type Point,
  type View,
} from "../../core/src/model.js";
import {
  absolutePosition,
  isNestedConnection,
  orderedNodes,
} from "../../core/src/nesting.js";
import { connectionPath, pathLabel } from "../../core/src/routing-geometry.js";
import {
  bridgePath,
  crossingGaps,
  crossingGapRadius,
  routeBounds,
} from "./crossings.js";
import { edgeNotation } from "./edge-notation.js";
import {
  labelPositions,
  multiplicities,
  multiplicityLabels,
  relationshipLabel,
} from "./labels.js";
import { escapeXml, figureStyle, figureSvg, wrapText } from "./notation.js";
const esc = escapeXml;
export function viewDrawing(model: Model, view: View, tight = false) {
  const hidden = hiddenNodes(view);
  view = {
    ...view,
    nodes: view.nodes.filter((n) => !hidden.has(n.id)),
    connections: view.connections.filter(
      (c) => !hidden.has(c.source) && !hidden.has(c.target),
    ),
  };
  const labels = labelPositions(model, view);
  const positions = new Map(
    view.nodes.map((n) => [n.id, absolutePosition(view, n.id)]),
  );
  const position = (id: string) => positions.get(id)!;
  const containers = new Set(
    view.nodes.flatMap((n) => (n.parentId ? [n.parentId] : [])),
  );
  const figures = orderedNodes(view).map((n) => {
    const e = model.elements.find((e) => e.id === n.elementId);
    const rule = view.presentation;
    const extra =
      rule?.enabled && rule.labelProperty && e?.properties[rule.labelProperty];
    return {
      ...n,
      diagramTheme: view.diagramTheme,
      viewRef: n.viewRef ?? e?.detailViewId,
      style: presentationStyle(model, view, n),
      concept: e?.type,
      properties: e?.properties,
      label: e ? label(e) + (extra ? "\n" + extra : "") : n.label,
      container: containers.has(n.id),
      muted:
        rule?.enabled &&
        rule.mutedValues?.includes(propertyText(e?.properties[rule.property])),
    };
  });
  const textBounds = figures.map((n) => {
    const size = figureStyle(n).size;
    const lines = wrapText(
      n.label ?? "",
      Math.max(10, n.width - (n.kind === "element" ? 50 : 24)),
      size,
    );
    const caption = n.kind === "element" && n.style.showType !== false ? 18 : 0;
    return {
      x: position(n.id).x + n.width,
      y:
        position(n.id).y +
        Math.max(
          n.height,
          n.label ? 16 + lines.length * size * 1.35 + caption : 0,
        ),
    };
  });
  const labelBounds = view.connections.flatMap((c) => {
    const p = labels.get(c.id);
    if (!p) return [];
    const radius =
      relationshipLabel(model, c.relationshipId, c.label).length * 3.6 + 12;
    return [{ left: p.x - radius, x: p.x + radius, y: p.y + 14 }];
  });
  const visibleConnections = view.connections.filter(
    (c) => !isNestedConnection(view, c),
  );
  const relationships = new Map(model.relationships.map((r) => [r.id, r]));
  const endLabels = visibleConnections.flatMap((c) =>
    multiplicityLabels(
      connectionPath(view, c),
      multiplicities(view, relationships.get(c.relationshipId ?? "")),
    ),
  );
  const routePoints = visibleConnections.flatMap((c) =>
    connectionPath(view, c),
  );
  const crop = tight && !!view.nodes.length;
  const margin = crop ? 12 : 30;
  const legend = presentationLegend(model, view);
  const legendWidth = legend.length
    ? 60 +
      Math.max(
        view.presentation?.property.length ?? 0,
        ...legend.map(
          (e) => (e.value || "No value").length + (e.muted ? 9 : 0),
        ),
      ) *
        8
    : 0;
  const pad = Math.max(
    0,
    ...view.nodes
      .filter((n) => n.kind === "shape" && n.style.rotation)
      .map(
        (n) =>
          (Math.hypot(n.width, n.height) - Math.min(n.width, n.height)) / 2,
      ),
  );
  for (const { x, y, halfWidth } of endLabels) {
    routePoints.push(
      { x: x - halfWidth - 3, y: y - 10 },
      { x: x + halfWidth + 3, y: y + 10 },
    );
  }
  const minX =
      Math.min(
        crop ? Infinity : 0,
        ...routePoints.map((p) => p.x),
        ...labelBounds.map((p) => p.left),
        ...view.nodes.map((n) => position(n.id).x),
      ) -
      margin -
      pad,
    minY =
      Math.min(
        crop ? Infinity : 0,
        ...routePoints.map((p) => p.y),
        ...[...labels.values()].map((p) => p.y - 12),
        ...view.nodes.map((n) => position(n.id).y),
      ) -
      margin -
      pad;
  const width =
      Math.max(
        crop ? -Infinity : 500,
        minX + legendWidth,
        ...textBounds.map((p) => p.x),
        ...labelBounds.map((p) => p.x),
        ...routePoints.map((p) => p.x),
        ...view.nodes.map((n) => position(n.id).x + n.width),
      ) -
      minX +
      margin +
      pad,
    height =
      Math.max(
        crop ? -Infinity : 300,
        ...textBounds.map((p) => p.y),
        ...labelBounds.map((p) => p.y),
        ...routePoints.map((p) => p.y),
        ...view.nodes.map((n) => position(n.id).y + n.height),
      ) -
      minY +
      margin +
      pad;
  const bridges = new Map<string, Point[]>();
  const gaps = crossingGaps(
    visibleConnections.map((c) => ({
      id: c.id,
      points: connectionPath(view, c),
    })),
    bridges,
  );
  const lines = visibleConnections
    .map((c) => {
      const a = view.nodes.find((n) => n.id === c.source),
        b = view.nodes.find((n) => n.id === c.target);
      if (
        (!a && !view.connections.some((e) => e.id === c.source)) ||
        (!b && !view.connections.some((e) => e.id === c.target))
      )
        return "";
      const points = connectionPath(view, c),
        r = relationships.get(c.relationshipId ?? ""),
        n = edgeNotation(
          c.kind === "annotation" ? "Annotation" : r?.type,
          r?.accessType,
          !!r?.isDirected,
        ),
        pos = labels.get(c.id) ?? pathLabel(points, c.routing?.label);
      const id = `edge-${view.connections.indexOf(c)}`;
      const holes = gaps.get(c.id) ?? [];
      const bounds = routeBounds(points);
      const region = `x="${bounds.x}" y="${bounds.y}" width="${bounds.width}" height="${bounds.height}"`;
      const mask = holes.length
        ? `<mask id="${id}-crossings" maskUnits="userSpaceOnUse" ${region}><rect ${region} fill="white"/>${holes.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="${crossingGapRadius}" fill="black"/>`).join("")}</mask>`
        : "";
      const triangle = `<path d="M1 1L11 6L1 11Z" fill="${n.endShape === "openTriangle" ? "white" : "#536477"}" stroke="#536477"/>`;
      const arrow = '<path d="M2 2L10 6L2 10" fill="none" stroke="#536477"/>';
      const start =
        n.startShape === "diamond"
          ? `<path d="M1 6L7 1L13 6L7 11Z" fill="${n.filledDiamond ? "#536477" : "white"}" stroke="#536477"/>`
          : n.startShape === "circle"
            ? '<circle cx="5" cy="6" r="3" fill="#536477"/>'
            : '<path d="M10 2L2 6L10 10" fill="none" stroke="#536477"/>';
      const text = r
        ? [label(r), r.type === "Influence" ? r.influenceStrength : ""]
            .filter(Boolean)
            .join(" ")
        : (c.label ?? "");
      return `<defs>${mask}<marker id="${id}-end" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="10" markerHeight="10" orient="auto-start-reverse">${n.endShape === "arrow" ? arrow : triangle}</marker><marker id="${id}-start" viewBox="0 0 14 12" refX="1" refY="6" markerWidth="12" markerHeight="10" orient="auto">${start}</marker></defs><path${holes.length ? ` mask="url(#${id}-crossings)"` : ""} d="${bridgePath(points, bridges.get(c.id))}" fill="none" stroke="#536477" stroke-width="1.4"${n.dash ? ` stroke-dasharray="${n.dash}"` : ""}${n.end ? ` marker-end="url(#${id}-end)"` : ""}${n.start ? ` marker-start="url(#${id}-start)"` : ""}/>${text ? `<text x="${pos.x}" y="${pos.y}" text-anchor="middle" dominant-baseline="central" font-size="11" font-family="sans-serif" fill="#243443" stroke="white" stroke-width="5" paint-order="stroke">${esc(text)}</text>` : ""}`;
    })
    .join("");
  const multiplicityText = endLabels
    .map(
      ({ x, y, text }) =>
        `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="central" font-size="12" font-family="sans-serif" fill="#243443" stroke="white" stroke-width="3" paint-order="stroke">${esc(text)}</text>`,
    )
    .join("");
  const shape = (container: boolean) =>
    figures
      .filter((n) => n.container === container)
      .map((n) => {
        const p = position(n.id);
        return `<g opacity="${n.muted ? 0.35 : 1}" transform="translate(${p.x},${p.y})">${figureSvg(n, n.width, n.height)}</g>`;
      })
      .join("");
  const legendHeight = legend.length ? 32 + legend.length * 24 : 0;
  const legendSvg = legend.length
    ? `<g transform="translate(${minX + 20},${minY + height})" font-family="sans-serif" font-size="12" fill="#243443"><text y="16">${escapeXml(view.presentation?.property)}</text>${legend.map((e, i) => `<rect x="0" y="${24 + i * 24}" width="14" height="14" fill="${e.color}" stroke="#536477"/><text x="24" y="${36 + i * 24}">${escapeXml(e.value || "No value")}${e.muted ? " (dimmed)" : ""}</text>`).join("")}</g>`
    : "";
  return {
    width,
    height: height + legendHeight,
    minX,
    minY,
    viewBox: `${minX} ${minY} ${width} ${height + legendHeight}`,
    content: shape(true) + lines + multiplicityText + shape(false) + legendSvg,
  };
}

export function viewSvg(model: Model, view: View) {
  const { width, height, minX, minY, viewBox, content } = viewDrawing(
    model,
    view,
  );
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${viewBox}"><title>${esc(label(view))}</title><rect x="${minX}" y="${minY}" width="${width}" height="${height}" fill="white"/>${content}</svg>`;
}
