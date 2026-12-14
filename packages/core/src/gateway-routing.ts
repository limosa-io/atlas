import { absolutePosition } from "./nesting.js";
import {
  sides,
  vectors,
  crosses,
  markerClearance,
} from "./routing-geometry.js";
import type { View, Attachment } from "./schemas.js";

type Side = (typeof sides)[number];
type End = "source" | "target";

// Work on a disposable projection. Using real ports during the solve keeps
// straightening and crossing reduction from sliding a tip along the box.
export function pinGatewayTips(view: View) {
  const gateways = view.nodes.filter((n) =>
    String(n.bpmnType).endsWith("Gateway"),
  );
  const restore = new Map<
    string,
    Partial<Record<End, Attachment | undefined>>
  >();
  if (gateways.length) {
    const boxes = view.nodes.map((n) => ({
      ...n,
      ...absolutePosition(view, n.id),
    }));
    const nodes = new Map(boxes.map((n) => [n.id, n]));
    const parents = new Set(boxes.map((n) => n.parentId));
    for (const gateway of gateways) {
      const g = nodes.get(gateway.id)!;
      const x = g.x + g.width / 2,
        y = g.y + g.height / 2;
      const used = new Set<Side>();
      const candidates = [];
      for (const c of view.connections)
        for (const end of ["source", "target"] as const) {
          const r = c.routing;
          if (c[end] !== g.id || !r) continue;
          const a = r[end];
          const other = nodes.get(end === "source" ? c.target : c.source);
          if (!other) continue;
          const saved = end === "source" ? r.resolved?.[0] : r.resolved?.at(-1);
          const manual = r.mode === "manual" && saved;
          const dx = (manual ? manual.x : other.x + other.width / 2) - x;
          const dy = (manual ? manual.y : other.y + other.height / 2) - y;
          const requested =
            a?.mode === "side"
              ? a.side
              : a?.mode === "port"
                ? g.ports?.find((p) => p.id === a.portId)?.side
                : undefined;
          for (const side of sides) {
            if (requested && requested !== side) continue;
            const v = vectors[side];
            const p = {
              x: x + (v.x * g.width) / 2,
              y: y + (v.y * g.height) / 2,
            };
            if (manual) {
              if (Math.hypot(p.x - manual.x, p.y - manual.y) < 1)
                used.add(side);
              continue;
            }
            const q = {
              x: p.x + v.x * markerClearance,
              y: p.y + v.y * markerClearance,
            };
            if (
              !requested &&
              boxes.some(
                (b) =>
                  b.id !== g.id &&
                  b.id !== other.id &&
                  !parents.has(b.id) &&
                  crosses(p, q, b),
              )
            )
              continue;
            const score = requested
              ? 2
              : (dx * v.x + dy * v.y) / (Math.hypot(dx, dy) || 1);
            candidates.push({ c, end, side, score, requested });
          }
        }
      // Reserve explicit sides first, then the most directly facing tips.
      // Excess branches keep the router's ordinary free-slot allocation.
      for (const { c, end, side, requested } of candidates.sort(
        (a, b) => b.score - a.score,
      )) {
        const original = restore.get(c.id) ?? {};
        if (end in original || (!requested && used.has(side))) continue;
        original[end] = c.routing![end];
        restore.set(c.id, original);
        used.add(side);
        const portId = "gateway-" + side;
        const ports = (gateway.ports ??= []);
        if (!ports.some((p) => p.id === portId))
          ports.push({ id: portId, name: side, side, offset: 0.5 });
        c.routing![end] = { mode: "port", portId };
      }
    }
  }
  return (result: View) => {
    for (const c of result.connections) {
      const original = restore.get(c.id);
      if (original && c.routing) Object.assign(c.routing, original);
    }
    for (const n of result.nodes)
      if (String(n.bpmnType).endsWith("Gateway") && n.ports)
        n.ports = n.ports.filter((p) => !p.id.startsWith("gateway-"));
    return result;
  };
}
