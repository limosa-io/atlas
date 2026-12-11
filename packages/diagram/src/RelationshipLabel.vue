<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from "vue";
import { useVueFlow } from "@vue-flow/core";
import type { Point, Routing } from "../../core/src/model.js";
import { pathLabel } from "../../core/src/routing-geometry.js";
const props = defineProps<{
  text: string;
  position: Point;
  points: Point[];
  editable: boolean;
  label?: Routing["label"];
}>();
const emit = defineEmits<{ change: [label: Routing["label"]] }>();
const { viewport } = useVueFlow();
const preview = ref<Point>();
const position = computed(() => preview.value ?? props.position);
let cleanup: (() => void) | undefined;
onBeforeUnmount(() => cleanup?.());
function commit(p: Point) {
  const t = props.label?.t ?? 0.5;
  const anchor = pathLabel(props.points, { t, dx: 0, dy: 0 });
  emit("change", { t, dx: p.x - anchor.x, dy: p.y - anchor.y });
}
function start(event: PointerEvent) {
  if (!props.editable || event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  cleanup?.();
  const target = event.currentTarget as HTMLElement;
  target.focus();
  target.setPointerCapture(event.pointerId);
  const start = { x: event.clientX, y: event.clientY };
  const origin = { ...props.position };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== event.pointerId) return;
    preview.value = {
      x: origin.x + (e.clientX - start.x) / viewport.value.zoom,
      y: origin.y + (e.clientY - start.y) / viewport.value.zoom,
    };
  };
  const finish = (e: PointerEvent) => {
    if (e.pointerId !== event.pointerId) return;
    const p = preview.value;
    cleanup?.();
    if (p && Math.hypot(p.x - origin.x, p.y - origin.y) > 0.1) commit(p);
  };
  const cancel = () => cleanup?.();
  const key = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      cancel();
    }
  };
  cleanup = () => {
    target.removeEventListener("pointermove", move);
    target.removeEventListener("pointerup", finish);
    target.removeEventListener("pointercancel", cancel);
    target.removeEventListener("lostpointercapture", cancel);
    window.removeEventListener("keydown", key, true);
    if (target.hasPointerCapture(event.pointerId))
      target.releasePointerCapture(event.pointerId);
    preview.value = undefined;
    cleanup = undefined;
  };
  target.addEventListener("pointermove", move);
  target.addEventListener("pointerup", finish);
  target.addEventListener("pointercancel", cancel);
  target.addEventListener("lostpointercapture", cancel);
  window.addEventListener("keydown", key, true);
}
function keydown(event: KeyboardEvent) {
  if (!props.editable) return;
  const delta = {
    ArrowLeft: [-1, 0],
    ArrowRight: [1, 0],
    ArrowUp: [0, -1],
    ArrowDown: [0, 1],
  }[event.key];
  if (!delta) return;
  event.preventDefault();
  event.stopPropagation();
  const step = event.shiftKey ? 10 : 1;
  commit({
    x: props.position.x + delta[0] * step,
    y: props.position.y + delta[1] * step,
  });
}
</script>
<template>
  <span
    class="edge-label nodrag nopan"
    :class="{ 'movable-label': editable, 'moving-label': preview }"
    :tabindex="editable ? 0 : undefined"
    :role="editable ? 'button' : undefined"
    :aria-label="editable ? `Move label: ${text}` : undefined"
    :title="
      editable
        ? 'Drag to move label. Arrow keys move; Shift moves faster. Escape cancels a drag.'
        : undefined
    "
    :style="{
      transform: `translate(-50%, -50%) translate(${position.x}px,${position.y}px)`,
    }"
    @pointerdown="start"
    @keydown="keydown"
    @click.stop
    @dblclick.stop
    >{{ text }}</span
  >
</template>
<style>
.edge-label.movable-label {
  pointer-events: all;
  cursor: grab;
  touch-action: none;
  user-select: none;
}
.edge-label.movable-label:hover,
.edge-label.movable-label:focus-visible {
  outline: 1px solid #245c52;
  outline-offset: 2px;
}
.edge-label.moving-label {
  cursor: grabbing;
  outline: 1px solid #245c52;
  outline-offset: 2px;
}
</style>
