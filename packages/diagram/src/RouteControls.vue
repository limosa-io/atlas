<script setup lang="ts">
import { computed, ref, onBeforeUnmount } from "vue";
import ControlLayer from "./ControlLayer.vue";
import { useVueFlow } from "@vue-flow/core";
import {
  moveSegment,
  moveBend,
  pathWithPins,
} from "../../core/src/route-editing.js";
import type { Point } from "../../core/src/model.js";
const props = defineProps<{
  points: Point[];
  pins: Point[];
  endpoints?: Point[];
  orthogonal?: boolean;
  gridSize?: number;
  camera?: {
    x: number;
    y: number;
    zoom: number;
    toWorld: (point: Point) => Point;
  };
}>();
const emit = defineEmits<{
  edit: [
    value:
      | {
          kind: "point" | "insert";
          index: number;
          point: Point;
        }
      | { kind: "path"; points: Point[] },
  ];
  preview: [points: Point[] | undefined];
}>();
const flow = props.camera ? undefined : useVueFlow();
const viewport = computed(() => props.camera ?? flow!.viewport.value);
const screenToFlowCoordinate = (p: Point) =>
  props.camera ? props.camera.toWorld(p) : flow!.screenToFlowCoordinate(p);
const active = ref("");
const dragPosition = ref<Point>();
const handles = computed(() =>
  [
    ...props.pins.map((point, index) => ({
      kind: "point" as const,
      index,
      point,
    })),
    ...props.points
      .slice(1, -1)
      .flatMap((point, index) =>
        props.pins.some((p) => Math.hypot(p.x - point.x, p.y - point.y) < 0.1)
          ? []
          : [{ kind: "bend" as const, index, point }],
      ),
    ...props.points.slice(1).map((b, index) => ({
      kind: "segment" as const,
      index,
      point: {
        x: (b.x + props.points[index].x) / 2,
        y: (b.y + props.points[index].y) / 2,
      },
    })),
  ].filter(
    (h) =>
      !(
        h.kind === "segment" &&
        props.pins.some(
          (p) =>
            Math.hypot(p.x - h.point.x, p.y - h.point.y) <
            18 / viewport.value.zoom,
        )
      ) &&
      (h.kind === "point" ||
        !(props.endpoints ?? []).some(
          (p) =>
            Math.hypot(p.x - h.point.x, p.y - h.point.y) <
            10 + 14 / viewport.value.zoom,
        )),
  ),
);
let cleanup: (() => void) | undefined;
onBeforeUnmount(() => cleanup?.());
function pathFor(h: (typeof handles.value)[number], point: Point) {
  if (h.kind === "segment")
    return moveSegment(
      props.points,
      h.index,
      point,
      props.orthogonal !== false,
    );
  let path = pathWithPins(props.points, props.pins).map((p) => ({ ...p }));
  let index = path.findIndex(
    (p) => Math.hypot(p.x - h.point.x, p.y - h.point.y) < 0.1,
  );
  if (index < 0) {
    index = path.findIndex(
      (b, i) =>
        i > 0 &&
        Math.abs(
          Math.hypot(h.point.x - path[i - 1].x, h.point.y - path[i - 1].y) +
            Math.hypot(b.x - h.point.x, b.y - h.point.y) -
            Math.hypot(b.x - path[i - 1].x, b.y - path[i - 1].y),
        ) < 0.1,
    );
    if (index < 0) return path;
    path.splice(index, 0, { ...h.point });
  }
  return moveBend(path, index, point, props.orthogonal !== false);
}
function start(e: PointerEvent, h: (typeof handles.value)[number]) {
  if (e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  cleanup?.();
  const button = e.currentTarget as HTMLElement;
  button.focus();
  button.setPointerCapture(e.pointerId);
  const origin = screenToFlowCoordinate({ x: e.clientX, y: e.clientY });
  let next: Point[] | undefined;
  active.value = `${h.kind}-${h.index}`;
  const move = (event: PointerEvent) => {
    if (
      !next &&
      Math.hypot(event.clientX - e.clientX, event.clientY - e.clientY) < 3
    )
      return;
    const p = screenToFlowCoordinate({ x: event.clientX, y: event.clientY });
    const grid = event.altKey ? 0 : (props.gridSize ?? 10);
    const snap = (n: number) => (grid ? Math.round(n / grid) * grid : n);
    const point = {
      x: snap(h.point.x + p.x - origin.x),
      y: snap(h.point.y + p.y - origin.y),
    };
    if (h.kind === "segment" && props.orthogonal !== false) {
      const a = props.points[h.index],
        b = props.points[h.index + 1];
      if (a.y === b.y) point.x = h.point.x;
      else if (a.x === b.x) point.y = h.point.y;
    }
    if (dragPosition.value?.x === point.x && dragPosition.value.y === point.y)
      return;
    dragPosition.value = point;
    next = pathFor(h, point);
    emit("preview", next);
  };
  const end = () => {
    if (next && JSON.stringify(next) !== JSON.stringify(props.points))
      emit("edit", { kind: "path", points: next });
    cleanup?.();
  };
  const cancel = () => cleanup?.();
  const key = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }
  };
  cleanup = () => {
    button.removeEventListener("pointermove", move);
    button.removeEventListener("pointerup", end);
    button.removeEventListener("pointercancel", cancel);
    button.removeEventListener("lostpointercapture", cancel);
    window.removeEventListener("keydown", key, true);
    // Keep capture until pointerup after Escape, so the subsequent click stays
    // on this grip instead of falling through to the canvas and deselecting it.
    active.value = "";
    dragPosition.value = undefined;
    emit("preview", undefined);
    cleanup = undefined;
  };
  button.addEventListener("pointermove", move);
  button.addEventListener("pointerup", end);
  button.addEventListener("pointercancel", cancel);
  button.addEventListener("lostpointercapture", cancel);
  window.addEventListener("keydown", key, true);
}
function key(e: KeyboardEvent, h: (typeof handles.value)[number]) {
  e.stopPropagation();
  const step = e.shiftKey ? 10 : 1;
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) {
    e.preventDefault();
    const point = {
      x:
        h.point.x +
        (e.key === "ArrowRight" ? step : e.key === "ArrowLeft" ? -step : 0),
      y:
        h.point.y +
        (e.key === "ArrowDown" ? step : e.key === "ArrowUp" ? -step : 0),
    };
    const next = pathFor(h, point);
    if (JSON.stringify(next) !== JSON.stringify(props.points))
      emit("edit", { kind: "path", points: next });
  }
  if ((e.key === "Delete" || e.key === "Backspace") && h.kind === "point") {
    e.preventDefault();
    // Removing a constraint intentionally returns this part of the path to the router.
    emit("edit", { kind: "point", index: h.index, point: { x: NaN, y: NaN } });
  }
  if (e.key === "Enter" && h.kind === "segment") {
    e.preventDefault();
    emit("edit", { kind: "insert", index: h.index, point: h.point });
  }
}
</script>
<template>
  <ControlLayer :camera="camera">
    <button
      v-for="h in handles"
      :key="`${h.kind}-${h.index}`"
      class="route-handle nodrag nopan"
      :class="[
        h.kind,
        h.kind === 'segment' &&
          orthogonal !== false &&
          (points[h.index].y === points[h.index + 1].y
            ? 'horizontal'
            : 'vertical'),
      ]"
      :aria-label="
        h.kind === 'point'
          ? `Routing point ${h.index + 1}`
          : h.kind === 'bend'
            ? `Move bend ${h.index + 1}`
            : `Move segment ${h.index + 1}`
      "
      :title="
        h.kind === 'point'
          ? 'Drag corner; arrow keys adjust; Delete releases this constraint'
          : h.kind === 'bend'
            ? 'Drag corner; adjacent segments stay at right angles'
            : 'Drag segment sideways; Alt ignores grid; Escape cancels'
      "
      :style="{
        visibility:
          active && active !== `${h.kind}-${h.index}` ? 'hidden' : undefined,
        transform: `translate(-50%, -50%) translate(${(active === `${h.kind}-${h.index}` && dragPosition ? dragPosition : h.point).x}px, ${(active === `${h.kind}-${h.index}` && dragPosition ? dragPosition : h.point).y}px) scale(${1 / viewport.zoom})`,
      }"
      @pointerdown="start($event, h)"
      @keydown="key($event, h)"
      @click.stop
      @dblclick.stop="
        h.kind === 'segment' &&
        emit('edit', { kind: 'insert', index: h.index, point: h.point })
      "
    >
      <span aria-hidden="true"></span>
    </button>
  </ControlLayer>
