<script lang="ts">
import type { Port } from "../../core/src/model.js";
export type EndpointMove = Pick<Port, "side" | "offset"> & {
  end: "source" | "target";
  nodeId: string;
};
</script>
<script setup lang="ts">
import { boundaryHit, dropDistance } from "./boundary-hit.js";
import { computed, onBeforeUnmount, ref } from "vue";
import ControlLayer from "./ControlLayer.vue";
import { useVueFlow } from "@vue-flow/core";
import type { Point } from "../../core/src/model.js";
const props = defineProps<{
  camera?: {
    x: number;
    y: number;
    zoom: number;
    toWorld: (point: Point) => Point;
  };
  targets?: () => { id: string; rect: DOMRect }[];
  points: Point[];
  previewMove?: (move?: EndpointMove) => boolean;
}>();
const emit = defineEmits<{ move: [value: EndpointMove] }>();
const compatible = ref<boolean>();
const flow = props.camera ? undefined : useVueFlow();
const viewport = computed(() => props.camera ?? flow!.viewport.value);
const screenToFlowCoordinate = (p: Point) =>
  props.camera ? props.camera.toWorld(p) : flow!.screenToFlowCoordinate(p);

const active = ref<"source" | "target">();
const candidate = ref<{
  nodeId: string;
  side: "left" | "right" | "top" | "bottom";
  offset: number;
  point: Point;
}>();
const cursor = ref<Point>();
const endpoints = computed(() => [props.points[0], props.points.at(-1)!]);
const preview = computed(() => candidate.value?.point ?? cursor.value);
let cleanup: (() => void) | undefined;
function cancel() {
  if (active.value) props.previewMove?.();
  compatible.value = undefined;
  cleanup?.();
  cleanup = undefined;
  active.value = undefined;
  candidate.value = undefined;
  cursor.value = undefined;
}
onBeforeUnmount(cancel);
function locate(event: PointerEvent) {
  const prior = candidate.value;
  cursor.value = screenToFlowCoordinate({ x: event.clientX, y: event.clientY });
  candidate.value = undefined;
  let nearest = 25;
  if (props.targets) {
    for (const { id, rect } of props.targets()) {
      const hit = boundaryHit(id, rect, event, viewport.value.zoom, prior);
      const distance = Math.hypot(
        event.clientX - hit.screen.x,
        event.clientY - hit.screen.y,
      );
      if (distance > nearest) continue;
      nearest = distance;
      candidate.value = {
        nodeId: id,
        side: hit.side,
        offset: hit.offset,
        point: screenToFlowCoordinate(hit.screen),
      };
    }
    return;
  }
  for (const node of document.querySelectorAll<HTMLElement>(
    ".vue-flow__node-archimate",
  )) {
    if (!node.querySelector(".vue-flow__handle")) continue;
    const rect = node.getBoundingClientRect();
    const distance = dropDistance(node, rect, event);
    if (distance > nearest) continue;
    nearest = distance;
    const hit = boundaryHit(
      node.dataset.id!,
      rect,
      event,
      viewport.value.zoom,
      prior,
    );
    candidate.value = {
      nodeId: hit.nodeId,
      side: hit.side,
      offset: hit.offset,
      point: screenToFlowCoordinate(hit.screen),
    };
  }
}
function start(end: "source" | "target", event?: PointerEvent) {
  cancel();
  active.value = end;
  const origin = event ? { x: event.clientX, y: event.clientY } : undefined;
  let dragging = !!event;
  let moved = false;
  function move(e: PointerEvent) {
    if (origin && Math.hypot(e.clientX - origin.x, e.clientY - origin.y) > 4)
      moved = true;
    const previous = candidate.value;
    locate(e);
    const target = candidate.value;
    if (
      previous?.nodeId === target?.nodeId &&
      previous?.side === target?.side &&
      previous?.offset === target?.offset
    )
      return;
    const valid = props.previewMove?.(
      target && {
        end,
        nodeId: target.nodeId,
        side: target.side,
        offset: target.offset,
      },
    );
    compatible.value = target ? valid : undefined;
  }
  function finish(e: PointerEvent) {
    if (dragging && !moved) {
      dragging = false;
      return;
    }
    locate(e);
    const target = candidate.value;
    if (target)
      emit("move", {
        end,
        nodeId: target.nodeId,
        side: target.side,
        offset: target.offset,
      });
    cancel();
  }
  function down(e: PointerEvent) {
    if (dragging) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    moved = true;
  }
  function key(e: KeyboardEvent) {
    if (e.key === "Escape") {
      e.preventDefault();
      e.stopImmediatePropagation();
      cancel();
    }
  }
  window.addEventListener("pointermove", move, true);
  window.addEventListener("pointerup", finish, true);
  window.addEventListener("pointerdown", down, true);
  window.addEventListener("keydown", key, true);
  window.addEventListener("pointercancel", cancel);
  window.addEventListener("blur", cancel);
  cleanup = () => {
    window.removeEventListener("pointermove", move, true);
    window.removeEventListener("pointerup", finish, true);
    window.removeEventListener("pointerdown", down, true);
    window.removeEventListener("keydown", key, true);
    window.removeEventListener("pointercancel", cancel);
    window.removeEventListener("blur", cancel);
  };
}
</script>
<template>
  <path
    v-if="!camera && active && preview && !compatible"
    :d="`M${endpoints[active === 'source' ? 1 : 0].x},${endpoints[active === 'source' ? 1 : 0].y} L${preview.x},${preview.y}`"
    class="endpoint-preview"
  />
  <ControlLayer :camera="camera">
    <button
      v-for="(point, index) in endpoints"
      :key="index"
      class="endpoint-control nodrag nopan"
      v-show="!compatible"
      :class="{ active: active === (index ? 'target' : 'source') }"
      :aria-label="
        index ? 'Move target connection point' : 'Move source connection point'
      "
      title="Drag to a component edge, or click then choose a point. Escape cancels."
      :style="{
        transform: `translate(-50%, -50%) translate(${point.x}px, ${point.y}px) scale(${1 / viewport.zoom})`,
      }"
      @pointerdown.stop.prevent="start(index ? 'target' : 'source', $event)"
      @click.stop="if ($event.detail === 0) start(index ? 'target' : 'source');"
    >
      <span />
    </button>
    <span
      v-if="active && preview"
      class="endpoint-drop"
      :class="{ invalid: compatible === false }"
      :style="{
        transform: `translate(-50%, -50%) translate(${preview.x}px, ${preview.y}px) scale(${1 / viewport.zoom})`,
      }"
    />
    <span
      v-if="active"
      class="endpoint-instruction"
      :class="{ attached: compatible }"
      role="status"
      :style="{
        transform: `translate(-50%, -100%) translate(${endpoints[active === 'source' ? 0 : 1].x}px, ${endpoints[active === 'source' ? 0 : 1].y - 24 / viewport.zoom}px) scale(${1 / viewport.zoom})`,
      }"
      >{{
        compatible === false
          ? "Cannot attach here"
          : candidate
            ? "Release or click to attach here"
            : "Choose a component edge · Esc to cancel"
      }}</span
    >
  </ControlLayer>
