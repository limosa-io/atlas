<script setup lang="ts">
defineOptions({ inheritAttrs: false });
import { computed, ref, shallowRef, onBeforeUnmount, watch, nextTick } from "vue";
import QuickConnectArrows from "./QuickConnectArrows.vue";
import { figureSvg } from "./notation.js";
import { Handle, Position, useVueFlow } from "@vue-flow/core";
import { NodeResizer, type OnResizeStart, type ResizeParams } from "@vue-flow/node-resizer";
import { layerColors, layerOf, humanize } from "../../core/src/model.js";
import { isConnectableType } from "../../core/src/relationships.js";
const props = defineProps<{
  id: string;
  data: any;
  selected?: boolean;
  commitResize?: (id: string, bounds: ResizeParams) => Promise<void>;
}>();
const emit = defineEmits([
  "port-move",
  "port-add",
  "rename",
  "quick-connect",
  "connect-existing",
]);
const hovered = ref(false);
const resizePreview = ref<{ width: number; height: number }>();
const pendingSize = shallowRef<ResizeParams>();
const figureSize = computed(() => resizePreview.value ?? pendingSize.value ?? props.data);
const figureWidth = computed(() => figureSize.value.width);
const figureHeight = computed(() => figureSize.value.height);
function previewResize({ params }: OnResizeStart) {
  resizePreview.value = { width: params.width, height: params.height };
}
async function finishResize({ params }: OnResizeStart) {
  resizePreview.value = undefined;
  if (!props.commitResize) return;
  // Keep the released size while routing, even if another drag begins.
  const pending = { ...params };
  pendingSize.value = pending;
  try {
    await props.commitResize(props.id, pending);
  } finally {
    if (pendingSize.value === pending) pendingSize.value = undefined;
  }
}
const editingName = ref(false),
  draftName = ref(""),
  nameInput = ref<HTMLInputElement>();
function startRename() {
  if (
    props.data.viewRef || props.data.readOnlyLabel ||
    props.data.editPorts ||
    props.data.kind === "viewReference"
  )
    return;
  draftName.value = props.data.label ?? "";
  editingName.value = true;
  nextTick(() => {
    nameInput.value?.focus();
    nameInput.value?.select();
  });
}
function finishRename() {
  if (!editingName.value) return;
  editingName.value = false;
  if (draftName.value !== props.data.label) emit("rename", draftName.value);
}

const portPreview = ref<{ id: string; side: string; offset: number }>();
const ports = computed(() =>
  (props.data.ports ?? []).map((p: any) =>
    p.id === portPreview.value?.id ? { ...p, ...portPreview.value } : p,
  ),
);
const { updateNodeInternals } = useVueFlow();
watch(
  () => JSON.stringify(ports.value),
  async () => {
    await nextTick();
    updateNodeInternals([props.id]);
  },
);
let stopPortDrag: (() => void) | undefined;
onBeforeUnmount(() => stopPortDrag?.());
function boundary(event: PointerEvent | MouseEvent, rect: DOMRect) {
  const x = Math.max(0, Math.min(1, (event.clientX - rect.x) / rect.width)),
    y = Math.max(0, Math.min(1, (event.clientY - rect.y) / rect.height));
  return [
    { side: "left", offset: y, d: x * rect.width },
    { side: "right", offset: y, d: (1 - x) * rect.width },
    { side: "top", offset: x, d: y * rect.height },
    { side: "bottom", offset: x, d: (1 - y) * rect.height },
  ].sort((a, b) => a.d - b.d)[0];
}
function addPort(e: MouseEvent) {
  if (!props.data.editPorts) return;
  const p = boundary(
    e,
    (e.currentTarget as HTMLElement).getBoundingClientRect(),
  );
  if (p.d <= 24) {
    e.stopPropagation();
    emit("port-add", { side: p.side, offset: p.offset });
  }
}
function dragPort(e: PointerEvent, port: any) {
  e.preventDefault();
  e.stopPropagation();
  stopPortDrag?.();
  const button = e.currentTarget as HTMLElement,
    rect = button.parentElement!.getBoundingClientRect();
  button.focus();
  button.setPointerCapture(e.pointerId);
  const move = (event: PointerEvent) => {
    const p = boundary(event, rect);
    portPreview.value = {
      id: port.id,
      side: p.side,
      offset: event.altKey ? p.offset : Math.round(p.offset * 20) / 20,
    };
  };
  const end = () => {
    if (portPreview.value) emit("port-move", portPreview.value);
    stopPortDrag?.();
  };
  const cancel = () => stopPortDrag?.();
  const key = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }
  };
  stopPortDrag = () => {
    button.removeEventListener("pointermove", move);
    button.removeEventListener("pointerup", end);
    button.removeEventListener("pointercancel", cancel);
    window.removeEventListener("keydown", key, true);
    portPreview.value = undefined;
    stopPortDrag = undefined;
  };
  button.addEventListener("pointermove", move);
  button.addEventListener("pointerup", end);
  button.addEventListener("pointercancel", cancel);
  window.addEventListener("keydown", key, true);
}
function keyPort(e: KeyboardEvent, port: any) {
  e.stopPropagation();
  if (e.key.startsWith("Arrow")) {
    e.preventDefault();
    emit("port-move", {
      ...port,
      offset: Math.max(
        0,
        Math.min(
          1,
          port.offset +
            (["ArrowLeft", "ArrowUp"].includes(e.key) ? -1 : 1) *
              (e.shiftKey ? 0.1 : 0.01),
        ),
      ),
    });
  }
}

