<script setup lang="ts">
import { computed, ref, shallowRef, watch, nextTick } from "vue";
import { User, Hand, Settings, Table2, ScrollText, Mail } from "lucide-vue-next";
import { VueFlow, type VueFlowStore } from "@vue-flow/core";
import type { DocumentDiagram, Shape } from "../../core/src/document-diagram.js";
import { wrapText } from "../../core/src/text-sizing.js";
import { alignToGuides, type AlignmentGuide } from "../../core/src/guides.js";
import type { Point, View } from "../../core/src/model.js";
import { pathLabel } from "../../core/src/routing-geometry.js";
const props = defineProps<{
  diagram: DocumentDiagram;
  selected?: string[];
  view?: View;
  grid?: number;
  connecting?: boolean;
  readonly?: boolean;
}>();
const emit = defineEmits<{
  select: [id: string, shift: boolean];
  box: [ids: string[]];
  move: [id: string, p: Point, size?: { width: number; height: number }];
  place: [p: Point];
  camera: [v: { x: number; y: number; zoom: number }];
  edit: [id: string];
}>();
const flow = shallowRef<VueFlowStore>(),
  svg = ref<SVGSVGElement>(),
  scene = ref<SVGGElement>();
const camera = ref({ x: 0, y: 0, zoom: 1 });
const drag = ref<{
  id: string;
  start: Point;
  delta: Point;
  corner?: string;
  size?: { width: number; height: number };
  collapse?: boolean;
}>();
const guides = ref<AlignmentGuide[]>([]);
const marquee = ref<{ start: Point; end: Point }>();
const selection = computed(() => new Set(props.selected));
const area = computed(() => {
  if (!marquee.value) return;
  const { start: a, end: b } = marquee.value;
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
});
function world(e: MouseEvent) {
  const box = svg.value!.getBoundingClientRect(),
    { x, y, zoom } = camera.value;
  return {
    x: (e.clientX - box.left - x) / zoom,
    y: (e.clientY - box.top - y) / zoom,
  };
}
function beginBox(e: PointerEvent) {
  if (!props.view || !e.shiftKey || e.button || !(e.target as Element).closest(".vue-flow__pane"))
    return;
  e.stopPropagation();
  e.preventDefault();
  svg.value!.setPointerCapture(e.pointerId);
  marquee.value = { start: world(e), end: world(e) };
}
function cancel() {
  guides.value = [];
  drag.value = marquee.value = undefined;
}

