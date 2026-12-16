<script setup lang="ts">
import {
  Table2,
  FolderTree,
  Workflow,
  ChevronRight,
  FolderOpen,
  LayoutGrid,
  MoreHorizontal,
  Plus,
  Search,
  SquareDashed,
  StickyNote,
  X,
} from "lucide-vue-next";
import { languageForView } from "../../../packages/core/src/languages.js";
import { computed, ref, watch } from "vue";
import { inViewpoint } from "../../../packages/core/src/editor.js";
import ConceptIcon from "../../../packages/diagram/src/ConceptIcon.vue";
import {
  humanize,
  label,
  layerColors,
  layerOf,
  layers,
  type Point,
} from "../../../packages/core/src/model.js";
import type { ContextTarget } from "./context-actions";
import { useEditor } from "./store";
const store = useEditor();
const navigation = defineModel<boolean>("open", { required: true });
const tab = defineModel<"model" | "palette">("tab", { required: true });
const paletteDragging = defineModel<boolean>("dragging", { required: true });
defineProps<{
  placement?: { point: Point; viewId: string };
  contextTarget?: ContextTarget;
  openContext: (
    event: MouseEvent | KeyboardEvent | TouchEvent,
    target: ContextTarget,
  ) => void;
  contextKey: (event: KeyboardEvent, target: ContextTarget) => void;
  locate: (id: string) => void;
  add: (type: string, elementId?: string) => void;
  addNote: (kind: "note" | "group") => void;
}>();
const emit = defineEmits<{ inventory: [name: string]; local: []; view: [] }>();
const query = ref(""),
  layerFilter = ref(""),
  typeFilter = ref(""),
  propertyFilter = ref("");