const { connectionStartHandle, viewport } = useVueFlow();
// Track only the active node. A transparent overlay would intercept canvas
// clicks and prevent the pointer from reaching nearby elements.
const nearQuickConnect = ref(false);
let hoverTracking: AbortController | undefined;
function stopHoverTracking() {
  hoverTracking?.abort();
  hoverTracking = undefined;
  nearQuickConnect.value = false;
}
const showResizeControls = computed(
  () =>
    !props.data.locked &&
    !props.data.editPorts &&
    (props.selected ||
      resizePreview.value ||
      (hovered.value &&
        !editingName.value &&
        !connectionStartHandle.value &&
        !props.data.connectingElements)),
);
function enterNode(event: PointerEvent) {
  stopHoverTracking();
  hovered.value = event.pointerType !== "touch" && !event.buttons;
}
function leaveNode(event: PointerEvent) {
  hovered.value = false;
  if (event.pointerType === "touch" || event.buttons || !event.relatedTarget)
    return;
  const node = event.currentTarget as HTMLElement;
  const buttons = node.querySelectorAll(".quick-connect-arrow");
  if (!buttons.length || connectionStartHandle.value) return;

  // Measure in screen pixels so the area follows zoom and button sizing.
  const bounds = Array.from(buttons, (button) =>
    button.getBoundingClientRect(),
  );
  const left = Math.min(...bounds.map((b) => b.left)) - 6;
  const top = Math.min(...bounds.map((b) => b.top)) - 6;
  const right = Math.max(...bounds.map((b) => b.right)) + 6;
  const bottom = Math.max(...bounds.map((b) => b.bottom)) + 6;
  function inside(x: number, y: number, target: EventTarget | null) {
    return (
      x >= left &&
      x <= right &&
      y >= top &&
      y <= bottom &&
      target instanceof Element &&
      !target.closest(".vue-flow__node")
    );
  }
  if (!inside(event.clientX, event.clientY, event.relatedTarget)) return;

  nearQuickConnect.value = true;
  hoverTracking = new AbortController();
  const options = { capture: true, signal: hoverTracking.signal };
  window.addEventListener(
    "pointermove",
    (e) => {
      if (!inside(e.clientX, e.clientY, e.target)) stopHoverTracking();
    },
    options,
  );
  window.addEventListener("pointerdown", stopHoverTracking, options);
  window.addEventListener("blur", stopHoverTracking, options);
  document.addEventListener("pointerleave", stopHoverTracking, {
    signal: hoverTracking.signal,
  });
}
onBeforeUnmount(stopHoverTracking);