const marker = "arrow-" + crypto.randomUUID();
const viewport = computed(
  () => `translate(${camera.value.x} ${camera.value.y}) scale(${camera.value.zoom})`,
);
function position(s: Shape) {
  const d = drag.value && selection.value.has(s.id) ? drag.value.delta : { x: 0, y: 0 };
  return `translate(${s.x + d.x} ${s.y + d.y})`;
}
function down(e: PointerEvent, s: Shape, corner?: string) {
  if (e.button || props.readonly) return;
  const collapse = selection.value.has(s.id) && selection.value.size > 1;
  if (!collapse || e.shiftKey || props.connecting) emit("select", s.id, e.shiftKey);
  if (props.connecting || (e.shiftKey && props.view)) return;
  (e.currentTarget as Element).setPointerCapture(e.pointerId);
  drag.value = {
    id: s.id,
    start: { x: e.clientX, y: e.clientY },
    delta: { x: 0, y: 0 },
    corner,
    collapse,
  };
}
function move(e: PointerEvent) {
  if (marquee.value) marquee.value.end = world(e);
  const d = drag.value;
  if (!d) return;
  const dx = e.clientX - d.start.x,
    dy = e.clientY - d.start.y;
  if (Math.hypot(dx, dy) < 3 && !d.size && !d.delta.x && !d.delta.y) return;
  const zoom = camera.value.zoom,
    grid = props.grid;
  const snap = (v: number) => (props.view && grid ? Math.round(v / grid) * grid : v);
  const s = props.diagram.nodes.get(d.id)!;
  if (d.corner) {
    const left = d.corner.includes("w"),
      top = d.corner.includes("n");
    const width = Math.max(40, snap(s.width + (left ? -dx : dx) / zoom));
    const height = Math.max(32, snap(s.height + (top ? -dy : dy) / zoom));
    d.size = { width, height };
    d.delta = { x: left ? s.width - width : 0, y: top ? s.height - height : 0 };
    return;
  }
  let x = snap(s.x + dx / zoom),
    y = snap(s.y + dy / zoom);
  if (props.view) {
    const nodes = props.view.nodes.filter((n) => n.id === d.id || !selection.value.has(n.id));
    const result = alignToGuides({ ...props.view, nodes }, d.id, x, y, 6 / zoom);
    guides.value = result.guides;
    x = result.x;
    y = result.y;
  }
  d.delta = { x: x - s.x, y: y - s.y };
}
function end() {
  const d = drag.value,
    b = area.value;
  cancel();
  if (b) {
    emit(
      "box",
      props.diagram.shapes
        .filter(
          (n) =>
            n.x >= b.x &&
            n.y >= b.y &&
            n.x + n.width <= b.x + b.width &&
            n.y + n.height <= b.y + b.height,
        )
        .map((n) => n.id),
    );
  }
  if (!d) return;
  if (d.size || d.delta.x || d.delta.y) emit("move", d.id, d.delta, d.size);
  else if (d.collapse) emit("select", d.id, false);
}
function place(e: MouseEvent) {
  if (!props.view || !e.shiftKey) emit("place", world(e));
}
function fit() {
  const bounds = scene.value?.getBBox(),
    box = svg.value?.getBoundingClientRect();
  if (!bounds || !box || !bounds.width || !box.width) return;
  // Leave room for the directional controls around the outermost shapes.
  const pad = props.view ? 72 : 24;
  const scale = Math.min(
    1,
    (box.width - 2 * pad) / bounds.width,
    (box.height - 2 * pad) / bounds.height,
  );
  const center =
    (props.view && box.width < 600) ||
    props.readonly ||
    scale < 1 ||
    bounds.x < 10 ||
    bounds.y < 10 ||
    bounds.x + bounds.width > box.width - 10 ||
    bounds.y + bounds.height > box.height - 10;
  flow.value?.setViewport(
    center
      ? {
          x: (box.width - bounds.width * scale) / 2 - bounds.x * scale,
          y: (box.height - bounds.height * scale) / 2 - bounds.y * scale,
          zoom: scale,
        }
      : { x: 0, y: 0, zoom: 1 },
  );
}
watch(
  () => props.diagram.active.id,
  () => nextTick(fit),
);
function exportSvg() {
  const b = scene.value!.getBBox(),
    copy = svg.value!.cloneNode(true) as SVGSVGElement;
  copy.querySelector("g")!.removeAttribute("transform");
  copy.querySelectorAll(".hit").forEach((e) => e.remove());
  copy.setAttribute("viewBox", [b.x - 24, b.y - 24, b.width + 48, b.height + 48].join(" "));
  copy.setAttribute("width", String(b.width + 48));
  copy.setAttribute("height", String(b.height + 48));
  return new XMLSerializer().serializeToString(copy);
}
defineExpose({
  fit,
  cancel,
  exportSvg,
  zoom: (factor: number) => flow.value?.zoomTo(camera.value.zoom * factor),
});
function palette(type: string) {
  if (type.endsWith("Gateway")) return ["#ffedbc", "#97600c"];
  if (type === "bpmn:StartEvent") return ["#cef3e5", "#137459"];
  if (type === "bpmn:EndEvent") return ["#ffe1df", "#b54346"];
  if (type.endsWith("Event")) return ["#ede7fc", "#654796"];
  if (type === "dmn:InputData") return ["#dcf5ed", "#247263"];
  return ["#e1efff", "#285580"];
}
const marks: Record<string, string> = {
  ExclusiveGateway: "×",
  ParallelGateway: "+",
  InclusiveGateway: "○",
};
const icons: Record<string, typeof User> = {
  UserTask: User,
  ManualTask: Hand,
  ServiceTask: Settings,
  BusinessRuleTask: Table2,
  ScriptTask: ScrollText,
  SendTask: Mail,
  ReceiveTask: Mail,
};
const shapes = computed(() =>
  props.diagram.shapes.map((original) => {
    const s =
      drag.value?.id === original.id && drag.value.size
        ? { ...original, ...drag.value.size }
        : original;
    const below = /Event$|Gateway$/.test(s.type);
    const lines = wrapText(s.name, below ? 120 : s.width - 12, 12);
    return {
      ...s,
      lines,
      labelY: below ? s.height + 16 : s.height / 2 + 4 - 7 * (lines.length - 1),
    };
  }),
);
const edges = computed(() =>
  props.diagram.edges.map((e) => {
    const points = e.points;
    return {
      ...e,
      path: "M" + points.map((p) => p.x + "," + p.y).join(" L"),
      label: pathLabel(points),
    };
  }),
);
</script>
<template>
  <VueFlow
    :id="marker"
    :min-zoom="0.1"
    :max-zoom="4"
    :zoom-on-double-click="false"
    :delete-key-code="null"
    :selection-key-code="null"
    @pointerdown.capture="beginBox"
    @pane-ready="
      flow = $event;
      nextTick(fit);
    "
    @viewport-change="
      camera = $event;
      emit('camera', $event);
    "
    @pane-click="place"
  >
    <svg
      ref="svg"
      width="100%"
      height="100%"
      class="document-svg"
      font-family="system-ui, sans-serif"
      font-size="12"
      text-anchor="middle"
      @pointermove="move"
      @pointerup="end"
      @pointercancel="cancel"
    >
      <defs>
        <marker :id="marker" orient="auto" markerWidth="8" markerHeight="8" refX="8" refY="4">
          <path d="M0 0 L8 4 L0 8Z" fill="#435970" />
        </marker>
        <marker
          :id="marker + '-authority'"
          orient="auto"
          markerWidth="8"
          markerHeight="8"
          refX="7"
          refY="4"
        >
          <circle cx="4" cy="4" r="3" fill="#435970" />
        </marker>
        <marker
          :id="marker + '-knowledge'"
          orient="auto"
          markerWidth="9"
          markerHeight="9"
          refX="8"
          refY="4"
        >
          <path d="M0 0 L8 4 L0 8" stroke="#435970" fill="none" />
        </marker>
      </defs>
      <g ref="scene" :transform="viewport">
        <g
          v-for="e in edges"
          :key="e.id"
          :data-element-id="e.id"
          class="djs-element djs-connection"
          :class="{ selected: selection.has(e.id) }"
          @pointerdown.left="!readonly && emit('select', e.id, $event.shiftKey)"
        >
          <g class="djs-visual">
            <path
              :d="e.path"
              fill="none"
              :stroke="e.stroke || '#435970'"
              stroke-width="1.7"
              :stroke-dasharray="
                /Association|MessageFlow|KnowledgeRequirement|AuthorityRequirement/.test(e.type)
                  ? '5 4'
                  : undefined
              "
              :marker-end="
                e.type.endsWith('Association')
                  ? undefined
                  : 'url(#' +
                    marker +
                    (e.type === 'dmn:AuthorityRequirement'
                      ? '-authority'
                      : e.type === 'dmn:KnowledgeRequirement'
                        ? '-knowledge'
                        : '') +
                    ')'
              "
            />
            <text v-if="e.name" :x="e.label.x" :y="e.label.y - 6" fill="#21374b">
              {{ e.name }}
            </text>
          </g>
          <path :d="e.path" class="hit" stroke="transparent" stroke-width="12" fill="none" />
        </g>
        <g
          v-for="s in shapes"
          :key="s.id"
          class="djs-element djs-shape"
          :class="{ selected: selection.has(s.id) }"
          :data-element-id="s.id"
          :transform="position(s)"
          @pointerdown="down($event, s)"
          @dblclick="emit('edit', s.id)"
        >
          <g
            class="djs-visual"
            :stroke="s.stroke || palette(s.type)[1]"
            :fill="s.fill || palette(s.type)[0]"
            :stroke-width="s.type.endsWith('EndEvent') ? 4 : 1.7"
          >
            <ellipse
              v-if="s.type.endsWith('Event')"
              :cx="s.width / 2"
              :cy="s.height / 2"
              :rx="s.width / 2"
              :ry="s.height / 2"
            />
            <polygon
              v-else-if="s.type.endsWith('Gateway')"
              :points="`0,${s.height / 2} ${s.width / 2},0 ${s.width},${s.height / 2} ${s.width / 2},${s.height}`"
            />
            <path
              v-else-if="s.type === 'dmn:KnowledgeSource'"
              :d="`M0 0 H${s.width} V${s.height - 10} L${s.width / 2} ${s.height} L0 ${s.height - 10} Z`"
            />
            <path
              v-else-if="s.type === 'dmn:BusinessKnowledgeModel'"
              :d="`M12 0 H${s.width} V${s.height - 12} l-12 12 H0 V12 Z`"
            />
            <rect
              v-else
              :width="s.width"
              :height="s.height"
              :rx="s.type === 'dmn:InputData' ? s.height / 2 : s.type.endsWith('Task') ? 10 : 0"
              :fill-opacity="/Lane|Participant|SubProcess/.test(s.type) ? 0.12 : 1"
            />
            <ellipse
              v-if="s.type.includes('Intermediate')"
              :cx="s.width / 2"
              :cy="s.height / 2"
              :rx="s.width / 2 - 4"
              :ry="s.height / 2 - 4"
              fill="none"
            />
            <component
              v-if="icons[s.type.slice(5)]"
              :is="icons[s.type.slice(5)]"
              x="6"
              y="6"
              :size="15"
              color="#34485c"
            />
            <text
              v-if="marks[s.type.slice(5)]"
              :x="s.width / 2"
              :y="s.height / 2 + 9"
              font-size="32"
              stroke="none"
              fill="#34485c"
            >
              {{ marks[s.type.slice(5)] }}
            </text>
            <text :x="s.width / 2" :y="s.labelY" stroke="none" fill="#21374b">
              <tspan
                v-for="(line, index) in s.lines"
                :key="index"
                :x="s.width / 2"
                :dy="index ? 14 : 0"
              >
                {{ line }}{{ index + 1 < s.lines.length ? " " : "" }}
              </tspan>
            </text>
          </g>
          <g
            v-if="selection.has(s.id)"
            class="hit selection-outline"
            stroke="var(--accent)"
            fill="none"
            pointer-events="none"
          >
            <rect
              x="-4"
              y="-4"
              :width="s.width + 8"
              :height="s.height + 8"
              stroke-width="2"
              vector-effect="non-scaling-stroke"
            />
            <template v-if="view && selection.size === 1 && !connecting">
              <rect
                v-for="corner in ['nw', 'ne', 'sw', 'se']"
                :key="corner"
                class="resize-handle"
                :data-corner="corner"
                :x="(corner.includes('w') ? -4 : s.width + 4) - 5 / camera.zoom"
                :y="(corner.includes('n') ? -4 : s.height + 4) - 5 / camera.zoom"
                :width="10 / camera.zoom"
                :height="10 / camera.zoom"
                fill="white"
                pointer-events="all"
                :style="{ cursor: corner + '-resize' }"
                @pointerdown.stop="down($event, s, corner)"
              />
            </template>
          </g>
        </g>
        <rect
          v-if="area"
          class="hit"
          v-bind="area"
          stroke="var(--accent)"
          fill="var(--accent)"
          fill-opacity=".12"
        />
        <g v-if="guides.length" class="hit alignment-guides" stroke="var(--alignment-guide)">
          <line
            v-for="g in guides"
            :key="g.axis"
            :x1="g.axis === 'x' ? g.position : g.start"
            :x2="g.axis === 'x' ? g.position : g.end"
            :y1="g.axis === 'y' ? g.position : g.start"
            :y2="g.axis === 'y' ? g.position : g.end"
          />
        </g>
      </g>
    </svg>
  </VueFlow>
</template>
<style scoped>
.document-svg {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 5;
}
.djs-element {
  pointer-events: visiblePainted;
  touch-action: none;
  cursor: pointer;
}
.selected.djs-connection .djs-visual path {
  stroke: var(--accent);
  stroke-width: 3;
}
.djs-element text {
  user-select: none;
  pointer-events: none;
}
</style>
