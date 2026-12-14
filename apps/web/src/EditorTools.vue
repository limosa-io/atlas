<script setup lang="ts">
import { Pencil, Presentation } from "lucide-vue-next";
import { computed, ref } from "vue";
import ViewpointGuide from "./ViewpointGuide.vue";
import {
  layoutStrategies,
  type LayoutStrategy,
} from "../../../packages/core/src/layout.js";
import { figureStyle, symbolConcepts } from "../../../packages/diagram/src/notation.js";
import {
  label,
  uid,
  relationshipTypes,
  shapes,
  type Model,
  type View,
  type Occurrence,
} from "../../../packages/core/src/model.js";
import { permittedRelationships } from "../../../packages/core/src/relationships.js";
import {
  type Command,
  copyOccurrences,
} from "../../../packages/core/src/commands.js";
import {
  duplicateView,
  searchView,
  relatedCandidates,
  addRelated,
  viewpoints,
} from "../../../packages/core/src/editor.js";
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const preservePoints = defineModel<boolean>("preservePoints", {
  required: true,
});
const automaticRouting = defineModel<boolean>("automaticRouting", {
  required: true,
});
const props = defineProps<{
  model: Model;
  view: View;
  ids: string[];
  edgeIds: string[];
}>();
const emit = defineEmits<{
  change: [commands: Command[]];
  select: [mode: "all" | "similar" | "complete" | "neighbors"];
  locate: [id: string, kind: string];
  fit: [];
  zoomIn: [];
  zoomOut: [];
  error: [message: string];
  overview: [];
  powerpoint: [];
  layout: [direction: string, selected: boolean, strategy: LayoutStrategy];
}>();
const toolsPanel = ref<HTMLDetailsElement>();
function closeTools() {
  if (toolsPanel.value) {
    toolsPanel.value.open = false;
    toolsPanel.value.querySelector("summary")?.focus();
  }
}
const edgeType = ref("Association");
const edgeTypes = computed(() => {
  const n = props.view.nodes.find((n) => n.id === props.ids[0]);
  const c = props.view.connections.find((c) => c.id === props.edgeIds[0]);
  return n?.elementId && c?.relationshipId
    ? permittedRelationships(props.model, n.elementId, c.relationshipId)
    : [];
});
function line(semantic = false) {
  const source = props.ids[0],
    target = semantic ? props.edgeIds[0] : props.ids[1];
  if (!source || !target) return;
  const id = uid();
  const commands: Command[] = [];
  if (semantic) {
    const n = props.view.nodes.find((n) => n.id === source)!;
    const c = props.view.connections.find((c) => c.id === target)!;
    if (!edgeTypes.value.includes(edgeType.value)) return;
    commands.push({
      type: "putRelationship",
      relationship: {
        id,
        type: edgeType.value,
        source: n.elementId!,
        target: c.relationshipId!,
        labels: {},
        documentation: {},
        properties: {},
      },
    });
  }
  commands.push({
    type: "putConnection",
    viewId: props.view.id,
    connection: {
      id: uid(),
      kind: semantic ? "relationship" : "annotation",
      relationshipId: semantic ? id : undefined,
      source,
      target,
      sourceKind: "node",
      targetKind: semantic ? "connection" : "node",
      bendpoints: [],
      style: {},
    },
  });
  emit("change", commands);
}
const resultIndex = ref(-1);
function nextResult(delta: number) {
  if (!results.value.length) return;
  resultIndex.value =
    (resultIndex.value + delta + results.value.length) % results.value.length;
  const r = results.value[resultIndex.value];
  emit("locate", r.id, r.kind);
}
const query = ref(""),
  direction = ref("both"),
  relationshipType = ref(""),
  picked = ref<string[]>([]),
  choices = ref<Record<string, string>>({});
const layoutStrategy = ref<LayoutStrategy>("flow");
const layoutDirection = ref("RIGHT"),
  layoutSelected = ref(false),
  imageInput = ref<HTMLInputElement>();