</template>
<style>
/* Selected edges are elevated by Vue Flow. Keep interactive route handles above
   their invisible hit paths; the label layer itself remains click-through. */
.vue-flow__edge-labels {
  z-index: 2000;
}
.route-handle {
  position: absolute;
  width: 24px !important;
  height: 24px !important;
  min-height: 24px !important;
  min-width: 24px !important;
  padding: 0 !important;
  border: 0 !important;
  background: transparent !important;
  pointer-events: all;
  touch-action: none;
  display: grid;
  place-items: center;
  z-index: 5;
  cursor: move;
}
.route-handle span {
  display: block;
  width: 9px;
  height: 9px;
  background: #fff;
  border: 2px solid #245c52;
  border-radius: 2px;
}
.route-handle.segment.horizontal {
  cursor: ns-resize;
}
.route-handle.segment.vertical {
  cursor: ew-resize;
}
.route-handle.segment.horizontal span {
  width: 14px;
  height: 5px;
}
.route-handle.segment.vertical span {
  width: 5px;
  height: 14px;
}
.route-handle.bend span {
  border-radius: 50%;
}
.route-handle.point span {
  border-radius: 50%;
  background: #245c52;
}
.route-handle:focus {
  outline: 2px solid #245c52;
  outline-offset: 1px;
}
@media (pointer: coarse) {
  .route-handle {
    width: 44px !important;
    height: 44px !important;
  }
}
</style>
