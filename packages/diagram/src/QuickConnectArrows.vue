<script lang="ts">
export type QuickChoice = {
  id: string;
  name: string;
  relationship: string;
  icon?: string;
  reverse?: boolean;
};
</script>
<script setup lang="ts">
import ConceptIcon from "./ConceptIcon.vue";
import { onBeforeUnmount, ref, shallowRef, nextTick } from "vue";
import { useVueFlow, type Position } from "@vue-flow/core";
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Ellipsis,
  Link2,
} from "lucide-vue-next";
import type { Port } from "../../core/src/model.js";
const props = defineProps<{
  nodeId: string;
  suggestions?: () => QuickChoice[];
  external?: boolean;
  showConnect?: boolean;
}>();
const emit = defineEmits<{
  choose: [side: Port["side"], choice?: QuickChoice];
  drag: [event: PointerEvent, side: Port["side"]];
  drop: [event?: PointerEvent];
  connectExisting: [];
}>();
const flow = props.external ? undefined : useVueFlow();
let press: PointerEvent | undefined;
let dragging = false;

const panel = ref<HTMLElement>();
const active = ref<Port["side"]>();
const choices = shallowRef<QuickChoice[]>([]);
let anchor: HTMLButtonElement | undefined;
let listeners: AbortController | undefined;
function hide() {
  listeners?.abort();
  listeners = undefined;
  if (panel.value?.matches(":popover-open")) panel.value.hidePopover();
  active.value = undefined;
  anchor = undefined;
}
async function suggest(
  event: PointerEvent | KeyboardEvent,
  side: Port["side"],
) {
  const keyboard = event instanceof KeyboardEvent;
  if (
    !keyboard &&
    (event.buttons ||
      event.pointerType === "touch" ||
      press ||
      !window.matchMedia("(any-hover: hover)").matches)
  )
    return;
  const button = event.currentTarget as HTMLButtonElement;
  if (!props.suggestions || !HTMLElement.prototype.showPopover) return;
  hide();
  choices.value = props.suggestions();
  if (!choices.value.length) return;
  anchor = button;
  active.value = side;
  await nextTick();
  const el = panel.value;
  if (!el || anchor !== button || !button.isConnected) return;
  const rect = button.getBoundingClientRect();
  // The top layer escapes canvas clipping and zoom but stays a descendant
  // of the arrow group. Its transparent padding bridges the pointer gap.
  el.showPopover();
  const width = el.offsetWidth,
    height = el.offsetHeight;
  const right = window.innerWidth - rect.right,
    left = rect.left;
  const onRight =
    side === "left"
      ? left < width && right > left
      : side === "right"
        ? right >= width || right > left
        : right >= left;
  const vertical = Math.max(left, right) < width + 4;
  const x = vertical
    ? rect.left + (rect.width - width) / 2
    : onRight
      ? rect.right - 1
      : rect.left - width + 1;
  const y = vertical
    ? rect.top > innerHeight - rect.bottom
      ? rect.top - height + 1
      : rect.bottom - 1
    : rect.top + (rect.height - height) / 2;
  el.style.left = Math.max(4, Math.min(x, innerWidth - width - 4)) + "px";
  el.style.top = Math.max(4, Math.min(y, innerHeight - height - 4)) + "px";
  listeners = new AbortController();
  const opts = { signal: listeners.signal };
  window.addEventListener("resize", hide, opts);
  window.addEventListener("blur", hide, opts);
  window.addEventListener("wheel", hide, opts);
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        if (el.contains(document.activeElement)) button.focus();
        hide();
      }
    },
    { ...opts, capture: true },
  );
  if (keyboard) el.querySelector("button")?.focus({ preventScroll: true });
}
function pick(item?: QuickChoice) {
  const side = active.value;
  hide();
  if (side) emit("choose", side, item);
}
function leave() {
  if (!panel.value?.contains(document.activeElement)) hide();
}
onBeforeUnmount(hide);