const results = computed(() =>
  searchView(props.model, props.view, query.value),
);
const related = computed(() =>
  relatedCandidates(
    props.model,
    props.view,
    props.ids,
    direction.value,
    relationshipType.value,
  ),
);
const repeated = computed(() =>
  [
    ...new Set(
      related.value
        .filter((r) => picked.value.includes(r.id))
        .flatMap((r) => [r.source, r.target]),
    ),
  ]
    .map((id) => ({
      id,
      name: label(
        props.model.elements.find((e) => e.id === id) ?? { labels: {} },
      ),
      nodes: props.view.nodes.filter((n) => n.elementId === id),
    }))
    .filter((e) => e.nodes.length > 1),
);
const primary = computed(() =>
  props.view.nodes.find((n) => n.id === props.ids[0]),
);
const primaryStyle = computed(() => figureStyle({
  ...primary.value,
  concept: props.model.elements.find(e => e.id === primary.value?.elementId)?.type,
  diagramTheme: props.view.diagramTheme,
  container: props.view.nodes.some(n => n.parentId === primary.value?.id),
}));
const keys = computed(() =>
  [
    ...new Set(props.model.elements.flatMap((e) => Object.keys(e.properties))),
  ].sort(),
);
const legend = computed(() =>
  [
    ...new Set(
      props.view.nodes.map(
        (n) =>
          props.model.elements.find((e) => e.id === n.elementId)?.properties[
            props.view.presentation?.property ?? ""
          ] ?? "",
      ),
    ),
  ].sort(),
);
const elementName = (id: string) =>
  label(props.model.elements.find((e) => e.id === id) ?? { labels: {} });
