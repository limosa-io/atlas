<script setup lang="ts">
import { onBeforeUnmount } from "vue";
import { useVueFlow, type Position } from "@vue-flow/core";
import { Plus, Link2 } from "lucide-vue-next";
import type { Port } from "../../core/src/model.js";
const props = defineProps<{ nodeId: string; showConnect?: boolean }>();
const emit = defineEmits<{
  choose: [side: Port["side"]];
  connectExisting: [];
}>();
const flow = useVueFlow();
const { viewport } = flow;
let press: PointerEvent | undefined;
let dragging = false;

function begin(event: PointerEvent) {
  if (!event.isPrimary || event.button !== 0 || press) return;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  press = event;
  dragging = false;
}

function move(event: PointerEvent, side: Port["side"]) {
  if (press?.pointerId !== event.pointerId) return;
  const bounds = flow.vueFlowRef.value?.getBoundingClientRect();
  if (!bounds) return;
  const point = {
    x: event.clientX - bounds.left,
    y: event.clientY - bounds.top,
  };
  if (!dragging) {
    const distance = Math.hypot(
      event.clientX - press.clientX,
      event.clientY - press.clientY,
    );
    if (distance < (event.pointerType === "touch" ? 9 : 5)) return;
    dragging = true;
    const nodeId = props.nodeId,
      handleId = `source:${side}`;
    flow.startConnection(
      {
        nodeId,
        id: handleId,
        position: side as Position,
        type: "source",
        ...point,
      },
      point,
    );
    flow.emits.connectStart({ event, nodeId, handleId, handleType: "source" });
  }
  flow.updateConnection(point);
}

function finish(event?: PointerEvent) {
  if (!press || (event && press.pointerId !== event.pointerId)) return;
  press = undefined;
  if (!dragging) return;
  // Only release commits. Lost capture or a system gesture cancels the preview.
  const drop = event?.type === "pointerup" ? event : undefined;
  flow.emits.connectEnd(drop);
  flow.endConnection(drop);
}
onBeforeUnmount(() => finish());

const directions = [
  { side: "top", label: "above" },
  { side: "right", label: "to the right" },
  { side: "bottom", label: "below" },
  { side: "left", label: "to the left" },
] as const;
</script>
<template>
  <div
    class="quick-connect-arrows"
    :style="{ '--quick-scale': 1 / viewport.zoom }"
  >
    <button
      v-for="direction in directions"
      :key="direction.side"
      type="button"
      class="quick-connect-arrow nodrag nopan"
      :class="direction.side"
      :aria-label="`Add connected element ${direction.label}`"
      :title="`Click to add an element ${direction.label}, or drag to connect to another element`"
      @contextmenu.prevent.stop
      @pointerdown.stop="begin"
      @pointermove="move($event, direction.side)"
      @pointerup.stop="finish"
      @lostpointercapture="finish"
      @pointercancel="finish"
      @dblclick.stop
      @keydown.stop
      @click.stop="
        !$event.detail || !dragging ? emit('choose', direction.side) : undefined
      "
    >
      <Plus :size="18" :stroke-width="2.5" />
    </button>
    <button
      v-if="showConnect"
      type="button"
      class="connect-existing-action nodrag nopan"
      @pointerdown.stop
      @dblclick.stop
      @keydown.stop
      @click.stop="emit('connectExisting')"
      title="Choose another element in this view to connect to"
    >
      <Link2 :size="16" /> Connect to existing
    </button>
  </div>
</template>
<style>
.quick-connect-arrows {
  position: absolute;
  --quick-distance: 42px;
  inset: 0;
  pointer-events: none;
  z-index: 1;
}
.quick-connect-arrow {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  touch-action: none;
  user-select: none;
  -webkit-touch-callout: none;
  width: 36px;
  height: 36px;
  min-height: 36px;
  padding: 0;
  border: 1px solid var(--border, #b9c9c7);
  border-radius: 8px;
  background: var(--panel, #fff);
  color: var(--accent, #245c52);
  box-shadow: 0 1px 5px #172b3a26;
  visibility: hidden;
  pointer-events: none;
  cursor: pointer;
  transform: translate(-50%, -50%) scale(var(--quick-scale));
}
@media (pointer: coarse) {
  .quick-connect-arrows {
    --quick-distance: 46px;
  }
  .quick-connect-arrow {
    width: 44px;
    height: 44px;
  }
}
.quick-connect-arrow::before {
  content: "";
  position: absolute;
  /* Narrow hover bridge keeps the add button reachable without covering the dot. */
  width: 12px;
  height: 26px;
  left: 50%;
  transform: translateX(-50%);
}
.quick-connect-arrow.top::before {
  top: 100%;
}
.quick-connect-arrow.bottom::before {
  bottom: 100%;
}
.quick-connect-arrow.left::before,
.quick-connect-arrow.right::before {
  width: 26px;
  height: 12px;
  top: 50%;
  transform: translateY(-50%);
}
.quick-connect-arrow.left::before {
  left: 100%;
}
.quick-connect-arrow.right::before {
  left: auto;
  right: 100%;
}
.quick-connect-arrow.top {
  left: 50%;
  top: calc(-1 * var(--quick-distance) * var(--quick-scale));
}
.quick-connect-arrow.bottom {
  left: 50%;
  top: calc(100% + var(--quick-distance) * var(--quick-scale));
}
.quick-connect-arrow.left {
  left: calc(-1 * var(--quick-distance) * var(--quick-scale));
  top: 50%;
}
.quick-connect-arrow.right {
  left: calc(100% + var(--quick-distance) * var(--quick-scale));
  top: 50%;
}
.archi-node:hover .quick-connect-arrow,
.archi-node.selected .quick-connect-arrow,
.archi-node:focus-within .quick-connect-arrow {
  visibility: visible;
  pointer-events: auto;
}
.quick-connect-arrow:hover {
  background: var(--accent, #245c52);
  color: var(--on-accent, #fff);
}
.quick-connect-arrow:focus-visible {
  outline: 2px solid var(--accent, #245c52);
  outline-offset: 3px;
}
.connect-existing-action {
  position: absolute;
  left: 50%;
  top: calc(-88px * var(--quick-scale));
  transform: translate(-50%, -50%) scale(var(--quick-scale));
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
  padding: 8px 10px;
  min-height: 36px;
  border: 1px solid var(--accent, #245c52);
  border-radius: 6px;
  background: var(--panel, #fff);
  color: var(--accent, #245c52);
  box-shadow: 0 2px 6px #172b3a26;
  font-size: 12px;
  pointer-events: auto;
  cursor: pointer;
}
.connect-existing-action:hover {
  background: var(--accent, #245c52);
  color: var(--on-accent, #fff);
}
.connect-existing-action:focus-visible {
  outline: 2px solid var(--accent, #245c52);
  outline-offset: 3px;
}
</style>

<style>
/* Keep the active controls above neighboring boxes as they extend outward.
   Containers retain their stacking order so their children stay reachable. */
.vue-flow__node:has(
  > .archi-node.quick-connect-enabled:not(.container):is(
      :hover,
      .selected,
      :focus-within
    )
) {
  z-index: 30 !important;
}
</style>
