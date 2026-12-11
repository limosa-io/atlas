<script setup lang="ts">
import { Background } from "@vue-flow/background";
import { Controls } from "@vue-flow/controls";
import {
  VueFlow,
  type Connection,
  type Edge,
  type FlowEvents,
  type Node,
} from "@vue-flow/core";
import type { Point, Port, Routing } from "../../../packages/core/src/model.js";
import ArchiEdge from "../../../packages/diagram/src/ArchiEdge.vue";
import ArchiNode from "../../../packages/diagram/src/ArchiNode.vue";
import ConnectionAnchor from "../../../packages/diagram/src/ConnectionAnchor.vue";
const props = defineProps<{
  nodes: Node[];
  edges: Edge[];
  gridSize?: number;
  snapToGrid: boolean;
  connecting?: boolean;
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
  connect: [event: FlowEvents["connect"]];
  edgeUpdateStart: [event: FlowEvents["edgeUpdateStart"]];
  edgeUpdate: [event: FlowEvents["edgeUpdate"]];
  edgeUpdateEnd: [event: FlowEvents["edgeUpdateEnd"]];

  connectExisting: [id: string];
  quickConnect: [id: string, side: Port["side"]];
  rename: [id: string, value: string];
  portMove: [
    id: string,
    port: { id: string; side: Port["side"]; offset: number },
  ];
  portAdd: [id: string, port: { side: Port["side"]; offset: number }];
  resize: [id: string, event: unknown];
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
    @nodeClick="emit('nodeClick', $event)"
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
    :is-valid-connection="isValidConnection"
    :min-zoom="0.15"
    :max-zoom="3"
    :delete-key-code="null"
    selection-key-code="Shift"
    :elevate-nodes-on-select="false"
    :edge-updater-radius="10"
    fit-view-on-init
    ><template #node-connectionAnchor><ConnectionAnchor /></template
    ><template #node-archimate="props"
      ><ArchiNode
        v-bind="props"
        @connect-existing="emit('connectExisting', props.id)"
        @quick-connect="emit('quickConnect', props.id, $event)"
        @rename="emit('rename', props.id, $event)"
        @port-move="emit('portMove', props.id, $event)"
        @port-add="emit('portAdd', props.id, $event)"
        @resize="emit('resize', props.id, $event)" /></template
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
