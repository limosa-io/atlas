<script setup lang="ts">
import { useVueFlow } from "@vue-flow/core";
import { Plus, Link2 } from "lucide-vue-next";
import type { Port } from "../../core/src/model.js";
defineProps<{ showConnect?: boolean }>();
const emit = defineEmits<{
  choose: [side: Port["side"]];
  connectExisting: [];
}>();
const { viewport } = useVueFlow();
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
      :title="`Add an element ${direction.label} and connect it`"
      @pointerdown.stop
      @dblclick.stop
      @keydown.stop
      @click.stop="emit('choose', direction.side)"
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
  inset: 0;
  pointer-events: none;
  z-index: 1;
}
.quick-connect-arrow {
  position: absolute;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 36px;
  height: 36px;
  min-height: 36px;
  padding: 0;
  border: 1px solid var(--border, #b9c9c7);
  border-radius: 8px;
  background: var(--surface, #fff);
  color: var(--accent, #245c52);
  box-shadow: 0 1px 5px #172b3a26;
  visibility: hidden;
  pointer-events: none;
  cursor: pointer;
  transform: translate(-50%, -50%) scale(var(--quick-scale));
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
  top: calc(-42px * var(--quick-scale));
}
.quick-connect-arrow.bottom {
  left: 50%;
  top: calc(100% + 42px * var(--quick-scale));
}
.quick-connect-arrow.left {
  left: calc(-42px * var(--quick-scale));
  top: 50%;
}
.quick-connect-arrow.right {
  left: calc(100% + 42px * var(--quick-scale));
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
  color: #fff;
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
  background: var(--surface, #fff);
  color: var(--accent, #245c52);
  box-shadow: 0 2px 6px #172b3a26;
  font-size: 12px;
  pointer-events: auto;
  cursor: pointer;
}
.connect-existing-action:hover {
  background: var(--accent, #245c52);
  color: #fff;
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
