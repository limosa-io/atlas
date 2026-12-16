<script setup lang="ts">
import ConnectionDirection from "./ConnectionDirection.vue";
import { propertyText } from "../../../packages/core/src/schemas.js";

import {
  Activity,
  AlignHorizontalJustifyStart,
  Copy,
  LayoutGrid,
  Plus,
  Trash2,
  X,
} from "lucide-vue-next";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import {
  languageForView,
  languageOf,
} from "../../../packages/core/src/languages.js";
import { figureStyle } from "../../../packages/diagram/src/notation.js";
import { reconnectRelationship } from "../../../packages/core/src/commands.js";
import {
  emptyModel,
  humanize,
  label,
  layerColors,
  layerOf,
  type Routing,
} from "../../../packages/core/src/model.js";
import {
  descendants,
  dissolveContainer,
} from "../../../packages/core/src/nesting.js";
import { permittedRelationships } from "../../../packages/core/src/relationships.js";
import { conceptHints } from "../../../packages/core/src/modeling-help.js";
import ViewpointGuide from "./ViewpointGuide.vue";
import PortInspector from "./PortInspector.vue";
import RoutingInspector from "./RoutingInspector.vue";
import { plain, useEditor } from "./store";
import { storeToRefs } from "pinia";
const store = useEditor();
const preservePoints = defineModel<boolean>("preservePoints", {
  required: true,
});
const inspector = defineModel<boolean>("open", { required: true });
const showNestingLines = defineModel<boolean>("nestingLines", {
  required: true,
});
const portEditing = defineModel<boolean>("portEditing", { required: true });
const snapToGrid = defineModel<boolean>("snapToGrid", { required: true });
const props = defineProps<{
  apply: typeof store.apply;
  endpointName: (id: string) => string;
  requestNest: (ids: string[], parentId?: string) => void;
  openViewReference: (id: string) => void;
  duplicate: () => void;
  remove: () => Promise<void>;
  analysis: (id?: string) => Promise<void>;
  requestDelete: (id: string) => void;
  setRouting: (id: string, routing: Routing) => void;
  reroute: (preservePoints: boolean, id?: string) => void;
}>();
const emit = defineEmits<{
  dialog: [name: string];
  createConnected: [id: string];
  relationshipLabelPreview: [draft: { id: string; value: string } | undefined];
}>();
const { selectedNode, selectedElement, connection, relationship } =
  storeToRefs(store);
const reverseReason = computed(() => {
  const r = relationship.value;
  if (!r) return;
  if (r.endpoints?.length)
    return "Cannot reverse a relationship with explicit endpoint roles.";
  if (
    !permittedRelationships(store.model, r.target, r.source, r.id).includes(
      r.type,
    )
  )
    return humanize(r.type) + " is unavailable in the opposite direction.";
});
function reverseSelected() {
  const r = relationship.value;
  if (!r || reverseReason.value) return;
  return props.apply(
    reconnectRelationship(plain(store.model), r.id, r.target, r.source),
  );
}
function endpointLabel(id: string) {
  const concept =
    store.model.elements.find((e) => e.id === id) ??
    store.model.relationships.find((r) => r.id === id);
  return concept ? label(concept) || humanize(concept.type) : id;
}
async function detail(id?: string) {
  const e = selectedElement.value;
  if (!e) return;
  const view = emptyModel(label(e)).views[0];
  view.labels.en = label(e) + " detail";
  await props.apply([
    ...(id === undefined ? [{ type: "putView" as const, view }] : []),
    {
      type: "putElement",
      element: {
        ...plain(e),
        detailViewId: id === undefined ? view.id : id || undefined,
      },
    },
  ]);
  if (id === undefined && store.model.views.some((v) => v.id === view.id))
    store.viewId = view.id;
}
function locateElement(view: typeof store.view) {
  const occurrence = view.nodes.find(
    (n) => n.elementId === selectedElement.value?.id,
  );
  if (!occurrence) return;
  store.viewId = view.id;
  store.setSelection([occurrence.id]);
}
const apply = props.apply;
let labelDraft: { id: string; value: string } | undefined;
function previewRelationshipLabel(value: string) {
  if (!relationship.value) return;
  labelDraft = { id: relationship.value.id, value };
  emit("relationshipLabelPreview", labelDraft);
}
function clearLabelPreview() {
  labelDraft = undefined;
  emit("relationshipLabelPreview", undefined);
}
async function commitRelationshipLabel(value: string) {
  const r = relationship.value;
  if (!r) return;
  const draft = labelDraft;
  try {
    if (value !== label(r))
      await apply([
        {
          type: "putRelationship",
          relationship: { ...plain(r), labels: { ...r.labels, en: value } },
        },
      ]);
  } finally {
    if (labelDraft === draft) clearLabelPreview();
  }
}
watch(() => relationship.value?.id, clearLabelPreview);
onBeforeUnmount(clearLabelPreview);

