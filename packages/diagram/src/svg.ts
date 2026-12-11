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
import { labelPositions } from "./labels.js";
import { escapeXml, figureStyle, figureSvg, wrapText } from "./notation.js";
const esc = escapeXml;
export function viewSvg(model: Model, view: View) {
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
  const textBounds = view.nodes.map((n) => {
    const e = model.elements.find((e) => e.id === n.elementId),
      data = { ...n, concept: e?.type };
    const size = figureStyle(data).size;
    const lines = wrapText(e ? label(e) : (n.label ?? ""), n.width - 50, size);
    return {
      x: position(n.id).x + n.width,
      y:
        position(n.id).y +
        Math.max(n.height, 32 + lines.length * size * 1.35 + 18),
    };
  });
  const labelBounds = view.connections.flatMap((c) => {
    const p = labels.get(c.id);
    const r = model.relationships.find((r) => r.id === c.relationshipId);
    return p
      ? [
          {
            x: p.x + (r ? label(r).length : (c.label ?? "").length) * 3.3 + 12,
            y: p.y + 14,
          },
        ]
      : [];
  });
  const routePoints = view.connections.flatMap((c) => connectionPath(view, c));
  const minX =
      Math.min(
        0,
        ...routePoints.map((p) => p.x),
        ...[...labels.values()].map((p) => p.x - 150),
        ...view.nodes.map((n) => position(n.id).x),
      ) - 30,
    minY =
      Math.min(
        0,
        ...routePoints.map((p) => p.y),
        ...[...labels.values()].map((p) => p.y - 12),
        ...view.nodes.map((n) => position(n.id).y),
      ) - 30;
  const width =
      Math.max(
        500,
        ...textBounds.map((p) => p.x),
        ...labelBounds.map((p) => p.x),
        ...routePoints.map((p) => p.x),
        ...view.nodes.map((n) => position(n.id).x + n.width),
      ) -
      minX +
      30,
    height =
      Math.max(
        300,
        ...textBounds.map((p) => p.y),
        ...labelBounds.map((p) => p.y),
        ...routePoints.map((p) => p.y),
        ...view.nodes.map((n) => position(n.id).y + n.height),
      ) -
      minY +
      30;
  const visibleConnections = view.connections.filter(
    (c) => !isNestedConnection(view, c),
  );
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
        r = model.relationships.find((r) => r.id === c.relationshipId),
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
  const containers = new Set(
    view.nodes.flatMap((n) => (n.parentId ? [n.parentId] : [])),
  );
  const shape = (container: boolean) =>
    orderedNodes(view)
      .filter((n) => containers.has(n.id) === container)
      .map((n) => {
        const e = model.elements.find((e) => e.id === n.elementId),
          p = position(n.id);
        return `<g opacity="${view.presentation?.enabled && view.presentation.mutedValues?.includes(e?.properties[view.presentation.property] ?? "") ? 0.35 : 1}" transform="translate(${p.x},${p.y})">${figureSvg({ ...n, style: presentationStyle(model, view, n), concept: e?.type, label: e ? label(e) + (view.presentation?.enabled && view.presentation.labelProperty && e.properties[view.presentation.labelProperty] ? "\n" + e.properties[view.presentation.labelProperty] : "") : n.label, container: containers.has(n.id) }, n.width, n.height)}</g>`;
      })
      .join("");
  const legend = presentationLegend(model, view);
  const legendHeight = legend.length ? 32 + legend.length * 24 : 0;
  const legendSvg = legend.length
    ? `<g transform="translate(${minX + 20},${minY + height})" font-family="sans-serif" font-size="12" fill="#243443"><text y="16">${escapeXml(view.presentation?.property)}</text>${legend.map((e, i) => `<rect x="0" y="${24 + i * 24}" width="14" height="14" fill="${e.color}" stroke="#536477"/><text x="24" y="${36 + i * 24}">${escapeXml(e.value || "No value")}${e.muted ? " (dimmed)" : ""}</text>`).join("")}</g>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height + legendHeight}" viewBox="${minX} ${minY} ${width} ${height + legendHeight}"><title>${esc(label(view))}</title><rect x="${minX}" y="${minY}" width="${width}" height="${height + legendHeight}" fill="white"/>${shape(true)}${lines}${shape(false)}${legendSvg}</svg>`;
}
