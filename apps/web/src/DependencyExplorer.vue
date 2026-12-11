<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  humanize,
  label,
  layerColors,
  layerOf,
  relationshipTypes,
} from "../../../packages/core/src/model.js";
import {
  exploreDependencies,
  explorationView,
  type ExploreOptions,
} from "../../../packages/core/src/modeling.js";
import { plain, useEditor } from "./store";
const props = defineProps<{ root?: string }>();
const emit = defineEmits<{ saved: [id: string] }>();
const store = useEditor();
const root = ref(props.root ?? ""),
  direction = ref<ExploreOptions["direction"]>("both"),
  depth = ref(1),
  relation = ref("");
const collapsed = ref<string[]>([]),
  selected = ref(""),
  name = ref(""),
  saving = ref(false),
  error = ref("");
watch(root, () => {
  collapsed.value = [];
  selected.value = "";
});
const options = computed<ExploreOptions>(() => ({
  root: root.value,
  direction: direction.value,
  depth: depth.value,
  relationshipType: relation.value,
  collapsed: collapsed.value,
  limit: 100,
}));
const graph = computed(() => exploreDependencies(store.model, options.value));
const view = computed(() => explorationView(store.model, options.value));
const elementMap = computed(
  () => new Map(store.model.elements.map((e) => [e.id, e])),
);
const elementName = (id: string) => {
  const e = elementMap.value.get(id);
  return e ? label(e) || humanize(e.type) : id;
};
const boxes = computed(
  () => new Map(view.value.nodes.map((n) => [n.elementId!, n])),
);
const size = computed(() => ({
  width: Math.max(650, ...view.value.nodes.map((n) => n.x + n.width + 40)),
  height: Math.max(260, ...view.value.nodes.map((n) => n.y + n.height + 40)),
}));
const path = computed(() => {
  const elements = new Set<string>(),
    relationships = new Set<string>();
  let id = selected.value;
  while (id && !elements.has(id)) {
    elements.add(id);
    const p = graph.value.parents[id];
    if (!p) break;
    relationships.add(p.relationship);
    id = p.element;
  }
  return { elements, relationships };
});
const edges = computed(() =>
  store.model.relationships.filter((r) =>
    graph.value.relationships.includes(r.id),
  ),
);
function edgePath(source: string, target: string) {
  const a = boxes.value.get(source)!,
    b = boxes.value.get(target)!;
  if (source === target)
    return `M${a.x + 180},${a.y} C${a.x + 240},${a.y - 40} ${a.x + 240},${a.y + 110} ${a.x + 200},${a.y + 65}`;
  const right = b.x >= a.x;
  const x1 = a.x + (right ? 200 : 0),
    x2 = b.x + (right ? 0 : 200);
  return `M${x1},${a.y + 42} C${(x1 + x2) / 2},${a.y + 42} ${(x1 + x2) / 2},${b.y + 42} ${x2},${b.y + 42}`;
}
function toggle(id: string) {
  if (collapsed.value.includes(id))
    collapsed.value = collapsed.value.filter((x) => x !== id);
  else if (graph.value.depths[id] >= depth.value && depth.value < 6)
    depth.value++;
  else collapsed.value = [...collapsed.value, id];
}
async function save() {
  if (!graph.value.elements.length) return;
  saving.value = true;
  error.value = "";
  try {
    const next = explorationView(
      plain(store.model),
      options.value,
      name.value.trim() || `Dependencies of ${elementName(root.value)}`,
    );
    await store.apply([{ type: "putView", view: next }]);
    emit("saved", next.id);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <section class="dependency-explorer" aria-label="Dependency explorer">
    <h3>Explore dependencies</h3>
    <p class="muted">
      Explore without changing a saved diagram. Arrows retain model direction;
      paths show reachability, not formally derived ArchiMate relationships.
      This map includes element-to-element relationships.
    </p>
    <div class="explorer-filters">
      <label
        >Starting element<select v-model="root">
          <option value="">Choose an element</option>
          <option v-for="e in store.model.elements" :key="e.id" :value="e.id">
            {{ label(e) }} · {{ humanize(e.type) }}
          </option>
        </select></label
      >
      <label
        >Explore direction<select v-model="direction">
          <option value="both">Both directions</option>
          <option value="incoming">Incoming</option>
          <option value="outgoing">Outgoing</option>
        </select></label
      >
      <label
        >Maximum depth<select v-model="depth">
          <option v-for="n in 6" :key="n" :value="n">
            {{ n }} {{ n === 1 ? "step" : "steps" }}
          </option>
        </select></label
      >
      <label
        >Relationship filter<select v-model="relation">
          <option value="">All relationship types</option>
          <option v-for="r in relationshipTypes" :key="r">{{ r }}</option>
        </select></label
      >
    </div>
    <template v-if="graph.elements.length">
      <p role="status">
        {{ graph.elements.length }} elements ·
        {{ graph.relationships.length }} relationships<span
          v-if="graph.truncated"
        >
          · Limited to 100 elements; narrow the filters or choose a new starting
          element.</span
        >
      </p>
      <div
        class="explorer-map"
        tabindex="0"
        aria-label="Scrollable dependency map"
      >
        <svg
          :width="size.width"
          :height="size.height"
          role="group"
          aria-label="Dependency graph"
        >
          <defs>
            <marker
              id="explorer-arrow"
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto-start-reverse"
            >
              <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
            </marker>
          </defs>
          <path
            v-for="r in edges"
            :key="r.id"
            :d="edgePath(r.source, r.target)"
            fill="none"
            :stroke="
              path.relationships.has(r.id) ? 'var(--accent)' : 'var(--muted)'
            "
            :stroke-width="path.relationships.has(r.id) ? 3 : 1.5"
            marker-end="url(#explorer-arrow)"
          >
            <title>
              {{ elementName(r.source) }} → {{ elementName(r.target) }}:
              {{ r.type }}
            </title>
          </path>
          <g
            v-for="n in view.nodes"
            :key="n.elementId"
            :transform="`translate(${n.x},${n.y})`"
            role="button"
            tabindex="0"
            :aria-label="`Inspect ${elementName(n.elementId!)}`"
            :aria-pressed="selected === n.elementId"
            @click="selected = n.elementId!"
            @keydown.enter.prevent="selected = n.elementId!"
            @keydown.space.prevent="selected = n.elementId!"
            class="explorer-node"
          >
            <title>{{ elementName(n.elementId!) }}</title>
            <rect
              width="200"
              height="84"
              rx="5"
              :fill="layerColors[layerOf(elementMap.get(n.elementId!)!.type)]"
              :stroke="
                path.elements.has(n.elementId!)
                  ? 'var(--accent)'
                  : 'var(--border)'
              "
              :stroke-width="path.elements.has(n.elementId!) ? 3 : 1"
            />
            <text x="12" y="27" fill="#243443">
              {{ elementName(n.elementId!).slice(0, 23)
              }}{{ elementName(n.elementId!).length > 23 ? "…" : "" }}
            </text>
            <text x="12" y="48" fill="#243443" font-size="11">
              {{ humanize(elementMap.get(n.elementId!)!.type) }}
            </text>
            <text x="12" y="70" fill="#243443" font-size="11">
              {{
                collapsed.includes(n.elementId!)
                  ? "Expansion collapsed"
                  : n.elementId === root
                    ? "Starting element"
                    : `Depth ${graph.depths[n.elementId!]}`
              }}
            </text>
          </g>
        </svg>
      </div>
      <template v-if="selected && boxes.has(selected)">
        <h4>{{ elementName(selected) }}</h4>
        <div class="inline-actions">
          <button @click="toggle(selected)">
            {{
              collapsed.includes(selected)
                ? "Expand from here"
                : graph.depths[selected] >= depth && depth < 6
                  ? "Explore one level deeper"
                  : "Collapse expansion"
            }}</button
          ><button @click="root = selected">Use as starting element</button>
        </div>
        <p v-if="path.relationships.size" class="muted">
          Highlighted path:
          {{ [...path.elements].reverse().map(elementName).join(" → ") }}.
          Follow the arrows for each relationship’s direction.
        </p>
      </template>
      <details>
        <summary>Relationships and meanings ({{ edges.length }})</summary>
        <ul>
          <li v-for="r in edges" :key="r.id">
            {{ elementName(r.source) }} → {{ elementName(r.target) }} ·
            {{ r.type }}
          </li>
        </ul>
      </details>
      <label
        >New view name<input
          v-model="name"
          :placeholder="`Dependencies of ${elementName(root)}`"
      /></label>
      <button class="primary" :disabled="saving" @click="save">
        Create view from exploration
      </button>
      <p class="muted">
        Reuses the existing concepts and relationships with new occurrences. The
        original view stays unchanged.
      </p>
    </template>
    <p v-else>Choose an element to see its connections.</p>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>
<style scoped>
.explorer-filters {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
}
.explorer-filters label {
  min-width: 0;
}
.explorer-filters select {
  width: 100%;
}
.explorer-map {
  max-height: 420px;
  overflow: auto;
  border: 1px solid var(--border);
  border-radius: 6px;
  background: var(--canvas);
}
.explorer-node {
  cursor: pointer;
}
.explorer-node:focus {
  outline: none;
}
.explorer-node:focus rect {
  stroke: var(--accent);
  stroke-width: 4;
}
.explorer-node:hover rect {
  stroke: var(--accent);
}
@media (max-width: 600px) {
  .explorer-filters {
    grid-template-columns: minmax(0, 1fr);
  }
  .explorer-map {
    max-height: 300px;
  }
}
</style>