const propertyName = ref(""),
  propertyValue = ref("");
const elementViews = computed(() =>
  store.model.views.filter((v) =>
    v.nodes.some((n) => n.elementId === selectedElement.value?.id),
  ),
);
function setName(value: string) {
  if (selectedElement.value)
    void apply([
      {
        type: "putElement",
        element: {
          ...plain(selectedElement.value),
          labels: { ...selectedElement.value.labels, en: value },
        },
      },
    ]);
  else if (selectedNode.value)
    void apply([
      {
        type: "putOccurrence",
        viewId: store.view.id,
        node: { ...plain(selectedNode.value), label: value },
      },
    ]);
}
function setDocumentation(value: string) {
  if (selectedElement.value)
    void apply([
      {
        type: "putElement",
        element: {
          ...plain(selectedElement.value),
          documentation: { ...selectedElement.value.documentation, en: value },
        },
      },
    ]);
}
function setGeometry(key: "x" | "y" | "width" | "height", value: string) {
  const id = selectedNode.value?.id;
  const viewId = store.view.id;
  if (!id) return;
  // Resolve the node after earlier field edits have finished routing.
  void apply((model) => {
    const view = model.views.find((v) => v.id === viewId);
    const node = view?.nodes.find((n) => n.id === id);
    if (!view || !node) throw Error("The selected object no longer exists.");
    let size = Number(value);
    if (key === "width" || key === "height") {
      const axis = key === "width" ? "x" : "y";
      for (const child of view.nodes)
        if (child.parentId === id)
          size = Math.max(size, child[axis] + child[key] + 24);
    }
    return [{ type: "putOccurrence", viewId, node: { ...node, [key]: size } }];
  });
}
function moveMessage(offset: number) {
  const view = plain(store.view),
    list = view.connections;
  const index = list.findIndex((c) => c.id === connection.value?.id);
  let target = index + offset;
  while (list[target] && list[target].messageY === undefined) target += offset;
  if (index < 0 || !list[target]) return;
  [list[index], list[target]] = [list[target], list[index]];
  void props.apply([{ type: "putView", view }]);
}
function editField(field: string, value: string) {
  const e = selectedElement.value,
    r = relationship.value;
  if (e)
    void props.apply([
      {
        type: "putElement",
        element: {
          ...plain(e),
          properties: { ...e.properties, [field]: value },
        },
      },
    ]);
  else if (r)
    // Resolve inside the command queue so rapid edits preserve both ends.
    void props.apply((model) => {
      const current = model.relationships.find((item) => item.id === r.id);
      if (!current) return [];
      return [
        {
          type: "putRelationship",
          relationship: {
            ...current,
            properties: { ...current.properties, [field]: value },
          },
        },
      ];
    });
}
async function addProperty() {
  if (!selectedElement.value || !propertyName.value.trim()) return;
  await apply([
    {
      type: "putElement",
      element: {
        ...plain(selectedElement.value),
        properties: {
          ...selectedElement.value.properties,
          [propertyName.value]: propertyValue.value,
        },
      },
    },
  ]);
  propertyName.value = "";
  propertyValue.value = "";
}
function reconnectOptions(side: "source" | "target") {
  const r = relationship.value;
  if (!r) return [];
  return [...store.model.elements, ...store.model.relationships].filter(
    (e) =>
      e.id === r[side] ||
      permittedRelationships(
        store.model,
        side === "source" ? e.id : r.source,
        side === "target" ? e.id : r.target,
        r.id,
      ).includes(r.type),
  );
}
const parentChoices = computed(() =>
  selectedNode.value
    ? store.view.nodes.filter(
        (n) =>
          n.kind !== "note" &&
          !descendants(store.view, [selectedNode.value!.id]).has(n.id),
      )
    : [],
);
</script>
<template>
  <aside
    class="inspector"
    :class="{ open: inspector }"
    aria-label="Properties inspector"
  >
    <div class="pane-heading">
      <h2>Properties</h2>
      <button
        class="mobile-only icon-button"
        aria-label="Close properties"
        @click="inspector = false"
      >
        <X :size="18" />
      </button>
    </div>
    <template v-if="selectedNode"
      ><div class="selection-kind">
        <span
          class="layer-dot"
          :style="{
            background: layerColors[layerOf(selectedElement?.type ?? '')],
          }"
        />{{
          selectedElement
            ? humanize(selectedElement.type)
            : humanize(selectedNode.kind)
        }}
      </div>
      <label
        >Name<input
          :value="selectedElement ? label(selectedElement) : selectedNode.label"
          @change="setName(($event.target as HTMLInputElement).value)" /></label
      ><label v-if="selectedElement"
        >Documentation<textarea
          rows="4"
          :value="selectedElement.documentation.en ?? ''"
          @change="
            setDocumentation(($event.target as HTMLTextAreaElement).value)
          "
          placeholder="Describe this element…"
        />
      </label>
      <template v-if="selectedElement">
        <label
          v-for="field in languageOf(selectedElement.type).fields(
            selectedElement.type,
          )"
          :key="field"
          >{{ field }}
          <textarea
            :value="propertyText(selectedElement.properties[field])"
            rows="2"
            @change="
              editField(field, ($event.target as HTMLTextAreaElement).value)
            "
          />
        </label>
        <button
          v-for="doc in store.model.references?.filter(
            (r) =>
              r.elementIds.includes(selectedElement!.id) &&
              ['bpmn', 'dmn'].includes(r.format),
          )"
          :key="doc.id"
          @click="store.openBpmn(doc.id)"
        >
          Open {{ doc.name }}
        </button>
        <details v-if="conceptHints[selectedElement.type]" class="concept-help">
          <summary>When to use {{ humanize(selectedElement.type) }}</summary>
          <p>{{ conceptHints[selectedElement.type] }}</p>
        </details>
      </template>
      <details v-if="selectedElement">
        <summary>Detail view</summary>
        <select
          aria-label="Detail view"
          :value="selectedElement.detailViewId ?? ''"
          @change="detail(($event.target as HTMLSelectElement).value)"
        >
          <option value="">None</option>
          <option v-for="v in store.model.views" :value="v.id">
            {{ label(v) }}
          </option>
        </select>
        <button @click="detail()">Create detail view</button>
      </details>
      <button
        v-if="selectedNode.viewRef || selectedElement?.detailViewId"
        @click="openViewReference(selectedNode.id)"
      >
        Open linked view
      </button>
      <h3>Position and appearance</h3>
      <div class="geometry">
        <label v-for="key in ['x', 'y', 'width', 'height'] as const" :key="key"
          >{{ humanize(key)
          }}<input
            type="number"
            :disabled="selectedNode.locked"
            :value="selectedNode[key]"
            @change="
              setGeometry(key, ($event.target as HTMLInputElement).value)
            "
        /></label>
      </div>
      <label
        >Fill color<input
          type="color"
          :value="
            figureStyle({
              ...selectedNode,
              concept: selectedElement?.type,
              diagramTheme: store.view.diagramTheme,
              container: store.view.nodes.some(
                (n) => n.parentId === selectedNode!.id,
              ),
            }).fill
          "
          @change="
            apply([
              {
                type: 'putOccurrence',
                viewId: store.view.id,
                node: {
                  ...plain(selectedNode!),
                  style: {
                    ...selectedNode!.style,
                    fillColor: ($event.target as HTMLInputElement).value,
                  },
                },
              },
            ])
          "
      /></label>
      <div class="inline-actions">
        <button @click="duplicate"><Copy :size="14" />Duplicate</button
        ><button @click="remove"><Trash2 :size="14" />Remove from view</button>
      </div>
      <button
        v-if="store.selected.length > 1"
        @click="
          apply(
            store.selected.map((id) => ({
              type: 'putOccurrence',
              viewId: store.view.id,
              node: {
                ...plain(store.view.nodes.find((n) => n.id === id)!),
                x: selectedNode!.x,
              },
            })),
          )
        "
      >
        <AlignHorizontalJustifyStart :size="14" />Align left
      </button>
      <h3>Nesting</h3>
      <label
        >Container<select
          :value="selectedNode.parentId ?? ''"
          @change="
            requestNest(
              [selectedNode!.id],
              ($event.target as HTMLSelectElement).value || undefined,
            )
          "
        >
          <option value="">Top level</option>
          <option v-for="n in parentChoices" :key="n.id" :value="n.id">
            {{ endpointName(n.id) }}
          </option>
        </select></label
      >
      <template v-if="selectedNode.parentId">
        <p class="muted">
          {{
            selectedNode.nestingRelationshipId
              ? `${store.model.relationships.find((r) => r.id === selectedNode!.nestingRelationshipId)?.type} from ${endpointName(selectedNode.parentId)}`
              : "Visual containment only; no relationship is implied."
          }}
        </p>
        <button @click="requestNest([selectedNode!.id])">
          Move out of container
        </button>
      </template>
      <label
        ><input type="checkbox" v-model="showNestingLines" /> Show nested
        relationship lines</label
      >
      <template
        v-if="store.view.nodes.some((n) => n.parentId === selectedNode!.id)"
      >
        <h3>Contained objects</h3>
        <button
          v-for="child in store.view.nodes.filter(
            (n) => n.parentId === selectedNode!.id,
          )"
          :key="child.id"
          class="usage-link"
          @click="store.setSelection([child.id])"
        >
          {{ endpointName(child.id) }}
        </button>
        <button
          @click="
            apply(
              dissolveContainer(
                plain(store.model),
                store.view.id,
                selectedNode!.id,
              ),
            );
            store.setSelection();
          "
        >
          Dissolve container in view
        </button>
        <p class="muted">Keeps its objects and model relationships.</p>
      </template>
      <h3 v-if="selectedElement">Connections</h3>
      <PortInspector
        v-if="selectedElement"
        :view="store.view"
        :node="selectedNode"
        :editing="portEditing"
        @edit="portEditing = $event"
        @change="apply"
      />
      <template v-if="selectedElement">
        <button @click="emit('createConnected', selectedNode.id)">
          Create connected element…
        </button>
        <h3>Model properties</h3>
        <button @click="emit('dialog', 'inventory')">Edit inventory</button>
        <div
          class="property-row"
          v-for="(value, key) in selectedElement.properties"
          :key="key"
        >
          <span>{{ key }}</span><span>{{ value }}</span>
        </div>
        <label
          >Property name<input id="property-key" v-model="propertyName"
        /></label>
        <label
          >Property value<input id="property-value" v-model="propertyValue"
        /></label>
        <button @click="addProperty" :disabled="!propertyName.trim()">
          <Plus :size="14" />Add property
        </button>
        <h3>
          Used in {{ elementViews.length }} view{{
            elementViews.length === 1 ? "" : "s"
          }}
        </h3>
        <button
          class="usage-link"
          v-for="v in elementViews"
          :key="v.id"
          @click="locateElement(v)"
        >
          <LayoutGrid :size="14" />{{ label(v) }}</button
        ><button @click="analysis(selectedElement.id)">
          <Activity :size="14" />Analyze dependencies</button
        ><button
          class="danger quiet"
          @click="requestDelete(selectedElement!.id)"
        >
          Delete from model…
        </button></template
      >
    </template>
    <template v-else-if="connection?.kind === 'annotation'"
      ><h3>Annotation line</h3>
      <label
        >Line label<input
          :value="connection.label ?? ''"
          @change="
            apply([
              {
                type: 'putConnection',
                viewId: store.view.id,
                connection: {
                  ...plain(connection!),
                  label: ($event.target as HTMLInputElement).value,
                },
              },
            ])
          " /></label
      ><RoutingInspector
        v-model:preserve-points="preservePoints"
        @reroute="reroute(preservePoints, connection!.id)"
        :view="store.view"
        :connection="connection"
        @change="setRouting(connection!.id, $event)"
        @remove="remove"
    /></template>
    <template v-else-if="connection && relationship"
      ><h3>{{ humanize(relationship.type) }}</h3>
      <ConnectionDirection
        :from="endpointLabel(relationship.source)"
        :to="endpointLabel(relationship.target)"
        :reason="reverseReason"
        hint="Reverses this relationship in every view."
        @reverse="reverseSelected"
      />
      <div v-if="connection.messageY !== undefined" class="inline-actions">
        <button @click="moveMessage(-1)">Earlier</button
        ><button @click="moveMessage(1)">Later</button>
      </div>
      <label
        >Relationship label<input
          :value="label(relationship)"
          @input="
            previewRelationshipLabel(($event.target as HTMLInputElement).value)
          "
          @change="
            commitRelationshipLabel(($event.target as HTMLInputElement).value)
          "
      /></label>
      <label
        >Relationship type<select
          :value="relationship.type"
          @change="
            apply([
              {
                type: 'putRelationship',
                relationship: {
                  ...plain(relationship!),
                  type: ($event.target as HTMLSelectElement).value,
                },
              },
            ])
          "
        >
          <option
            v-for="type in permittedRelationships(
              store.model,
              relationship.source,
              relationship.target,
              relationship.id,
            )"
            :key="type"
            :value="type"
          >
            {{ humanize(type) }}
          </option>
        </select></label
      >
      <label
        v-for="field in languageForView(store.view).fields(relationship.type)"
        :key="field"
        >{{ field
        }}<input
          :value="relationship.properties[field]"
          @change="editField(field, ($event.target as HTMLInputElement).value)"
      /></label>
      <label v-if="relationship.type === 'Access'"
        >Access mode<select
          :value="relationship.accessType ?? 'Access'"
          @change="
            apply([
              {
                type: 'putRelationship',
                relationship: {
                  ...plain(relationship!),
                  accessType: ($event.target as HTMLSelectElement).value,
                },
              },
            ])
          "
        >
          <option>Access</option>
          <option>Read</option>
          <option>Write</option>
          <option>ReadWrite</option>
        </select></label
      >
      <label v-if="relationship.type === 'Association'"
        ><input
          type="checkbox"
          :checked="relationship.isDirected"
          @change="
            apply([
              {
                type: 'putRelationship',
                relationship: {
                  ...plain(relationship!),
                  isDirected: ($event.target as HTMLInputElement).checked,
                },
              },
            ])
          "
        />Directed association</label
      >
      <label v-if="relationship.type === 'Influence'"
        >Influence strength<input
          :value="relationship.influenceStrength ?? ''"
          @change="
            apply([
              {
                type: 'putRelationship',
                relationship: {
                  ...plain(relationship!),
                  influenceStrength: ($event.target as HTMLInputElement).value,
                },
              },
            ])
          "
          placeholder="+, ++, −, or a description"
      /></label>
      <button @click="emit('dialog', 'relations')">
        Edit relationship properties
      </button>
      <h3>Endpoints</h3>
      <label
        >Source element<select
          :value="relationship.source"
          @change="
            apply(
              reconnectRelationship(
                plain(store.model),
                relationship!.id,
                ($event.target as HTMLSelectElement).value,
                relationship!.target,
              ),
            )
          "
        >
          <option
            v-for="e in reconnectOptions('source')"
            :key="e.id"
            :value="e.id"
          >
            {{ label(e) }}
          </option>
        </select></label
      >
      <label
        >Target element<select
          :value="relationship.target"
          @change="
            apply(
              reconnectRelationship(
                plain(store.model),
                relationship!.id,
                relationship!.source,
                ($event.target as HTMLSelectElement).value,
              ),
            )
          "
        >
          <option
            v-for="e in reconnectOptions('target')"
            :key="e.id"
            :value="e.id"
          >
            {{ label(e) }}
          </option>
        </select></label
      >
      <p class="muted">
        Reconnecting updates every view. Connections without both new endpoints
        are removed from those views.
      </p>

      <button @click="inspector = false">
        Move connection points on canvas
      </button>
      <p class="muted">
        Drag a round endpoint handle to a component edge, or click the handle
        then choose a point. Escape cancels the move.
      </p>
      <RoutingInspector
        v-model:preserve-points="preservePoints"
        @reroute="reroute(preservePoints, connection!.id)"
        :view="store.view"
        :connection="connection"
        @change="setRouting(connection!.id, $event)"
        @remove="remove"
        @delete="emit('dialog', 'delete-relationship')"
      />
    </template>
    <template v-else>
      <h3>View settings</h3>
      <p class="muted">Select an element or a line to edit its properties.</p>
      <label
        >View name<input
          :value="label(store.view)"
          @change="
            apply([
              {
                type: 'putView',
                view: {
                  ...plain(store.view),
                  labels: {
                    ...store.view.labels,
                    en: ($event.target as HTMLInputElement).value,
                  },
                },
              },
            ])
          " /></label
      ><label
        >Viewpoint<input
          :value="store.view.viewpoint"
          @change="
            apply([
              {
                type: 'putView',
                view: {
                  ...plain(store.view),
                  viewpoint: ($event.target as HTMLInputElement).value,
                },
              },
            ])
          "
      /></label>
      <button
        :disabled="store.model.views.length === 1"
        class="danger quiet"
        @click="emit('dialog', 'delete-view')"
      >
        Delete view…
      </button>
      <h3>Canvas</h3>
      <div>
        <label class="check-label"
          ><input type="checkbox" v-model="snapToGrid" />Snap to grid</label
        >
        <label class="check-label">
          <input
            type="checkbox"
            :checked="store.view.diagramTheme === 'presentation'"
            @change="
              apply([
                {
                  type: 'setDiagramTheme',
                  viewId: store.view.id,
                  theme: ($event.target as HTMLInputElement).checked
                    ? 'presentation'
                    : 'standard',
                },
              ])
            "
          />Use presentation theme
        </label>
      </div>
      <h3>Viewpoint guide</h3>
      <ViewpointGuide :model="store.model" :view="store.view" @change="apply" />
      <h3>Model overview</h3>
      <dl>
        <div>
          <dt>Elements</dt>
          <dd>{{ store.model.elements.length }}</dd>
        </div>
        <div>
          <dt>Relationships</dt>
          <dd>{{ store.model.relationships.length }}</dd>
        </div>
        <div>
          <dt>Views</dt>
          <dd>{{ store.model.views.length }}</dd>
        </div>
        <div>
          <dt>Language target</dt>
          <dd>ArchiMate 3.2</dd>
        </div>
      </dl>
      <button @click="analysis()"><Activity :size="15" />Analyze model</button>
      <p class="verification-note">
        Connections follow the ArchiMate 3.2 type matrix and junction rules.
        Imported relationships remain intact; use Analyze to check them.
      </p></template
    >
  </aside>
</template>
