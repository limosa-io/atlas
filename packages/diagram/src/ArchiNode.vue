<script setup lang="ts">
defineOptions({ inheritAttrs: false });
import { computed, ref, onBeforeUnmount, watch, nextTick } from "vue";
import { figureSvg } from "./notation.js";
import { Handle, Position, useVueFlow } from "@vue-flow/core";
import { NodeResizer } from "@vue-flow/node-resizer";
import { layerColors, layerOf, humanize } from "../../core/src/model.js";
import { isConnectableType } from "../../core/src/relationships.js";
const props = defineProps<{ id: string; data: any; selected?: boolean }>();
const emit = defineEmits(["resize", "port-move", "port-add", "rename"]);
const editingName = ref(false),
  draftName = ref(""),
  nameInput = ref<HTMLInputElement>();
function startRename() {
  if (
    props.data.readOnlyLabel ||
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

const { connectionStartHandle } = useVueFlow();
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
  <NodeResizer
    v-if="selected && !data.locked"
    :is-visible="selected && !data.locked"
    :keep-aspect-ratio="/Junction$/.test(data.concept ?? '')"
    :min-width="data.minimumWidth ?? 24"
    :min-height="data.minimumHeight ?? 24"
    @resize-end="emit('resize', $event)"
  />
  <div
    class="archi-node"
    :class="{
      behavior,
      note: data.kind === 'note',
      group: data.kind === 'group',
      container: data.container || data.concept === 'Grouping',
      grouping: data.concept === 'Grouping',
      selected,
      connecting: connectionStartHandle?.type === 'source',
      'editing-ports': data.editPorts,
    }"
    :aria-label="data.label || data.concept || data.kind"
    @dblclick="data.editPorts ? addPort($event) : startRename()"
  >
    <template v-if="isConnectableType(data.concept ?? '')">
      <template v-for="side in ['left', 'right', 'top', 'bottom']" :key="side">
        <Handle
          :id="`source:${side}`"
          type="source"
          :position="side as Position"
          :class="`port-source-${side}`"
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
      :width="data.width"
      :height="data.height"
      :viewBox="`0 0 ${data.width} ${data.height}`"
      aria-hidden="true"
      v-html="figureSvg(data, data.width, data.height)"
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
.archi-node.selected {
  outline: 2px solid #245c52;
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
.vue-flow__resize-control.handle {
  width: 9px;
  height: 9px;
  background: #245c52;
  border: 1px solid white;
}
</style>

<style>
.archi-node.container {
  justify-content: flex-start;
  padding-top: 12px;
}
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
