import type { Connection } from "@vue-flow/core";
import {
  boundaryHit,
  type BoundaryHit,
} from "../../../packages/diagram/src/boundary-hit.js";

export type ConnectionPick = Connection & { boundary?: BoundaryHit };

// Leave the middle of even a small, zoomed-out box available for automatic
// routing. Outside the box a narrow capture band makes the outline easy to hit.
export function connectionHit(
  event: { clientX: number; clientY: number },
  zoom: number,
  prior?: BoundaryHit,
  drag = false,
) {
  const hit = document.elementFromPoint(event.clientX, event.clientY);
  let node = hit?.closest<HTMLElement>(".vue-flow__node");
  if (!node && drag && hit?.closest(".vue-flow__pane")) {
    let nearest = 10;
    for (const element of document.querySelectorAll<HTMLElement>(
      ".vue-flow__node-archimate",
    )) {
      const r = element.getBoundingClientRect();
      const distance = Math.hypot(
        Math.max(0, r.left - event.clientX, event.clientX - r.right),
        Math.max(0, r.top - event.clientY, event.clientY - r.bottom),
      );
      if (distance <= nearest) {
        nearest = distance;
        node = element;
      }
    }
  }
  const id = node?.dataset.id;
  if (!node || !id) return;
  const rect = node.getBoundingClientRect();
  const pick = boundaryHit(id, rect, event, zoom, prior);
  const handle =
    hit?.closest<HTMLElement>(".vue-flow__handle")?.dataset.handleid;
  const inside =
    event.clientX >= rect.left &&
    event.clientX <= rect.right &&
    event.clientY >= rect.top &&
    event.clientY <= rect.bottom;
  if (
    !handle &&
    inside &&
    pick.distance > Math.min(10, rect.width / 4, rect.height / 4)
  )
    return { id };
  return {
    id,
    handle,
    boundary: { nodeId: id, side: pick.side, offset: pick.offset },
  };
}