function begin(event: PointerEvent) {
  hide();
  if (!event.isPrimary || event.button !== 0 || press) return;
  (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  press = event;
  dragging = false;
}

function move(event: PointerEvent, side: Port["side"]) {
  if (press?.pointerId !== event.pointerId) return;
  const bounds = flow
    ? flow.vueFlowRef.value?.getBoundingClientRect()
    : { left: 0, top: 0 };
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
    if (!flow) return emit("drag", event, side);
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
  if (!flow) return emit("drag", event, side);
  flow.updateConnection(point);
}

function finish(event?: PointerEvent) {
  if (!press || (event && press.pointerId !== event.pointerId)) return;
  press = undefined;
  if (!dragging) return;
  // Only release commits. Lost capture or a system gesture cancels the preview.
  const drop = event?.type === "pointerup" ? event : undefined;
  if (!flow) return emit("drop", drop);
  flow.emits.connectEnd(drop);
  flow.endConnection(drop);
}
onBeforeUnmount(() => finish());

const directions = [
  { side: "top", icon: ArrowUp, label: "above" },
  { side: "right", icon: ArrowRight, label: "to the right" },
  { side: "bottom", icon: ArrowDown, label: "below" },
  { side: "left", icon: ArrowLeft, label: "to the left" },
] as const;
</script>
<template>
  <div
    class="quick-connect-arrows"
    @pointerleave="leave"
    :class="{ external, suggesting: !!active }"
    :style="{ '--quick-scale': 1 / (flow?.viewport.value.zoom ?? 1) }"
  >
    <button
      v-for="direction in directions"
      :key="direction.side"
      type="button"
      class="quick-connect-arrow nodrag nopan"
      :class="[direction.side, { suggesting: active === direction.side }]"
      @pointerenter="suggest($event, direction.side)"
      @keydown.down.prevent="suggest($event, direction.side)"
      :aria-label="`Add connected element ${direction.label}`"
      aria-description="Click for all types, press Down for quick choices or drag to connect"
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
      <component
        :is="direction.icon"
        :size="18"
        :stroke-width="2.5"
        aria-hidden="true"
      />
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
    <div
      v-if="active"
      ref="panel"
      popover="manual"
      class="quick-suggestions nodrag nopan"
      role="group"
      aria-label="Quick add"
      @pointerdown.stop
      @mousedown.stop
      @click.stop
      @dblclick.stop
      @keydown.stop
      @focusout="
        !panel?.contains($event.relatedTarget as Node | null) && hide()
      "
    >
      <div class="quick-list">
        <button
          v-for="item in choices"
          :key="item.id"
          type="button"
          :aria-label="'Add ' + item.name"
          @click.stop="pick(item)"
        >
          <i v-if="item.icon" aria-hidden="true" :class="item.icon" />
          <ConceptIcon v-else :type="item.id" />
          <span
            >{{ item.name }}<small>{{ item.relationship }}</small></span
          >
        </button>
        <button type="button" class="quick-other" @click.stop="pick()">
          <Ellipsis :size="18" aria-hidden="true" /> Other…
        </button>
      </div>
    </div>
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
.quick-connect-arrows.suggesting .quick-connect-arrow,
.quick-connect-arrows.external .quick-connect-arrow,
.archi-node.near-quick-connect .quick-connect-arrow,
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
.quick-connect-arrows .quick-suggestions {
  position: fixed;
  inset: auto;
  margin: 0;
  padding: 7px;
  border: 0;
  background: transparent;
  pointer-events: auto;
  width: min(250px, 94vw);
  color: var(--ink);
  box-sizing: border-box;
}
.quick-list {
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 4px;
  background: var(--panel);
  box-shadow: 0 6px 22px #172b3a26;
}
.quick-list button {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  gap: 10px;
  width: 100%;
  text-align: left;
  padding: 7px 8px;
  border: 0;
  background: transparent;
  color: var(--ink);
  font-size: 13px;
  font-weight: 600;
  line-height: 1.3;
}
.quick-list .quick-other {
  color: var(--accent);
  margin-top: 4px;
  min-height: 36px;
}
.quick-other svg {
  width: 28px;
}
.quick-list button:hover,
.quick-list button:focus-visible {
  background: var(--hover);
  color: var(--accent);
}
.quick-list small {
  display: block;
  font-weight: 400;
  font-size: 11px;
  color: var(--muted);
  margin-top: 2px;
}
.quick-list i {
  font-size: 21px;
  font-style: normal;
  width: 28px;
  text-align: center;
}
.quick-connect-arrow.suggesting {
  background: var(--accent);
  color: var(--on-accent, #fff);
}
</style>

<style>
/* Keep the active controls above neighboring boxes as they extend outward.
   Containers retain their stacking order so their children stay reachable. */
.vue-flow__node:has(
  > .archi-node.quick-connect-enabled:not(.container):is(
      :hover,
      .near-quick-connect,
      .selected,
      :focus-within
    )
) {
  z-index: 30 !important;
}
</style>
