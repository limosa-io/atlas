import { hiddenNodes, presentationStyle } from "../../core/src/editor.js";
import {
  label,
  type Model,
  type Point,
  type View,
} from "../../core/src/model.js";
import { isNestedConnection, orderedNodes } from "../../core/src/nesting.js";
import {
  attachmentHandle,
  attachmentPoint,
  connectionPath,
  pathLabel,
} from "../../core/src/routing-geometry.js";
import { crossingGaps } from "./crossings.js";
import { labelPositions, multiplicities } from "./labels.js";

/** Common saved diagram projection. Interaction state stays with the host. */
export function projectDiagram(
  model: Model,
  view: View,
  showNestingLines = false,
) {
  const elements = new Map(model.elements.map((e) => [e.id, e]));
  const relationships = new Map(model.relationships.map((r) => [r.id, r]));
  const occurrences = new Map(view.nodes.map((n) => [n.id, n]));
  const connections = new Map(view.connections.map((c) => [c.id, c]));
  const children = new Map<string, View["nodes"]>();
  for (const n of view.nodes)
    if (n.parentId) {
      const group = children.get(n.parentId) ?? [];
      group.push(n);
      children.set(n.parentId, group);
    }
  const hidden = hiddenNodes(view);
  const paths = new Map<string, Point[]>();
  function path(c: View["connections"][number]) {
    let points = paths.get(c.id);
    if (!points) paths.set(c.id, (points = connectionPath(view, c)));
    return points;
  }
  const labels = labelPositions(model, view, path, hidden, relationships);
  const nodes = orderedNodes(view)
    .filter((n) => !hidden.has(n.id))
    .map((n) => {
      const element = elements.get(n.elementId ?? "");
      return {
        id: n.id,
        type: "archimate",
        position: { x: n.x, y: n.y },
        draggable: !n.locked,
        parentNode: n.parentId,
        style: { width: `${n.width}px`, height: `${n.height}px` },
        data: {
          ...n,
          diagramTheme: view.diagramTheme,
          style: presentationStyle(model, view, n),
          container: children.has(n.id),
          viewRef: n.viewRef ?? element?.detailViewId,
          concept: element?.type,
          properties: element?.properties,
          label: element ? label(element) : n.label,
        },
      };
    });
  const endpoints = new Set(
    view.connections.flatMap((c) => [c.source, c.target]),
  );
  const anchors = view.connections
    .filter((c) => endpoints.has(c.id))
    .map((c) => ({
      id: `anchor-${c.id}`,
      type: "connectionAnchor",
      position: pathLabel(path(c)),
      draggable: false,
      selectable: false,
      style: { width: "1px", height: "1px" },
      data: {},
    }));
  const visibleConnections = view.connections.filter(
    (c) =>
      !hidden.has(c.source) &&
      !hidden.has(c.target) &&
      (showNestingLines || !isNestedConnection(view, c)),
  );
  const bridges = new Map<string, Point[]>();
  const gaps = crossingGaps(
    visibleConnections.map((c) => ({
      id: c.id,
      points: path(c),
    })),
    bridges,
  );
  const edges = visibleConnections.map((c) => {
    const relationship = relationships.get(c.relationshipId ?? "");
    return {
      id: c.id,
      type: "archimate",
      source: occurrences.has(c.source) ? c.source : `anchor-${c.source}`,
      target: occurrences.has(c.target) ? c.target : `anchor-${c.target}`,
      sourceHandle: !occurrences.has(c.source)
        ? "source:right"
        : (attachmentHandle(c.routing?.source, "source") ??
          `source:${attachmentPoint(view, c, "source").side}`),
      targetHandle: !occurrences.has(c.target)
        ? "target:left"
        : (attachmentHandle(c.routing?.target, "target") ??
          `target:${attachmentPoint(view, c, "target").side}`),
      data: {
        ...c,
        routing: c.routing ? { ...c.routing, resolved: path(c) } : undefined,
        crossingGaps: gaps.get(c.id),
        crossingBridges: bridges.get(c.id),
        displayPoints: path(c),
        labelPosition: labels.get(c.id),
        label: relationship ? label(relationship) : "",
        accessType: relationship?.accessType,
        multiplicities: multiplicities(view, relationship),
        isDirected: relationship?.isDirected,
        concept: relationship?.type,
      },
    };
  });
  return {
    nodes,
    anchors,
    edges,
    elements,
    relationships,
    children,
    occurrences,
    connections,
  };
}
