import type { Port } from "../../core/src/model.js";

export type BoundaryHit = Pick<Port, "side" | "offset"> & { nodeId: string };
// A container's interior is also the canvas around its children. Give a
// nearby child outline the same capture band it would have on the pane.
export function dropDistance(
  node: HTMLElement,
  rect: DOMRect,
  { clientX: x, clientY: y }: { clientX: number; clientY: number },
) {
  const dx = Math.max(rect.left - x, x - rect.right);
  const dy = Math.max(rect.top - y, y - rect.bottom);
  if (dx <= 0 && dy <= 0 && node.querySelector(".archi-node.container"))
    return Math.min(10, -dx, -dy);
  return Math.hypot(Math.max(0, dx), Math.max(0, dy));
}

export function boundaryHit(
  nodeId: string,
  rect: DOMRect,
  event: { clientX: number; clientY: number },
  zoom: number,
  prior?: BoundaryHit,
) {
  const x = Math.max(rect.left, Math.min(rect.right, event.clientX));
  const y = Math.max(rect.top, Math.min(rect.bottom, event.clientY));
  const sides = [
    {
      side: "left" as const,
      distance: Math.abs(event.clientX - rect.left),
      x: rect.left,
      y,
    },
    {
      side: "right" as const,
      distance: Math.abs(event.clientX - rect.right),
      x: rect.right,
      y,
    },
    {
      side: "top" as const,
      distance: Math.abs(event.clientY - rect.top),
      x,
      y: rect.top,
    },
    {
      side: "bottom" as const,
      distance: Math.abs(event.clientY - rect.bottom),
      x,
      y: rect.bottom,
    },
  ].sort((a, b) => a.distance - b.distance);
  // A small dead band prevents alternation between sides near a corner.
  const previous =
    prior?.nodeId === nodeId && sides.find((s) => s.side === prior?.side);
  const hit =
    previous && previous.distance <= sides[0].distance + 5
      ? previous
      : sides[0];
  const vertical = hit.side === "left" || hit.side === "right";
  const span = vertical ? rect.height : rect.width;
  const margin = Math.min((12 * zoom) / span, 0.25);
  let offset = Math.max(
    margin,
    Math.min(
      1 - margin,
      vertical ? (y - rect.top) / span : (x - rect.left) / span,
    ),
  );
  const atCenter = previous && prior?.side === hit.side && prior.offset === 0.5;
  if (Math.abs(offset - 0.5) * span < (atCenter ? 11 : 8)) offset = 0.5;

  return {
    nodeId,
    side: hit.side,
    offset,
    distance: sides[0].distance,
    screen: {
      x: vertical ? hit.x : rect.left + offset * rect.width,
      y: vertical ? rect.top + offset * rect.height : hit.y,
    },
  };
}