const val = (e: Event) => (e.target as HTMLInputElement).value;
function setting(patch: Partial<View>) {
  emit("change", [
    {
      type: "putView",
      view: { ...JSON.parse(JSON.stringify(props.view)), ...patch },
    },
  ]);
}
function style(key: string, value: unknown) {
  emit(
    "change",
    props.view.nodes
      .filter((n) => props.ids.includes(n.id))
      .map((n) => ({
        type: "putOccurrence",
        viewId: props.view.id,
        node: {
          ...JSON.parse(JSON.stringify(n)),
          style: { ...n.style, [key]: value },
        },
      })),
  );
}
function resetAppearance() {
  emit(
    "change",
    props.view.nodes
      .filter((n) => props.ids.includes(n.id))
      .map((n) => ({
        type: "putOccurrence",
        viewId: props.view.id,
        node: {
          ...JSON.parse(JSON.stringify(n)),
          style: { zOrder: n.style.zOrder },
        },
      })),
  );
}
function nodes(patch: Partial<Occurrence>) {
  emit(
    "change",
    props.view.nodes
      .filter((n) => props.ids.includes(n.id))
      .map((n) => ({
        type: "putOccurrence",
        viewId: props.view.id,
        node: { ...JSON.parse(JSON.stringify(n)), ...patch },
      })),
  );
}
function annotation(kind: Occurrence["kind"], imageData?: string) {
  const node: Occurrence = {
    id: uid(),
    kind,
    label:
      kind === "viewReference"
        ? "Linked view"
        : kind === "image"
          ? "Image"
          : kind === "text"
            ? "Text"
            : "Shape",
    x: 80,
    y: 80,
    width: 240,
    height: 120,
    style: {},
    imageData,
  };
  if (kind === "viewReference")
    node.viewRef =
      props.model.views.find((v) => v.id !== props.view.id)?.id ??
      props.view.id;
  emit("change", [{ type: "putOccurrence", viewId: props.view.id, node }]);
}
async function image(e: Event) {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  if (
    !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
    file.size > 5 * 1024 * 1024
  ) {
    emit("error", "Choose a PNG, JPEG or WebP image up to 5 MB.");
    return;
  }
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
  annotation("image", data);
  (e.target as HTMLInputElement).value = "";
}
function add() {
  try {
    emit(
      "change",
      addRelated(
        plain(props.model),
        plain(props.view),
        picked.value,
        choices.value,
      ),
    );
    picked.value = [];
  } catch (e) {
    emit("error", (e as Error).message);
  }
}
function presentation(key: string, value: unknown) {
  setting({
    presentation: {
      enabled: true,
      property: "",
      ...props.view.presentation,
      [key]: value,
    },
  });
}
</script>
<template>
  <details name="canvas-tools" ref="toolsPanel" class="editor-tools">
    <summary>
      <Pencil class="mobile-only" :size="18" /><span>Edit view</span>
    </summary>
    <div class="editor-tools-panel">
      <button
        class="view-tools-close"
        @click="closeTools"
        aria-label="Close view tools"
      >
        Close
      </button>
      <div class="mobile-only">
        <button @click="emit('zoomOut')">Zoom out</button>
        <button @click="emit('zoomIn')">Zoom in</button>
      </div>
      <h3>Find in this view</h3>
      <label
        >Search names and labels<input v-model="query" type="search"
      /></label>
      <p v-if="query && !results.length" class="muted">
        No matching objects or labels.
      </p>
      <div class="tool-row">
        <button :disabled="!results.length" @click="nextResult(-1)">
          Previous result</button
        ><button :disabled="!results.length" @click="nextResult(1)">
          Next result
        </button>
      </div>
      <div class="tool-results">
        <button
          v-for="r in results"
          :key="r.id"
          @click="emit('locate', r.id, r.kind)"
        >
          {{ r.text }} · {{ r.kind }}
        </button>
      </div>
      <div class="tool-row">
        <button @click="emit('fit')" :disabled="!ids.length">
          Fit selection</button
        ><button @click="emit('overview')">Toggle overview</button>
      </div>
      <h3>Presentation</h3>
      <label>
        <input
          type="checkbox"
          :checked="view.diagramTheme === 'presentation'"
          @change="emit('change', [{
            type: 'setDiagramTheme',
            viewId: view.id,
            theme: ($event.target as HTMLInputElement).checked ? 'presentation' : 'standard'
          }])"
        />
        Use presentation theme
      </label>
      <button @click="closeTools(); emit('powerpoint')">
        <Presentation :size="16" /> Export PowerPoint slide…
      </button>
      <h3>Selection</h3>
      <div class="tool-grid">
        <button @click="emit('select', 'all')">Select all</button
        ><button :disabled="!ids.length" @click="emit('select', 'similar')">
          Select similar</button
        ><button :disabled="!ids.length" @click="emit('select', 'complete')">
          Complete selection</button
        ><button :disabled="!ids.length" @click="emit('select', 'neighbors')">
          Extend to neighbors
        </button>
      </div>
      <div class="tool-grid">
        <button
          :disabled="!ids.length"
          @click="
            emit('change', copyOccurrences(plain(model), view.id, ids, true))
          "
        >
          Copy as new concepts</button
        ><button @click="emit('change', duplicateView(plain(model), view.id))">
          Duplicate view</button
        ><button
          :disabled="!ids.length"
          @click="nodes({ locked: !primary?.locked })"
        >
          {{ primary?.locked ? "Unlock geometry" : "Lock geometry" }}</button
        ><button
          :disabled="
            !primary || !view.nodes.some((n) => n.parentId === primary?.id)
          "
          @click="nodes({ collapsed: !primary?.collapsed })"
        >
          {{ primary?.collapsed ? "Expand containers" : "Collapse containers" }}
        </button>
      </div>
      <p class="muted">
        Copy/paste reuses concepts. “Copy as new concepts” also clones internal
        relationships. Arrow keys move by 1; Shift moves by 10. F2 renames.
      </p>
      <details>
        <summary>Appearance</summary>
        <fieldset :disabled="!ids.length">
          <label
            v-if="
              symbolConcepts.includes(
                model.elements.find((e) => e.id === primary?.elementId)?.type ??
                  '',
              )
            "
            >Notation<select
              :value="primary?.style.notation ?? 'box'"
              @change="style('notation', val($event))"
            >
              <option value="box">Box with concept icon</option>
              <option value="symbol">Symbol</option>
            </select></label
          >
          <div class="tool-grid">
            <label
              >Fill color<input
                type="color"
                :value="primaryStyle.fill"
                @change="style('fillColor', val($event))" /></label
            ><label
              >Border color<input
                type="color"
                :value="primaryStyle.stroke"
                @change="style('lineColor', val($event))" /></label
            ><label
              >Text color<input
                type="color"
                :value="primaryStyle.text"
                @change="style('fontColor', val($event))" /></label
            ><label
              >Font size<input
                type="number"
                min="8"
                max="48"
                :value="primary?.style.fontSize ?? 14"
                @change="style('fontSize', Number(val($event)))" /></label
            ><label
              >Border width<input
                type="number"
                min="0.5"
                max="8"
                step="0.5"
                :value="primary?.style.lineWidth ?? 1.4"
                @change="style('lineWidth', Number(val($event)))"
            /></label>
          </div>
          <label
            >Text alignment<select
              :value="primary?.style.textAlign ?? 'left'"
              @change="style('textAlign', val($event))"
            >
              <option>left</option>
              <option>center</option>
              <option>right</option>
            </select></label
          >
          <label
            >Vertical alignment<select
              :value="primary?.style.verticalAlign ?? 'middle'"
              @change="style('verticalAlign', val($event))"
            >
              <option>top</option>
              <option>middle</option>
              <option>bottom</option>
            </select></label
          >
          <label
            ><input
              type="checkbox"
              :checked="primary?.style.bold !== false"
              @change="
                style('bold', ($event.target as HTMLInputElement).checked)
              "
            />Bold label</label
          >
          <label
            ><input
              type="checkbox"
              :checked="primary?.style.showType !== false"
              @change="
                style('showType', ($event.target as HTMLInputElement).checked)
              "
            />Show concept type</label
          >
          <button @click="resetAppearance">Reset appearance</button>
        </fieldset>
      </details>
      <details>
        <summary>Related objects</summary>
        <p class="muted">
          Choose existing relationships to display. No new model relationships
          are created.
        </p>
        <label
          >Direction<select v-model="direction">
            <option value="both">Both directions</option>
            <option value="incoming">Incoming</option>
            <option value="outgoing">Outgoing</option>
          </select></label
        >
        <label
          >Relationship filter<select v-model="relationshipType">
            <option value="">All types</option>
            <option v-for="t in relationshipTypes">{{ t }}</option>
          </select></label
        >
        <div class="tool-results">
          <label v-for="r in related" :key="r.id"
            ><input type="checkbox" :value="r.id" v-model="picked" />{{
              elementName(r.source)
            }}
            → {{ elementName(r.target) }} ({{ r.type }})</label
          >
        </div>
        <label v-for="e in repeated" :key="e.id"
          >Occurrence of {{ e.name
          }}<select v-model="choices[e.id]">
            <option disabled value="">Choose occurrence</option>
            <option v-for="(n, i) in e.nodes" :value="n.id">
              {{ i + 1 }} · {{ n.x }}, {{ n.y }}
            </option>
          </select></label
        >
        <button :disabled="!picked.length" @click="add">
          Add {{ picked.length }} selected relationships and endpoints
        </button>
      </details>
      <details>
        <summary>Layout and viewpoint</summary>
        <label
          >Grid interval<input
            type="number"
            min="1"
            max="100"
            :value="view.gridSize ?? 10"
            @change="setting({ gridSize: Number(val($event)) })"
        /></label>
        <label
          >Layout strategy<select
            v-model="layoutStrategy"
            aria-label="Layout strategy"
          >
            <option
              v-for="option in layoutStrategies"
              :key="option.id"
              :value="option.id"
            >
              {{ option.label }}
            </option>
          </select></label
        >
        <p v-if="layoutStrategy === 'archimate'">
          Stack layers from Strategy to Technology, with Motivation alongside
          and Implementation &amp; Migration below. Physical elements stay with
          Technology.
        </p>
        <label v-if="layoutStrategy === 'flow'"
          >Layout direction<select v-model="layoutDirection">
            <option value="RIGHT">Left to right</option>
            <option value="DOWN">Top to bottom</option>
            <option value="LEFT">Right to left</option>
            <option value="UP">Bottom to top</option>
          </select></label
        >
        <label
          ><input type="checkbox" v-model="layoutSelected" />Layout selected
          objects only</label
        >
        <label>
          <input type="checkbox" v-model="automaticRouting" />
          Use automatic routing and attachments for all connections
        </label>
        <label v-if="automaticRouting" class="check-label">
          <input type="checkbox" v-model="preservePoints" />
          Keep manual bends and guided points
        </label>
        <button
          @click="
            emit('layout', layoutDirection, layoutSelected, layoutStrategy)
          "
        >
          Preview layout
        </button>
        <label
          >Viewpoint guidance<input
            list="viewpoint-profiles"
            :value="view.viewpoint"
            @change="setting({ viewpoint: val($event) })" /><datalist
            id="viewpoint-profiles"
          >
            <option v-for="v in viewpoints" :value="v.name" /></datalist
        ></label>
        <label
          ><input
            type="checkbox"
            :checked="view.filterPalette"
            @change="
              setting({
                filterPalette: ($event.target as HTMLInputElement).checked,
              })
            "
          />Filter palette using guidance profile</label
        >
        <label
          ><input
            type="checkbox"
            :checked="view.ghostOutsideViewpoint"
            @change="
              setting({
                ghostOutsideViewpoint: ($event.target as HTMLInputElement)
                  .checked,
              })
            "
          />Dim concepts outside guidance profile</label
        >
        <ViewpointGuide
          :model="model"
          :view="view"
          @change="emit('change', $event)"
        />
      </details>
      <details>
        <summary>Annotations and links</summary>
        <button :disabled="ids.length !== 2" @click="line()">
          Connect two selected objects with an annotation line
        </button>
        <template v-if="ids.length && edgeIds.length"
          ><label
            >Element to relationship<select v-model="edgeType">
              <option v-for="t in edgeTypes">{{ t }}</option>
            </select></label
          ><button
            :disabled="!edgeTypes.includes(edgeType)"
            @click="line(true)"
          >
            Connect selected element to selected relationship
          </button></template
        >
        <div class="tool-grid">
          <button @click="annotation('text')">Add text</button
          ><button @click="annotation('shape')">Add shape</button
          ><button @click="annotation('viewReference')">Add view link</button
          ><button @click="imageInput?.click()">Add image</button>
        </div>
        <input
          ref="imageInput"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          @change="image"
        />
        <label v-if="primary?.kind === 'shape'"
          >Shape<select
            :value="primary.shape ?? 'rectangle'"
            @change="nodes({ shape: val($event) as Occurrence['shape'] })"
          >
            <option v-for="shape in shapes" :key="shape">{{ shape }}</option>
          </select></label
        >
        <template v-if="primary?.kind === 'shape'">
          <label
            >Rotation (degrees)<input
              type="number"
              step="any"
              :value="Number(primary.style.rotation ?? 0)"
              @change="style('rotation', Number(val($event)) % 360)"
          /></label>
          <label
            >Opacity<input
              type="range"
              min="0"
              max="1"
              step=".05"
              :value="Number(primary.style.opacity ?? 1)"
              @change="style('opacity', Number(val($event)))"
          /></label>
          <label
            >Border<select
              :value="primary.style.border ?? 'solid'"
              @change="style('border', val($event))"
            >
              <option>solid</option>
              <option>dashed</option>
              <option>none</option>
            </select></label
          >
        </template>
        <label v-if="primary?.kind === 'viewReference'"
          >Linked view<select
            :value="primary.viewRef"
            @change="nodes({ viewRef: val($event) })"
          >
            <option v-for="v in model.views" :value="v.id">
              {{ label(v) }}
            </option>
          </select></label
        >
      </details>
      <details>
        <summary>Conditional presentation</summary>
        <label
          ><input
            type="checkbox"
            :checked="view.presentation?.enabled"
            @change="
              presentation(
                'enabled',
                ($event.target as HTMLInputElement).checked,
              )
            "
          />Enable property colors</label
        >
        <label
          >Color by property<select
            :value="view.presentation?.property ?? ''"
            @change="presentation('property', val($event))"
          >
            <option value="">Choose property</option>
            <option v-for="key in keys">{{ key }}</option>
          </select></label
        >
        <label
          >Additional label property<select
            :value="view.presentation?.labelProperty ?? ''"
            @change="presentation('labelProperty', val($event))"
          >
            <option value="">None</option>
            <option v-for="key in keys">{{ key }}</option>
          </select></label
        >
        <p class="muted">
          Base appearance is retained. Missing values use neutral gray.
        </p>
        <ul v-if="view.presentation?.enabled">
          <li v-for="value in legend">{{ value || "No value" }}</li>
        </ul>
      </details>
    </div>
  </details>