function resetFilters() {
  query.value =
    layerFilter.value =
    typeFilter.value =
    propertyFilter.value =
      "";
}
defineExpose({ resetFilters });
const filtered = computed(() =>
  store.model.elements.filter(
    (e) =>
      (!layerFilter.value || layerOf(e.type) === layerFilter.value) &&
      (!typeFilter.value || e.type === typeFilter.value) &&
      (!propertyFilter.value ||
        JSON.stringify(e.properties)
          .toLowerCase()
          .includes(propertyFilter.value.toLowerCase())) &&
      `${label(e)} ${e.type}`.toLowerCase().includes(query.value.toLowerCase()),
  ),
);
const paletteLayers = computed<Record<string, readonly string[]>>(() =>
  store.view.notation && store.view.notation !== "archimate"
    ? {
        [store.view.family ?? "Types"]: languageForView(store.view).palette(
          store.view.family,
        ),
      }
    : layers,
);
const matchingViews = computed(() => {
  const value =
    tab.value === "model" && !store.bpmn
      ? query.value.trim().toLowerCase()
      : "";
  const matches = (text: string) =>
    !value || text.toLowerCase().includes(value);
  return {
    views: store.model.views.filter((v) =>
      matches([label(v), v.notation ?? "Archimate", v.family].join(" ")),
    ),
    documents: store.model.references?.filter(
      (r) =>
        ["bpmn", "dmn"].includes(r.format) && matches(r.name + " " + r.format),
    ),
  };
});
// Keep the full index searchable without mounting thousands of SVG icons.
const pageSize = 60;
const limits = ref<Record<string, number>>({});
watch(
  [query, layerFilter, typeFilter, propertyFilter, () => store.model.id],
  () => (limits.value = {}),
);
const groupElements = computed(() => {
  const grouped = new Map<string, typeof filtered.value>(
    Object.keys(layers).map((k) => [k, []]),
  );
  for (const e of filtered.value) {
    const key = layerOf(e.type);
    grouped.get(key)!.push(e);
  }
  return [...grouped]
    .filter(([, items]) => items.length)
    .map(([layer, items]) => ({
      layer,
      total: items.length,
      elements: items.slice(0, limits.value[layer] ?? pageSize),
    }));
});
function startPaletteDrag(event: DragEvent, type: string, elementId?: string) {
  if (!event.dataTransfer) return;
  event.dataTransfer.setData(
    "application/x-archimate-element",
    JSON.stringify({ type, elementId }),
  );
  event.dataTransfer.effectAllowed = "copy";
  paletteDragging.value = true;
}
</script>
<template>
  <aside
    class="navigator"
    :class="{ open: navigation }"
    aria-label="Model navigation"
  >
    <div class="pane-heading">
      <h2>Workspace</h2>
      <button
        class="quiet inventory-open"
        title="Model inventory"
        aria-label="Model inventory"
        @click="emit('inventory', 'inventory')"
      >
        <Table2 :size="16" />Inventory
      </button>
      <button
        class="icon-button"
        title="Model folders"
        aria-label="Model folders"
        @click="emit('inventory', 'folders')"
      >
        <FolderTree :size="16" />
      </button>
      <button
        class="icon-button"
        aria-label="Open local projects"
        @click="emit('local')"
      >
        <FolderOpen :size="16" /></button
      ><button
        class="mobile-only icon-button"
        aria-label="Close navigation"
        @click="navigation = false"
      >
        <X :size="18" />
      </button>
    </div>
    <div class="views-heading">
      <span>Views</span
      ><button
        class="icon-button"
        title="Add view"
        aria-label="Add view"
        @click="emit('view')"
      >
        <Plus :size="16" />
      </button>
    </div>
    <div class="workspace-views">
      <div
        v-for="v in matchingViews.views"
        :key="v.id"
        class="view-row"
        :class="{ active: !store.bpmn && store.view.id === v.id }"
        @contextmenu="openContext($event, { kind: 'view', id: v.id })"
        @keydown="contextKey($event, { kind: 'view', id: v.id })"
      >
        <button
          class="view-open"
          @click="
            store.viewId = v.id;
            if (store.bpmnId) store.openBpmn();
            store.setSelection();
            navigation = false;
          "
        >
          <LayoutGrid :size="15" /><span>{{ label(v) }}</span
          ><span class="count"
            >{{ v.notation?.toUpperCase() }} {{ v.nodes.length }}</span
          >
        </button>
        <button
          class="icon-button"
          :aria-label="`Actions for view ${label(v)}`"
          :aria-expanded="
            contextTarget?.kind === 'view' && contextTarget.id === v.id
          "
          aria-haspopup="menu"
          @click.stop="openContext($event, { kind: 'view', id: v.id })"
        >
          <MoreHorizontal :size="16" />
        </button>
      </div>
      <div
        v-for="r in matchingViews.documents"
        :key="'bpmn-' + r.id"
        class="view-row"
        :class="{ active: store.bpmn?.id === r.id }"
        @contextmenu="openContext($event, { kind: 'bpmn', id: r.id })"
        @keydown="contextKey($event, { kind: 'bpmn', id: r.id })"
      >
        <button
          class="view-open"
          @click="
            store.openBpmn(r.id);
            navigation = false;
          "
        >
          <Workflow :size="15" /><span>{{ r.name }}</span
          ><span class="count">{{ r.format.toUpperCase() }}</span>
        </button>
        <button
          class="icon-button"
          :aria-label="`Actions for view ${r.name}`"
          :aria-expanded="
            contextTarget?.kind === 'bpmn' && contextTarget.id === r.id
          "
          aria-haspopup="menu"
          @click.stop="openContext($event, { kind: 'bpmn', id: r.id })"
        >
          <MoreHorizontal :size="16" />
        </button>
      </div>
    </div>
    <div v-if="store.bpmn" id="bpmn-tools" class="element-list"></div>
    <template v-else>
      <div class="pane-tabs">
        <button :class="{ active: tab === 'model' }" @click="tab = 'model'">
          Model</button
        ><button
          :class="{ active: tab === 'palette' }"
          @click="tab = 'palette'"
        >
          Add elements
        </button>
      </div>
      <div class="search">
        <Search :size="15" /><input
          v-model="query"
          aria-label="Search elements"
          :placeholder="
            tab === 'model' ? 'Find elements or diagrams…' : 'Find an element…'
          "
        />
      </div>
      <div v-if="tab === 'model'" class="filters">
        <select v-model="layerFilter" aria-label="Filter by layer">
          <option value="">All layers</option>
          <option v-for="(_, layer) in layers" :key="layer">
            {{ layer }}
          </option>
        </select>
        <details>
          <summary>More filters</summary>
          <select v-model="typeFilter" aria-label="Filter by type">
            <option value="">All types</option>
            <option
              v-for="type in Object.values(layers).flat()"
              :key="type"
              :value="type"
            >
              {{ humanize(type) }}
            </option></select
          ><input
            v-model="propertyFilter"
            aria-label="Filter by property"
            placeholder="Property or value"
          />
        </details>
      </div>
      <div class="element-list" v-if="tab === 'model'">
        <p v-if="placement" class="palette-hint">
          Use Add occurrence to place an element at the chosen position.
        </p>
        <section v-for="g in groupElements" :key="g.layer">
          <h3>
            <span
              class="layer-dot"
              :style="{ background: layerColors[g.layer] }"
            />{{ g.layer }}<span>{{ g.total }}</span>
          </h3>
          <div
            @contextmenu="openContext($event, { kind: 'element', id: e.id })"
            @keydown="contextKey($event, { kind: 'element', id: e.id })"
            v-for="e in g.elements"
            :key="e.id"
            class="element-row"
            draggable="true"
            @dragstart="startPaletteDrag($event, e.type, e.id)"
            @dragend="paletteDragging = false"
            @click="locate(e.id)"
            @dblclick="add(e.type, e.id)"
            :title="`${humanize(e.type)} · Double-click to add an occurrence`"
          >
            <ConceptIcon
              class="element-concept-icon"
              :type="e.type"
              width="24"
            />
            <button class="element-open" @click.stop="locate(e.id)">
              {{ label(e) || "Untitled" }}
            </button>
            <button
              class="icon-button"
              :aria-label="`Actions for element ${label(e)}`"
              :aria-expanded="
                contextTarget?.kind === 'element' && contextTarget.id === e.id
              "
              aria-haspopup="menu"
              @click.stop="openContext($event, { kind: 'element', id: e.id })"
            >
              <MoreHorizontal :size="16" />
            </button>
            <button
              class="inline-add"
              aria-label="Add occurrence to view"
              @click.stop="add(e.type, e.id)"
            >
              <Plus :size="14" />
            </button>
          </div>
          <button
            v-if="g.total > g.elements.length"
            @click="limits[g.layer] = g.elements.length + pageSize"
          >
            Show more {{ g.layer }} elements ({{
              g.total - g.elements.length
            }}
            remaining)
          </button>
        </section>
        <p v-if="!filtered.length" class="empty">
          No elements match these filters.
        </p>
      </div>
      <div v-else class="palette element-list">
        <p class="palette-hint">
          {{
            placement
              ? "Choose an element to add at the chosen position."
              : "Drag onto the canvas, or click to add."
          }}
        </p>
        <details
          v-for="(types, layer) in paletteLayers"
          :key="layer"
          :open="!!store.view.notation || layer === 'Business' || !!query"
        >
          <summary>
            <span
              class="layer-dot"
              :style="{ background: layerColors[layer] }"
            />{{ layer }}
            <ChevronRight
              class="palette-chevron"
              :size="16"
              aria-hidden="true"
            />
          </summary>
          <button
            v-for="type in types.filter(
              (t) =>
                humanize(t).toLowerCase().includes(query.toLowerCase()) &&
                (!store.view.filterPalette || inViewpoint(store.view, t)),
            )"
            :key="type"
            @click="add(type)"
            draggable="true"
            @dragstart="startPaletteDrag($event, type)"
            @dragend="paletteDragging = false"
          >
            <ConceptIcon class="palette-concept-icon" :type="type" width="28" />
            <span>{{ humanize(type.split(".").pop()!) }}</span>
          </button>
        </details>
        <div class="note-actions">
          <button @click="addNote('note')">
            <StickyNote :size="16" aria-hidden="true" />Note</button
          ><button @click="addNote('group')">
            <SquareDashed :size="16" aria-hidden="true" />Visual frame
          </button>
        </div>
      </div>
    </template>
    <div class="local-note">
      <FolderOpen :size="16" /><span>{{
        store.cloud
          ? "Changes sync to your cloud project."
          : "This model stays on this device until you save it to the cloud."
      }}</span>
    </div>
  </aside>
</template>
<style scoped>
.inventory-open {
  font-size: 12px;
  padding: 3px;
  gap: 4px;
  min-height: 28px;
}
.pane-heading:has(.inventory-open) {
  gap: 2px;
}
.pane-heading:has(.inventory-open) h2 {
  font-size: 12px;
}
.workspace-views {
  max-height: 30dvh;
  overflow-y: auto;
  flex-shrink: 0;
}
</style>
