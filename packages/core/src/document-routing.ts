import type { DocumentDiagram } from "./document-diagram.js";
import type { View, Routing, Point, Port, Attachment } from "./model.js";
import { connectionPath } from "./routing-geometry.js";
import { absolutePosition } from "./nesting.js";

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
  { shapes, edges, active }: DocumentDiagram,
  routes: Routes,
): View {
  return attachPorts({
    id: active.id,
    labels: {},
    documentation: {},
    viewpoint: "",
    nodes: shapes.map(({ id, type, name, x, y, width, height }) => ({
      id,
      kind: "element",
      label: name,
      x,
      y,
      width,
      height,
      style: {},
      bpmnType: type,
    })),
    connections: edges.map((c) => {
      const path = c.points,
        bendpoints = path.slice(1, -1),
        id = c.graphic.id || c.id;
      // Preserve imported DI geometry until this connector is explicitly edited.
      const routing = routes[id] ?? {
        mode: "manual",
        style: "polyline",
        points: bendpoints.map((p, i) => ({ ...p, id: "import-" + i })),
        resolved: path,
      };
      return {
        id,
        source: c.source,
        target: c.target,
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
