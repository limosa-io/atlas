<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { connectionHit, type ConnectionPick } from "./connection-hit";
import type { ResizeParams } from "@vue-flow/node-resizer";
import { Background } from "@vue-flow/background";
import { Controls } from "@vue-flow/controls";
import {
  VueFlow,
  useVueFlow,
  type Connection,
  type Edge,
  type FlowEvents,
  type Node,
} from "@vue-flow/core";
import type { Point, Port, Routing } from "../../../packages/core/src/model.js";
import ArchiEdge from "../../../packages/diagram/src/ArchiEdge.vue";
import type { QuickChoice } from "../../../packages/diagram/src/QuickConnectArrows.vue";
import ArchiNode from "../../../packages/diagram/src/ArchiNode.vue";
import ConnectionAnchor from "../../../packages/diagram/src/ConnectionAnchor.vue";
const props = defineProps<{
  commitResize: (id: string, bounds: ResizeParams) => Promise<void>;
  nodes: Node[];
  edges: Edge[];
  gridSize?: number;
  snapToGrid: boolean;
  connecting?: boolean;
  connectStart?: string;
  endpointTarget?: string;
  isValidConnection: (connection: Connection) => boolean;
}>();
const emit = defineEmits<{
  selectionContextMenu: [event: FlowEvents["selectionContextMenu"]];
  nodeContextMenu: [event: FlowEvents["nodeContextMenu"]];
  edgeContextMenu: [event: FlowEvents["edgeContextMenu"]];
  paneContextMenu: [event: FlowEvents["paneContextMenu"]];
  moveStart: [event: FlowEvents["moveStart"]];
  nodeClick: [event: FlowEvents["nodeClick"]];
  touchNodeSelect: [id: string];
  nodeDoubleClick: [event: FlowEvents["nodeDoubleClick"]];
  selectionEnd: [event: FlowEvents["selectionEnd"]];
  edgeClick: [event: FlowEvents["edgeClick"]];
  paneClick: [event: FlowEvents["paneClick"]];
  nodeDragStart: [event: FlowEvents["nodeDragStart"]];
  nodeDrag: [event: FlowEvents["nodeDrag"]];
  nodeDragStop: [event: FlowEvents["nodeDragStop"]];
  previewConnection: [connection?: ConnectionPick];
  connect: [event: ConnectionPick];
  edgeUpdateStart: [event: FlowEvents["edgeUpdateStart"]];
  edgeUpdate: [event: FlowEvents["edgeUpdate"]];
  edgeUpdateEnd: [event: FlowEvents["edgeUpdateEnd"]];

  connectExisting: [id: string];
  quickConnect: [id: string, side: Port["side"], choice?: QuickChoice];
  rename: [id: string, value: string];
  portMove: [
    id: string,
    port: { id: string; side: Port["side"]; offset: number },
  ];
  portAdd: [id: string, port: { side: Port["side"]; offset: number }];
  endpointMove: [
    id: string,
    event: {
      end: "source" | "target";
      nodeId: string;
      side: Port["side"];
      offset: number;
    },
  ];
  labelChange: [id: string, label: Routing["label"]];
  routeEdit: [
    id: string,
    event:
      | { kind: "point" | "insert"; index: number; point: Point }
      | { kind: "path"; points: Point[] },
  ];
}>();
const { vueFlowRef, connectionStartHandle, connectionPosition, viewport } =
  useVueFlow();
const guidedHover = ref<ReturnType<typeof connectionHit>>();
type PointerLocation = { clientX: number; clientY: number } | TouchEvent;
function guidedPoint(event: PointerLocation) {
  const point = "changedTouches" in event ? event.changedTouches[0] : event;
  if (!point) return;
  if (props.connectStart)
    guidedHover.value = connectionHit(
      point,
      viewport.value.zoom,
      guidedHover.value?.boundary,
    );
}
const hoverHit = computed<ReturnType<typeof connectionHit>>((previous) => {
  if (!connectionStartHandle.value) {
    return props.connectStart ? guidedHover.value : undefined;
  }
  const bounds = vueFlowRef.value?.getBoundingClientRect();
  const { x, y } = connectionPosition.value;
  if (!bounds || !Number.isFinite(x) || !Number.isFinite(y)) return;
  return connectionHit(
    { clientX: bounds.left + x, clientY: bounds.top + y },
    viewport.value.zoom,
    previous?.boundary,
    true,
  );
});
const connectionTarget = computed(() => hoverHit.value?.id);
const candidate = computed<ConnectionPick | undefined>((old) => {
  const start = connectionStartHandle.value;
  const hit = hoverHit.value;
  const from = start?.nodeId ?? props.connectStart;
  if (!from || !hit || hit.id === from) return;
  const c: ConnectionPick =
    start?.type === "target"
      ? {
          source: hit.id,
          target: from,
          sourceHandle: hit.handle ?? null,
          targetHandle: start.id ?? null,
          boundary: hit.boundary,
        }
      : {
          source: from,
          target: hit.id,
          sourceHandle: start?.id ?? null,
          targetHandle: hit.handle ?? null,
          boundary: hit.boundary,
        };
  if (
    old &&
    old.source === c.source &&
    old.target === c.target &&
    old.sourceHandle === c.sourceHandle &&
    old.targetHandle === c.targetHandle &&
    old.boundary?.side === c.boundary?.side &&
    old.boundary?.offset === c.boundary?.offset
  )
    return old;
  return props.isValidConnection(c) ? c : undefined;
});
watch(candidate, (c) => emit("previewConnection", c));
watch(
  () => props.connectStart,
  () => {
    guidedHover.value = undefined;
  },
);
function guidedDrop(id: string, event: PointerLocation) {
  if (!props.connectStart) return false;
  guidedPoint(event);
  if (!candidate.value || candidate.value.target !== id) return false;
  emit("connect", candidate.value);
  return true;
}
function clickNode(e: FlowEvents["nodeClick"]) {
  if (!guidedDrop(e.node.id, e.event)) emit("nodeClick", e);
}
const marker = computed(() => {
  const hit = candidate.value?.boundary;
  if (!hit) return;
  const { side, offset } = hit;
  return {
    left:
      side === "left" ? "0" : side === "right" ? "100%" : offset * 100 + "%",
    top: side === "top" ? "0" : side === "bottom" ? "100%" : offset * 100 + "%",
    transform: "translate(-50%,-50%) scale(" + 1 / viewport.value.zoom + ")",
  };
});