</template>
<style>
.endpoint-control {
  position: absolute;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  background: transparent;
  display: grid;
  place-items: center;
  pointer-events: all;
  cursor: grab;
  z-index: 1005;
  touch-action: none;
}
.endpoint-control:hover,
.endpoint-control:active {
  background: transparent;
}
.endpoint-control span {
  width: 12px;
  height: 12px;
  border: 2px solid #245c52;
  border-radius: 50%;
  background: #fff;
}
.endpoint-control:hover span,
.endpoint-control.active span {
  background: #245c52;
  border-color: #fff;
  outline: 2px solid #245c52;
}
.endpoint-control:focus-visible {
  outline: 2px solid #245c52;
  border-radius: 50%;
}
.endpoint-control.active {
  cursor: grabbing;
}
.endpoint-drop {
  position: absolute;
  width: 14px;
  height: 14px;
  border: 2px solid #245c52;
  border-radius: 50%;
  background: #e2eee9;
  pointer-events: none;
  z-index: 1006;
}
.endpoint-drop.invalid {
  border-color: var(--danger, #a73535);
  background: var(--panel, white);
}
.endpoint-instruction {
  position: absolute;
  padding: 5px 8px;
  background: #fff;
  border: 1px solid #bdc8d1;
  border-radius: 5px;
  font-size: 12px;
  white-space: nowrap;
  pointer-events: none;
  z-index: 1007;
  transform-origin: bottom center;
}
.endpoint-instruction.attached {
  clip-path: inset(50%);
}
.endpoint-preview {
  fill: none;
  stroke: #245c52;
  stroke-width: 2;
  stroke-dasharray: 5 4;
  pointer-events: none;
}
@media (pointer: coarse) {
  .endpoint-control {
    width: 44px;
    height: 44px;
  }
  .endpoint-control span {
    width: 16px;
    height: 16px;
  }
}
</style>
