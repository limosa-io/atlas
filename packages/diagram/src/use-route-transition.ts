import { onUnmounted, shallowRef, watch } from "vue";
import type { Point } from "../../core/src/model.js";

// Sliding parallel segments preserves their orientation. Interpolating
// different bend patterns would draw diagonal shortcuts through obstacles.
function parallel(a: Point[], b: Point[]) {
  return (
    a.length === b.length &&
    a.every(
      (p, i) =>
        !i ||
        (p.x === a[i - 1].x && b[i].x === b[i - 1].x) ||
        (p.y === a[i - 1].y && b[i].y === b[i - 1].y),
    )
  );
}

export function useRouteTransition(
  points: () => Point[] | undefined,
  previewing: () => boolean,
) {
  const moving = shallowRef<Point[]>();
  let frame = 0;
  watch([points, previewing], ([next, active], [previous, wasActive]) => {
    if (!next || !previous || next.length < 2 || previous.length < 2) {
      cancelAnimationFrame(frame);
      moving.value = undefined;
      return;
    }
    if (
      next.length === previous.length &&
      next.every((p, i) => p.x === previous[i].x && p.y === previous[i].y)
    )
      return;
    cancelAnimationFrame(frame);
    const from = moving.value ?? previous;
    moving.value = undefined;
    if (
      (!active && !wasActive) ||
      matchMedia("(prefers-reduced-motion: reduce)").matches
    )
      return;
    if (!parallel(from, next)) return;
    const a = from,
      b = next;
    const start = performance.now();
    moving.value = from;
    function tick(now: number) {
      const elapsed = Math.max(0, now - start) / 120;
      if (elapsed >= 1) {
        moving.value = undefined;
        return;
      }
      const t = 1 - (1 - elapsed) ** 3;
      moving.value = a.map((p, i) => ({
        x: p.x + (b[i].x - p.x) * t,
        y: p.y + (b[i].y - p.y) * t,
      }));
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
  });
  onUnmounted(() => cancelAnimationFrame(frame));
  return moving;
}
