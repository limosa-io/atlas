<script setup lang="ts">
defineOptions({ inheritAttrs: false });
import { computed, ref } from "vue";
import {
  BaseEdge,
  useVueFlow,
  getSmoothStepPath,
  EdgeLabelRenderer,
  type Position,
} from "@vue-flow/core";
import { useRouteTransition } from "./use-route-transition.js";
import { multiplicityLabels } from "./labels.js";
import { edgeNotation } from "./edge-notation.js";
import { bridgePath, crossingGapRadius, routeBounds } from "./crossings.js";
import RelationshipLabel from "./RelationshipLabel.vue";
import EndpointControls from "./EndpointControls.vue";
import RouteControls from "./RouteControls.vue";
import { nearestRoutePoint } from "../../core/src/route-editing.js";
import { pathLabel } from "../../core/src/routing-geometry.js";
import type { Point } from "../../core/src/model.js";
const emit = defineEmits(["route-edit", "endpoint-move", "label-change"]);
const { screenToFlowCoordinate } = useVueFlow();
function insertPoint(event: MouseEvent) {
  if (!props.data?.canEdit) return;
  event.preventDefault();
  event.stopPropagation();
  const p = screenToFlowCoordinate({ x: event.clientX, y: event.clientY });
  const points = routed.value as Point[] | undefined;
  if (!points?.length) return;
  const best = nearestRoutePoint(points, p);
  if (best.distance < Infinity)
    emit("route-edit", {
      kind: "insert",
      index: best.index,
      point: best.point,
    });
}
const preview = ref<Point[]>();
const props = defineProps<{
  id: string;
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  sourcePosition?: Position;
  targetPosition?: Position;
  selected?: boolean;
  data?: any;
}>();
const endpointHandles = computed(() => {
  const points = props.data?.routing?.resolved;
  return points?.length
    ? [points[0], points.at(-1)]
    : [
        { x: props.sourceX, y: props.sourceY },
        { x: props.targetX, y: props.targetY },
      ];
});
const previewIssue = computed(() =>
  preview.value ? props.data?.routeIssue?.(preview.value) : undefined,
);
const moving = useRouteTransition(
  () => props.data?.routing?.resolved,
  () => !!props.data?.previewRouting,
);
const editingPath = computed(() => preview.value ?? props.data?.pendingPath);
const routed = computed(
  () =>
    editingPath.value ??
    moving.value ??
    props.data?.routing?.resolved ??
    props.data?.displayPoints,
);
const endLabels = computed(() =>
  multiplicityLabels(routed.value ?? [], props.data?.multiplicities),
);
const labelPosition = computed(() =>
  !editingPath.value && !moving.value && props.data?.labelPosition
    ? props.data.labelPosition
    : routed.value?.length
      ? pathLabel(routed.value, props.data?.routing?.label)
      : {
          x: (props.sourceX + props.targetX) / 2,
          y: (props.sourceY + props.targetY) / 2,
        },
);
const gapBounds = computed(() => routeBounds(routed.value ?? []));
const gaps = computed(() =>
  editingPath.value || moving.value ? [] : (props.data?.crossingGaps ?? []),
);
const path = computed(() =>
  routed.value?.length
    ? bridgePath(
        routed.value,
        editingPath.value || moving.value ? [] : props.data?.crossingBridges,
      )
    : props.data?.bendpoints?.length
      ? `M${props.sourceX},${props.sourceY} ${props.data.bendpoints.map((p: any) => `L${p.x},${p.y}`).join(" ")} L${props.targetX},${props.targetY}`
      : getSmoothStepPath(props)[0],
);
const notation = computed(() =>
  edgeNotation(
    props.data?.concept,
    props.data?.accessType,
    props.data?.isDirected,
  ),
);
const dashed = computed(() => notation.value.dash);
const endArrow = computed(() => notation.value.end);
const startArrow = computed(() => notation.value.start);
</script>
<template>
  <defs>
    <mask
      v-if="gaps.length"
      :id="`${id}-crossings`"
      maskUnits="userSpaceOnUse"
      v-bind="gapBounds"
    >
      <rect v-bind="gapBounds" fill="white" />
      <circle
        v-for="(gap, index) in gaps"
        :key="index"
        :cx="gap.x"
        :cy="gap.y"
        :r="crossingGapRadius"
        fill="black"
      />
    </mask>
    <marker
      :id="`${id}-end`"
      viewBox="0 0 12 12"
      refX="11"
      refY="6"
      markerWidth="10"
      markerHeight="10"
      orient="auto-start-reverse"
      ><path
        v-if="['Realization', 'Specialization'].includes(data?.concept)"
        d="M1 1L11 6L1 11Z"
        fill="white"
        stroke="var(--diagram-line, #536477)" /><path
        v-else-if="['Assignment', 'Triggering', 'Flow'].includes(data?.concept)"
        d="M1 1L11 6L1 11Z"
        fill="var(--diagram-line, #536477)"
        stroke="var(--diagram-line, #536477)" /><path
        v-else
        d="M2 2L10 6L2 10"
        fill="none"
        stroke="var(--diagram-line, #536477)" /></marker
    ><marker
      :id="`${id}-start`"
      viewBox="0 0 14 12"
      refX="1"
      refY="6"
      markerWidth="12"
      markerHeight="10"
      orient="auto"
      ><path
        v-if="['Composition', 'Aggregation'].includes(data?.concept)"
        d="M1 6L7 1L13 6L7 11Z"
        :fill="
          data?.concept === 'Composition'
            ? 'var(--diagram-line, #536477)'
            : 'white'
        "
        stroke="var(--diagram-line, #536477)" /><circle
        v-else-if="data?.concept === 'Assignment'"
        cx="5"
        cy="6"
        r="3"
        fill="var(--diagram-line, #536477)" /><path
        v-else
        d="M10 2L2 6L10 10"
        fill="none"
        stroke="var(--diagram-line, #536477)" /></marker></defs
  ><g @dblclick="insertPoint"
    ><BaseEdge
      :id="id"
      :path="path"
      :mask="gaps.length ? `url(#${id}-crossings)` : undefined"
      :style="{
        stroke:
          previewIssue || data?.routing?.status === 'conflict'
            ? '#a73535'
            : selected
              ? 'var(--accent, #245c52)'
              : 'var(--diagram-line, #536477)',
        strokeWidth: selected ? 2.5 : 1.4,
        strokeDasharray: dashed,
      }"
      :marker-end="endArrow ? `url(#${id}-end)` : undefined"
      :marker-start="
        ['Composition', 'Aggregation', 'Assignment'].includes(data?.concept) ||
        startArrow
          ? `url(#${id}-start)`
          : undefined
      "
    />
    <text
      v-for="item in endLabels"
      :key="item.end"
      class="uml-multiplicity"
      :x="item.x"
      :y="item.y"
      text-anchor="middle"
      dominant-baseline="central"
      font-size="12"
      fill="var(--ink, #243443)"
      stroke="var(--canvas, white)"
      stroke-width="3"
      paint-order="stroke"
      pointer-events="none"
      >{{ item.text }}</text
    ></g
  ><EdgeLabelRenderer v-if="data?.label"
    ><RelationshipLabel
      :text="data.label"
      :position="labelPosition"
      :points="
        routed ?? [
          { x: sourceX, y: sourceY },
          { x: targetX, y: targetY },
        ]
      "
      :label="data.routing?.label"
      :editable="!!data.canEdit"
      @change="emit('label-change', $event)"
    />
  </EdgeLabelRenderer>
  <EdgeLabelRenderer v-if="previewIssue">
    <span
      class="edge-label route-feedback"
      role="status"
      :style="{
        transform: `translate(-50%, 0) translate(${labelPosition.x}px,${labelPosition.y + 20}px)`,
      }"
      >{{ previewIssue }} Release to cancel this move.</span
    >
  </EdgeLabelRenderer>
  <EndpointControls
    v-if="selected && data?.canEdit && routed?.length"
    :points="data.endpointOrigin ?? data.routing.resolved"
    :preview-move="data.previewEndpoint"
    @move="emit('endpoint-move', $event)"
  />
  <RouteControls
    v-if="selected && data?.canEdit && !data.endpointOrigin && routed?.length"
    :points="data.routing.resolved"
    :pins="data.pins ?? []"
    :endpoints="endpointHandles"
    :orthogonal="data.routing.style !== 'polyline'"
    :grid-size="data.gridSize"
    @preview="preview = $event"
    @edit="emit('route-edit', $event)"
  />
</template>
<style>
.route-feedback {
  max-width: 260px;
  color: #a73535 !important;
  border: 1px solid currentColor;
}
.edge-label {
  position: absolute;
  background: var(--panel, #fff);
  padding: 3px 6px;
  font-size: 11px;
  color: var(--ink, #243443);
  border-radius: 3px;
  pointer-events: none;
}
</style>