let touchStart: { x: number; y: number } | undefined;
function startTouch(event: TouchEvent) {
  const touch = event.touches[0];
  touchStart =
    props.connecting && event.touches.length === 1 && touch
      ? { x: touch.clientX, y: touch.clientY }
      : undefined;
}
function endTouch(event: TouchEvent) {
  const start = touchStart;
  touchStart = undefined;
  const touch = event.changedTouches[0];
  if (
    !props.connecting ||
    !start ||
    !touch ||
    Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 8
  )
    return;
  const node = (event.target as Element).closest<HTMLElement>(
    ".vue-flow__node",
  );
  if (!node?.dataset.id) return;
  // Use the tap itself; browsers can suppress synthesized clicks on rapid taps.
  event.preventDefault();
  if (!guidedDrop(node.dataset.id, touch))
    emit("touchNodeSelect", node.dataset.id);
}
</script>
<template>
  <VueFlow
    @touchstart.capture="startTouch"
    @touchend.capture="endTouch"
    @selectionContextMenu="emit('selectionContextMenu', $event)"
    @nodeContextMenu="emit('nodeContextMenu', $event)"
    @edgeContextMenu="emit('edgeContextMenu', $event)"
    @paneContextMenu="emit('paneContextMenu', $event)"
    @moveStart="emit('moveStart', $event)"
    @nodeMouseEnter="guidedPoint($event.event)"
    @nodeMouseMove="guidedPoint($event.event)"
    @nodeMouseLeave="guidedHover = undefined"
    @nodeClick="clickNode"
    @nodeDoubleClick="emit('nodeDoubleClick', $event)"
    @selectionEnd="emit('selectionEnd', $event)"
    @edgeClick="emit('edgeClick', $event)"
    @paneClick="emit('paneClick', $event)"
    @nodeDragStart="emit('nodeDragStart', $event)"
    @nodeDrag="emit('nodeDrag', $event)"
    @nodeDragStop="emit('nodeDragStop', $event)"
    @connect="emit('connect', $event)"
    @edgeUpdateStart="emit('edgeUpdateStart', $event)"
    @edgeUpdate="emit('edgeUpdate', $event)"
    @edgeUpdateEnd="emit('edgeUpdateEnd', $event)"
    :nodes="nodes"
    :edges="edges"
    :snap-to-grid="snapToGrid"
    :zoom-on-double-click="!connecting"
    :snap-grid="[gridSize ?? 10, gridSize ?? 10]"
    :connection-radius="8 / viewport.zoom"
    :is-valid-connection="isValidConnection"
    :min-zoom="0.15"
    :max-zoom="3"
    :delete-key-code="null"
    selection-key-code="Shift"
    :elevate-nodes-on-select="false"
    :edge-updater-radius="10"
    ><template #node-connectionAnchor><ConnectionAnchor /></template
    ><template #node-archimate="props"
      ><ArchiNode
        v-bind="props"
        @connect-existing="emit('connectExisting', props.id)"
        @quick-connect="
          (side, choice) => emit('quickConnect', props.id, side, choice)
        "
        @rename="emit('rename', props.id, $event)"
        @port-move="emit('portMove', props.id, $event)"
        @port-add="emit('portAdd', props.id, $event)"
        :commit-resize="commitResize" />
      <span
        v-if="
          endpointTarget === props.id ||
          (candidate && connectionTarget === props.id)
        "
        class="connection-target"
        aria-hidden="true" />
      <span
        v-if="marker && connectionTarget === props.id"
        class="endpoint-drop creation-point"
        :class="{ snapped: candidate?.boundary?.offset === 0.5 }"
        :style="marker"
        aria-hidden="true" /></template
    ><template #edge-archimate="props"
      ><ArchiEdge
        v-bind="props"
        @label-change="emit('labelChange', props.id, $event)"
        @endpoint-move="emit('endpointMove', props.id, $event)"
        @route-edit="emit('routeEdit', props.id, $event)" /></template
    ><Background
      :gap="gridSize ?? 10"
      :size="1"
      pattern-color="var(--grid)" /><Controls
      position="bottom-left"
      :show-interactive="false"
  /></VueFlow>
</template>
