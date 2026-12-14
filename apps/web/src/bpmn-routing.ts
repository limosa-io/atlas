import type { Shape, Connection } from "bpmn-js/lib/model/Types";
import type Canvas from "diagram-js/lib/core/Canvas";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type {
  View,
  Routing,
  Point,
  Port,
  Attachment,
} from "../../../packages/core/src/model.js";
import { connectionPath } from "../../../packages/core/src/routing-geometry.js";
import { absolutePosition } from "../../../packages/core/src/nesting.js";

export type Routes = Record<string, Routing>;
export const automatic = (): Routing => ({
  mode: "automatic",
  style: "orthogonal",
  points: [],
});
// Keep precise BPMN slots with the connector so no extra BPMN elements
// or custom XML extensions are needed.
export function portAttachment({
  side,
  offset,
}: Pick<Port, "side" | "offset">): Attachment {
  return { mode: "port", portId: side + "-" + offset.toFixed(5) };
}
export function attachPorts(view: View) {
  const nodes = new Map(view.nodes.map((n) => [n.id, n]));
  for (const c of view.connections)
    for (const end of ["source", "target"] as const) {
      const a = c.routing?.[end],
        n = nodes.get(c[end]);
      if (a?.mode !== "port" || !n || n.ports?.some((p) => p.id === a.portId))
        continue;
      const match = /^(left|right|top|bottom)-(0[.]\d+|1[.]0+)$/.exec(a.portId);
      if (!match) continue;
      const side = match[1] as Port["side"],
        offset = Number(match[2]);
      (n.ports ??= []).push({
        id: a.portId,
        name: side + " " + Math.round(offset * 100) + "%",
        side,
        offset,
      });
    }
  return view;
}
export function projectDiagram(
  registry: ElementRegistry,
  canvas: Canvas,
  routes: Routes,
): View {
  const root = canvas.getRootElement();
  const elements = registry
    .getAll()
    .filter(
      (e) =>
        e.parent && !e.hidden && !e.labelTarget && canvas.findRoot(e) === root,
    );
  const shapes = elements.filter((e) => !e.waypoints) as Shape[];
  const ids = new Set(shapes.map((s) => s.id));
  const edges = elements.filter(
    (e) => e.waypoints && ids.has(e.source.id) && ids.has(e.target.id),
  ) as Connection[];
  return attachPorts({
    id: root.id,
    labels: {},
    documentation: {},
    viewpoint: "",
    nodes: shapes.map((s) => {
      const parent = ids.has(s.parent!.id) ? (s.parent as Shape) : undefined;
      return {
        id: s.id,
        kind: "element",
        label: s.businessObject.name ?? s.type.slice(5),
        parentId: parent?.id,
        x: s.x - (parent?.x ?? 0),
        y: s.y - (parent?.y ?? 0),
        width: s.width,
        height: s.height,
        style: {},
        bpmnType: s.type,
      };
    }),
    connections: edges.map((c) => {
      const path = c.waypoints.map(({ x, y }) => ({ x, y }));
      const bendpoints = path.slice(1, -1);
      const id = c.di.id || c.id;
      // Preserve imported DI geometry until this connector is explicitly edited.
      const routing = routes[id] ?? {
        mode: "manual",
        style: "polyline",
        points: bendpoints.map((p, i) => ({ ...p, id: "import-" + i })),
        resolved: path,
      };
      return {
        id,
        source: c.source!.id,
        target: c.target!.id,
        bendpoints,
        routing,
        style: {},
        elementId: c.id,
      };
    }),
  });
}

// Atlas routes to bounding boxes. Continue the terminal segment to the
// actual BPMN event or gateway outline when a slot is off centre.
export function diagramPath(view: View, c: View["connections"][number]) {
  const points = connectionPath(view, c).map(({ x, y }) => ({ x, y }));
  for (const end of ["source", "target"] as const) {
    const node = view.nodes.find((n) => n.id === c[end]);
    if (!node) continue;
    const type = String(node.bpmnType);
    if (!/Event$|Gateway$/.test(type)) continue;
    const { x, y } = absolutePosition(view, node.id);
    const p = end === "source" ? points[0] : points.at(-1)!;
    const dx = ((p.x - x) * 2) / node.width - 1,
      dy = ((p.y - y) * 2) / node.height - 1;
    const factor = (t: number) =>
      type.endsWith("Gateway")
        ? 1 - Math.abs(t)
        : Math.sqrt(Math.max(0, 1 - t * t));
    if (Math.abs(Math.abs(dx) - 1) < 0.001)
      p.x = x + (node.width * (1 + Math.sign(dx) * factor(dy))) / 2;
    else if (Math.abs(Math.abs(dy) - 1) < 0.001)
      p.y = y + (node.height * (1 + Math.sign(dy) * factor(dx))) / 2;
  }
  return points;
}

// A queued project operation owns its own XML snapshot. Never reserialize a
// live modeler after awaiting the worker, as it may contain a newer gesture.
export function writePaths(xml: string, paths: Map<string, Point[]>) {
  if (!paths.size) return xml;
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  for (const edge of doc.getElementsByTagNameNS(
    "http://www.omg.org/spec/BPMN/20100524/DI",
    "BPMNEdge",
  )) {
    const path = paths.get(edge.getAttribute("id")!);
    if (!path) continue;
    const old = Array.from(edge.children).filter(
      (e) => e.localName === "waypoint",
    );
    if (!old.length) continue;
    for (const { x, y } of path) {
      const point = doc.createElementNS(old[0].namespaceURI, old[0].nodeName);
      point.setAttribute("x", String(x));
      point.setAttribute("y", String(y));
      edge.insertBefore(point, old[0]);
    }
    old.forEach((e) => e.remove());
  }
  return new XMLSerializer().serializeToString(doc);
}