</template>
<style>
.editor-tools {
  position: relative;
  font-size: 12px;
}
.editor-tools > summary {
  cursor: pointer;
  padding: 9px;
  border: 1px solid var(--border);
  border-radius: 6px;
  white-space: nowrap;
}
.editor-tools-panel {
  position: absolute;
  right: 0;
  top: 100%;
  width: min(360px, calc(100vw - 24px));
  max-height: 70dvh;
  overflow: auto;
  background: var(--panel);
  border: 1px solid var(--border);
  padding: 16px;
  z-index: 60;
  text-align: left;
  box-shadow: 0 6px 16px #24344322;
}
.editor-tools-panel h3 {
  margin: 16px 0 8px;
}
.editor-tools-panel h3:first-child {
  margin-top: 0;
}
.editor-tools-panel label {
  display: block;
  margin: 8px 0;
}
.editor-tools-panel input:not([type="checkbox"]),
.editor-tools-panel select {
  width: 100%;
  min-height: 36px;
}
.tool-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin: 8px 0;
}
.tool-row {
  display: flex;
  gap: 8px;
}
.tool-results {
  max-height: 180px;
  overflow: auto;
  display: grid;
  gap: 4px;
}
.editor-tools-panel details {
  border-top: 1px solid var(--border);
  margin-top: 12px;
  padding-top: 12px;
}
.editor-tools-panel summary {
  cursor: pointer;
}
.editor-tools-panel fieldset {
  border: 0;
  padding: 0;
  margin: 0;
}
.editor-tools-panel button {
  white-space: normal;
  min-height: 36px;
  text-align: left;
}
</style>

<style scoped>
.view-tools-close {
  position: sticky;
  top: 0;
  z-index: 1;
  display: block;
  margin-left: auto;
}
</style>