const background = computed(() => {
  const fill = props.data.style?.fillColor;
  if (typeof fill === "string" && /^#[a-fA-F0-9]{6}$/.test(fill)) return fill;
  if (
    fill &&
    typeof fill === "object" &&
    ["@r", "@g", "@b"].every((k) => Number.isFinite(Number(fill[k])))
  )
    return `rgb(${fill["@r"]},${fill["@g"]},${fill["@b"]})`;
  return layerColors[layerOf(props.data.concept)];
});
const behavior = computed(() =>
  /Process|Function|Interaction|Service|ValueStream/.test(props.data.concept),
);
</script>
<template>
  <div
    class="archi-node"
    @pointerleave="leaveNode"
    @pointerenter="enterNode"
    :class="{
      behavior,
      note: data.kind === 'note',
      group: data.kind === 'group',
      container: data.container || data.concept === 'Grouping',
      grouping: data.concept === 'Grouping',
      selected,
      resizable: showResizeControls,
      'near-quick-connect': nearQuickConnect,
      'quick-connect-enabled': data.canQuickConnect,
      connecting: connectionStartHandle?.type === 'source',
      'editing-ports': data.editPorts,
    }"
    :style="{
      '--connection-size': `${Math.min(12 / viewport.zoom, figureWidth / 5, figureHeight / 4)}px`,
    }"
    :aria-label="data.label || data.concept || data.kind"
    @dblclick="
      !data.connectingElements &&
      (data.editPorts ? addPort($event) : startRename())
    "
  >
    <NodeResizer
      v-if="showResizeControls"
      :keep-aspect-ratio="/Junction$/.test(data.concept ?? '')"
      :min-width="data.minimumWidth ?? 24"
      :min-height="data.minimumHeight ?? 24"
      color="#245c52"
      handle-class-name="box-resize-handle"
      line-class-name="box-resize-edge"
      @resize-start="previewResize"
      @resize="previewResize"
      @resize-end="finishResize"
    />
    <QuickConnectArrows
      v-if="data.canQuickConnect && !editingName && !resizePreview"
      v-show="!connectionStartHandle"
      :node-id="id"
      :suggestions="data.quickChoices"
      :show-connect="selected && data.singleSelected"
      @connect-existing="emit('connect-existing')"
      @choose="(side, choice) => emit('quick-connect', side, choice)"
    />
    <template v-if="isConnectableType(data.concept ?? '')">
      <template v-for="side in ['left', 'right', 'top', 'bottom']" :key="side">
        <Handle
          :id="`source:${side}`"
          type="source"
          :position="side as Position"
          :class="`port-source-${side}`"
          :title="`Drag to connect to an existing element (${side})`"
        />
        <Handle
          :id="`target:${side}`"
          type="target"
          :position="side as Position"
          :class="`port-target-${side}`"
        />
      </template>
      <template v-for="port in ports" :key="port.id">
        <Handle
          v-for="end in ['source', 'target'] as const"
          :id="`${end}:${port.id}`"
          :type="end"
          :position="port.side"
          :title="port.name || 'Connection point'"
          :style="
            port.side === 'left' || port.side === 'right'
              ? { top: `${port.offset * 100}%` }
              : { left: `${port.offset * 100}%` }
          "
          class="custom-port"
        />
      </template>
    </template>
    <template v-if="data.editPorts"
      ><button
        v-for="(port, i) in ports"
        :key="port.id"
        class="port-edit-handle nodrag nopan"
        :aria-label="`Move connection point ${Number(i) + 1}`"
        :title="port.name || 'Move connection point'"
        :style="{
          left: `${port.side === 'left' ? 0 : port.side === 'right' ? 100 : port.offset * 100}%`,
          top: `${port.side === 'top' ? 0 : port.side === 'bottom' ? 100 : port.offset * 100}%`,
        }"
        @pointerdown="dragPort($event, port)"
        @keydown="keyPort($event, port)"
        @click.stop
      >
        <span></span></button
    ></template>
    <svg
      class="node-figure"
      :width="figureWidth"
      :height="figureHeight"
      :viewBox="`0 0 ${figureWidth} ${figureHeight}`"
      aria-hidden="true"
      v-html="figureSvg(data, figureWidth, figureHeight)"
    />
    <span class="node-label label-hit-target">{{
      data.label || "Untitled"
    }}</span>
    <input
      v-if="editingName"
      ref="nameInput"
      v-model="draftName"
      class="inline-node-name nodrag nopan"
      aria-label="Rename object"
      @keydown.enter.stop.prevent="finishRename"
      @keydown.escape.stop.prevent="editingName = false"
      @keydown.stop
      @blur="finishRename"
    />
    <span v-if="resizePreview" class="resize-dimensions" aria-live="off">
      {{ Math.round(figureWidth) }} × {{ Math.round(figureHeight) }}
    </span>
    <span v-if="data.primary" class="primary-selection"
      >Alignment reference</span
    >
  </div>
</template>
<style>
.archi-node {
  width: 100%;
  height: 100%;
  min-height: 50px;
  border: 1px solid #536477;
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 15px 32px 12px 14px;
  color: #243443;
  box-sizing: border-box;
  font-family: inherit;
}
.archi-node.behavior {
  border-radius: 16px;
}
.archi-node.note {
  background: #fffcea !important;
  border-style: dashed;
}
.archi-node.group {
  background: #f3f5f799 !important;
  justify-content: flex-start;
}
.archi-node.selected,
.archi-node.resizable {
  outline: 2px solid var(--accent, #245c52);
  outline-offset: 3px;
}
.concept-icon {
  position: absolute;
  right: 7px;
  top: 7px;
  width: 25px;
  height: 24px;
}
.node-label {
  font-size: 14px;
  font-weight: 600;
  line-height: 1.35;
  overflow-wrap: anywhere;
}
.node-type {
  font-size: 10px;
  margin-top: 8px;
  color: #405262;
}
.vue-flow__handle {
  width: 8px;
  height: 8px;
  background: #245c52;
  border: 2px solid white;
}
.vue-flow__node {
  border: none !important;
  padding: 0 !important;
  background: none !important;
}
/* Keep the visible grip small while making it easy to grab at any zoom. */
.vue-flow__resize-control.handle.box-resize-handle {
  width: 24px;
  height: 24px;
  transform-origin: 0 0;
  background: transparent !important;
  border: 0;
  z-index: 2;
  touch-action: none;
}
.box-resize-handle::after {
  content: "";
  position: absolute;
  inset: 7px;
  border: 2px solid #245c52;
  border-radius: 2px;
  background: white;
}
.box-resize-handle:hover::after,
.box-resize-handle:active::after {
  background: #245c52;
}
.vue-flow__resize-control.line.box-resize-edge {
  border: 0;
  z-index: 2;
  touch-action: none;
}
.vue-flow__resize-control.line.box-resize-edge.left,
.vue-flow__resize-control.line.box-resize-edge.right {
  width: 12px;
}
.vue-flow__resize-control.line.box-resize-edge.top,
.vue-flow__resize-control.line.box-resize-edge.bottom {
  height: 12px;
}
.box-resize-edge:hover {
  background: #245c5226;
}
.resize-dimensions {
  position: absolute;
  left: 50%;
  bottom: -32px;
  transform: translateX(-50%);
  padding: 3px 7px;
  border-radius: 3px;
  background: #245c52;
  color: white;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
  pointer-events: none;
  z-index: 6;
}
@media (pointer: coarse) {
  .vue-flow__resize-control.handle.box-resize-handle {
    width: 36px;
    height: 36px;
  }
  .box-resize-handle::after {
    inset: 12px;
  }
}
</style>

<style>
.archi-node.grouping {
  border-style: dashed;
  background: #f6f7f8 !important;
}
.archi-node.container .node-type {
  margin-top: 4px;
}
</style>

<style>
.archi-node .vue-flow__handle.target {
  opacity: 0;
  pointer-events: none;
}
.archi-node .vue-flow__handle.source {
  z-index: 3;
}
.archi-node.connecting .vue-flow__handle.target {
  opacity: 1;
  pointer-events: all;
  z-index: 4;
}
.archi-node.connecting .vue-flow__handle.source {
  pointer-events: none;
}
.custom-port {
  border-radius: 2px !important;
  background: #fff !important;
  border-color: #245c52 !important;
}
</style>

<style>
.archi-node.editing-ports .vue-flow__handle {
  pointer-events: none !important;
  opacity: 0;
}
.port-edit-handle {
  position: absolute;
  transform: translate(-50%, -50%);
  width: 32px;
  min-width: 32px;
  min-height: 32px;
  height: 32px;
  padding: 0 !important;
  display: grid;
  place-items: center;
  touch-action: none;
  background: transparent !important;
  border: 0 !important;
  z-index: 6;
}
.port-edit-handle span {
  width: 10px;
  height: 10px;
  background: #fff;
  border: 2px solid #245c52;
  border-radius: 2px;
}
@media (pointer: coarse) {
  .port-edit-handle {
    width: 44px;
    min-width: 44px;
    min-height: 44px;
    height: 44px;
  }
}
</style>

<style>
.archi-node {
  padding: 0;
  border: 0;
  min-height: 0;
  background: transparent !important;
}
.archi-node.note,
.archi-node.group {
  background: transparent !important;
}
.node-figure {
  overflow: visible;
  display: block;
  pointer-events: none;
}
.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
}
.primary-selection {
  position: absolute;
  top: -22px;
  left: 0;
  padding: 2px 4px;
  background: #245c52;
  color: white;
  font-size: 10px;
  white-space: nowrap;
}
</style>

<style>
.label-hit-target {
  position: absolute;
  left: 14px;
  top: 35%;
  width: calc(100% - 48px);
  height: 30px;
  color: transparent;
  font-size: 14px;
  overflow: hidden;
  white-space: nowrap;
}
.archi-node.container .label-hit-target,
.archi-node.group .label-hit-target {
  top: 12px;
}
</style>

<style>
.inline-node-name {
  position: absolute;
  top: 15px;
  left: 8px;
  width: calc(100% - 16px);
  min-height: 36px;
  font: inherit;
  z-index: 6;
}
</style>

<style>
.archi-node.quick-connect-enabled:hover .vue-flow__handle.source,
.archi-node.quick-connect-enabled.selected .vue-flow__handle.source {
  width: var(--connection-size);
  height: var(--connection-size);
  border-width: calc(var(--connection-size) / 6);
  background: #245c52;
  cursor: crosshair;
  box-shadow: 0 0 0 calc(var(--connection-size) / 12) #245c52;
}
</style>
