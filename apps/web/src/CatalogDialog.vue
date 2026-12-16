<script setup lang="ts">
import { propertyText } from "../../../packages/core/src/schemas.js";

import { computed, ref } from "vue";
import { useCatalog } from "./catalog-tools";
import {
  humanize,
  label,
  layers,
  relationshipTypes,
  uid,
  emptyModel,
  type Element,
} from "../../../packages/core/src/model";
import {
  putRecord,
  fieldProblems,
  type Field,
} from "../../../packages/core/src/catalog";
import { duplicateView } from "../../../packages/core/src/editor";
import { plain } from "./store";
import { work } from "./processing-client";
import CatalogTabs from "./CatalogTabs.vue";
import CatalogMatrix from "./CatalogMatrix.vue";
import CatalogFolders from "./CatalogFolders.vue";
import CatalogRoadmap from "./CatalogRoadmap.vue";
import CatalogCompare from "./CatalogCompare.vue";
const props = defineProps<{ initial: string }>();
const emit = defineEmits<{ open: [id: string] }>();
const { store, data, save, update, spreadsheet } = useCatalog();
const tab = ref(props.initial);
const relation = computed(() => tab.value === "Relationships");
const types = Object.values(layers).flat().sort();
const query = ref(""),
  scope = ref(""),
  sort = ref("name"),
  group = ref(""),
  columns = ref<string[]>([]),
  page = ref(0),
  checked = ref<string[]>([]);
const batchKey = ref(""),
  batchValue = ref(""),
  preset = ref(""),
  newName = ref(""),
  newType = ref<string>("ApplicationComponent");
if (props.initial === "Relationships")
  query.value = store.relationship?.id ?? "";
if (props.initial === "Elements" && store.selectedElement)
  query.value = store.selectedElement.id;
const records = computed(() =>
  relation.value ? store.model.relationships : store.model.elements,
);
const allFields = computed(() =>
  Array.from(
    new Set([
      ...data.value.fields.map((f) => f.name),
      ...records.value.flatMap((e) => Object.keys(e.properties)),
    ]),
  ).sort(),
);
const names = computed(
  () =>
    new Map(
      [...store.model.elements, ...store.model.relationships].map((e) => [
        e.id,
        label(e) || e.type,
      ]),
    ),
);
const selected = computed(() => new Set(checked.value));
const results = computed(() => {
  const q = query.value.toLowerCase();
  const value = (e: Element, k: string) =>
    k === "name"
      ? label(e)
      : k === "type"
        ? e.type
        : propertyText(e.properties[k]);
  return records.value
    .filter(
      (e) =>
        (!scope.value || e.type === scope.value) &&
        (!q ||
          [
            e.id,
            label(e),
            e.type,
            e.documentation.en,
            ...Object.values(e.properties),
            names.value.get(String(e.source)),
            names.value.get(String(e.target)),
          ]
            .join(" ")
            .toLowerCase()
            .includes(q)),
    )
    .sort(
      (a, b) =>
        (group.value
          ? value(a, group.value).localeCompare(value(b, group.value))
          : 0) ||
        value(a, sort.value).localeCompare(value(b, sort.value), undefined, {
          numeric: true,
        }),
    );
});
columns.value = allFields.value.slice(0, 4);
const pageRows = computed(() =>
  results.value.slice(page.value * 50, (page.value + 1) * 50),
);
function reset() {
  page.value = 0;
  checked.value = [];
  store.error = "";
}
function switchTab(t: string) {
  tab.value = t;
  scope.value = query.value = group.value = "";
  columns.value = allFields.value.slice(0, 4);
  reset();
}
function field(e: Element, k: string) {
  return data.value.fields.find((f) => f.scope === e.type && f.name === k);
}
async function edit(e: Element, k: string, event: Event) {
  const input = event.target as HTMLInputElement;
  const value = input.value;
  if (!(await save([change(e, k, value)])))
    input.value =
      k === ""
        ? label(e)
        : k === ":documentation"
          ? (e.documentation.en ?? "")
          : propertyText(e.properties[k]);
}
function change(e: Element, k: string, value: string) {
  const item = plain(e);
  if (k === "") item.labels.en = value;
  else if (k === ":documentation") item.documentation.en = value;
  else if (value) item.properties = { ...item.properties, [k]: value };
  else delete item.properties[k];
  return putRecord(item);
}
const read = (e: Event) => (e.target as HTMLInputElement).value;
async function bulk() {
  if (
    await save(
      results.value
        .filter((e) => selected.value.has(e.id))
        .map((e) => change(e, batchKey.value.trim(), batchValue.value)),
    )
  ) {
    columns.value = [...new Set([...columns.value, batchKey.value.trim()])];
    reset();
  }
}
function saveFilter() {
  const name = preset.value.trim();
  void update({
    filters: [
      ...data.value.filters.filter((f) => f.name !== name),
      {
        name,
        scope: scope.value,
        query: query.value,
        columns: columns.value,
        relationships: relation.value,
        sort: sort.value,
        group: group.value,
      },
    ],
  });
}
function restore(name: string) {
  const f = data.value.filters.find((x) => x.name === name);
  if (!f) return;
  switchTab(f.relationships ? "Relationships" : "Elements");
  query.value = f.query;
  scope.value = f.scope;
  columns.value = [...f.columns];
  sort.value = f.sort;
  group.value = f.group;
  preset.value = name;
}
function exportRows(excel: boolean) {
  const keys = columns.value.length ? columns.value : allFields.value;
  const head = [
    "id",
    "type",
    "name",
    "documentation",
    ...(relation.value ? ["source", "target"] : []),
    ...keys.map((k) => "property." + k),
  ];
  void spreadsheet(
    [
      head,
      ...results.value.map((e) => [
        e.id,
        e.type,
        label(e),
        e.documentation.en ?? "",
        ...(relation.value ? [String(e.source), String(e.target)] : []),
        ...keys.map((k) => propertyText(e.properties[k])),
      ]),
    ],
    excel,
  );
}
const blank = (): Field => ({
  name: "",
  scope: "ApplicationComponent",
  group: "",
  kind: "Text",
  initial: "",
  options: [],
  required: false,
});
const draft = ref(blank()),
  editing = ref(-1),
  options = ref("");
const problems = computed(() => fieldProblems(store.model));
async function defineField() {
  const fields = [...data.value.fields];
  fields[editing.value < 0 ? fields.length : editing.value] = {
    ...draft.value,
    options: options.value
      .split(",")
      .map((x) => x.trim())
      .filter(Boolean),
  };
  if (await update({ fields })) {
    draft.value = blank();
    options.value = "";
    editing.value = -1;
    columns.value = [
      ...new Set([...columns.value, ...fields.map((f) => f.name)]),
    ];
  }
}
const viewSearch = ref("");
const uses = computed(() => {
  const map = new Map<string, Set<string>>();
  for (const v of store.model.views)
    for (const n of [...v.nodes, ...v.connections]) {
      const id = String(n.elementId ?? n.relationshipId);
      if (!map.has(id)) map.set(id, new Set());
      map.get(id)!.add(v.id);
    }
  return map;
});
const viewNames = computed(
  () => new Map(store.model.views.map((v) => [v.id, label(v)])),
);
const links = computed(() => {
  const details = new Map(
    store.model.elements.map((e) => [e.id, e.detailViewId]),
  );
  return store.model.views.flatMap((v) =>
    v.nodes.flatMap((n) => {
      const target = n.viewRef ?? details.get(n.elementId ?? "");
      return target ? [{ from: v.id, to: target }] : [];
    }),
  );
});
async function copy(id: string) {
  const commands = duplicateView(plain(store.model), id);
  const first = commands[0];
  if (first.type === "putView" && (await save(commands)))
    emit("open", first.view.id);
}
async function create() {
  const e = {
    id: uid(),
    labels: { en: newName.value.trim() },
    documentation: {},
    properties: {},
    type: newType.value,
  };
  if (await save([putRecord(e)])) {
    newName.value = "";
    query.value = e.labels.en;
    scope.value = "";
    reset();
  }
}
async function diagram() {
  try {
    const view = emptyModel().views[0];
    view.labels.en = preset.value || "Selection";
    const ids = new Map(checked.value.map((key) => [key, uid()]));
    view.nodes = [...ids].map(([elementId, id]) => ({
      id,
      elementId,
      kind: "element",
      style: {},
      x: 0,
      y: 0,
      width: 175,
      height: 80,
    }));
    view.connections = store.model.relationships
      .filter((r) => ids.has(r.source) && ids.has(r.target))
      .map((r) => ({
        id: uid(),
        source: ids.get(r.source)!,
        target: ids.get(r.target)!,
        relationshipId: r.id,
        kind: "relationship",
        style: {},
        bendpoints: [],
      }));
    const laid = await work({ type: "layout", view });
    if (await save([{ type: "putView", view: laid }])) emit("open", laid.id);
  } catch (e) {
    store.error = (e as Error).message;
  }
}
</script>
<template>
  <div class="catalog">
    <h2>Model inventory</h2>
    <CatalogTabs :active="tab" @select="tab !== $event && switchTab($event)" />
    <div
      class="inventory-panel"
      role="tabpanel"
      id="inventory-panel"
      :aria-labelledby="'inventory-' + tab"
    >
      <template v-if="tab === 'Elements' || relation">
        <div class="bar record-tools">
          <input
            type="search"
            placeholder="Search inventory"
            v-model="query"
            @input="reset"
          />
          <select
            aria-label="Filter inventory type"
            v-model="scope"
            @change="reset"
          >
            <option value="">All types</option>
            <option
              v-for="t in relation ? relationshipTypes : types"
              :value="t"
            >
              {{ humanize(t) }}
            </option>
          </select>
          <label
            >Sort<select v-model="sort" @change="reset">
              <option value="name">Name</option>
              <option value="type">Type</option>
              <option v-for="key in allFields">{{ key }}</option>
            </select></label
          >
          <label
            >Group<select v-model="group" @change="reset">
              <option value="">None</option>
              <option value="type">Type</option>
              <option v-for="key in allFields">{{ key }}</option>
            </select></label
          >
          <select
            aria-label="Saved inventories"
            v-if="data.filters.length"
            @change="restore(read($event))"
          >
            <option value="">Saved inventories</option>
            <option v-for="f in data.filters">{{ f.name }}</option>
          </select>
          <div class="transfer">
            <button @click="exportRows(false)">CSV</button
            ><button @click="exportRows(true)">Excel</button
            ><button @click="switchTab('Compare')">Import rows</button>
          </div>
        </div>
        <div class="record-options">
          <details>
            <summary>Columns and saved filters</summary>
            <div class="bar">
              <label v-for="k in allFields"
                ><input type="checkbox" v-model="columns" :value="k" />{{
                  k
                }}</label
              ><input v-model="preset" placeholder="Inventory name" /><button
                :disabled="!preset.trim()"
                @click="saveFilter"
              >
                Save filter</button
              ><button
                v-if="data.filters.some((f) => f.name === preset)"
                @click="
                  update({
                    filters: data.filters.filter((f) => f.name !== preset),
                  })
                "
              >
                Remove filter
              </button>
            </div>
          </details>
          <details v-if="!relation">
            <summary>Add element</summary>
            <form class="bar" @submit.prevent="create">
              <input placeholder="Element name" v-model="newName" /><select
                v-model="newType"
              >
                <option v-for="t in types" :value="t">
                  {{ humanize(t) }}
                </option></select
              ><button :disabled="!newName.trim()">Create element</button>
            </form>
          </details>
        </div>
        <div v-if="checked.length" class="bar">
          <strong>{{ checked.length }} selected</strong
          ><input
            list="field-keys"
            placeholder="Property name"
            v-model="batchKey"
          /><datalist id="field-keys">
            <option v-for="k in allFields">{{ k }}</option></datalist
          ><input placeholder="New value" v-model="batchValue" /><button
            :disabled="!batchKey.trim() || checked.length > 5000"
            @click="bulk"
          >
            {{ batchValue ? "Set property" : "Clear property" }}</button
          ><button
            v-if="!relation"
            :disabled="checked.length > 500"
            @click="diagram"
          >
            Create diagram</button
          ><button @click="reset">Clear selection</button>
        </div>
        <div class="grid-scroll">
          <table>
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    aria-label="Select filtered records"
                    :checked="
                      !!results.length && checked.length === results.length
                    "
                    @change="
                      checked =
                        checked.length === results.length
                          ? []
                          : results.map((e) => e.id)
                    "
                  />
                </th>
                <th>Name</th>
                <th>Type</th>
                <template v-if="relation"
                  ><th>Source</th>
                  <th>Target</th></template
                >
                <th v-for="key in columns">{{ key }}</th>
                <th>Documentation</th>
                <th>Used in</th>
              </tr>
            </thead>
            <tbody>
              <tr v-if="!results.length">
                <td
                  class="empty"
                  :colspan="5 + columns.length + (relation ? 2 : 0)"
                >
                  No {{ relation ? "relationships" : "elements" }}
                  {{
                    query || scope ? "match these filters" : "in this model"
                  }}.
                </td>
              </tr>
              <template v-for="(e, i) in pageRows" :key="e.id">
                <tr
                  v-if="
                    group &&
                    (!i ||
                      (group === 'type'
                        ? e.type !== pageRows[i - 1].type
                        : e.properties[group] !==
                          pageRows[i - 1].properties[group]))
                  "
                >
                  <th :colspan="8 + columns.length">
                    {{
                      group === "type"
                        ? humanize(e.type)
                        : e.properties[group] || "No value"
                    }}
                  </th>
                </tr>
                <tr>
                  <td>
                    <input
                      type="checkbox"
                      :aria-label="'Select ' + (label(e) || e.id)"
                      v-model="checked"
                      :value="e.id"
                    />
                  </td>
                  <td>
                    <input
                      :title="e.id"
                      :aria-label="'Name ' + e.id"
                      :value="label(e)"
                      @change="edit(e, '', $event)"
                    />
                  </td>
                  <td>{{ humanize(e.type) }}</td>
                  <template v-if="relation"
                    ><td>{{ names.get(String(e.source)) }}</td>
                    <td>{{ names.get(String(e.target)) }}</td></template
                  >
                  <td v-for="k in columns">
                    <span
                      v-if="
                        !field(e, k) &&
                        data.fields.some((f) => f.name === k) &&
                        !Object.hasOwn(e.properties, k)
                      "
                      title="Not applicable"
                      >—</span
                    ><select
                      v-else-if="
                        ['Choice', 'Boolean'].includes(field(e, k)?.kind ?? '')
                      "
                      :aria-label="k"
                      :value="e.properties[k] ?? ''"
                      @change="edit(e, k, $event)"
                    >
                      <option value="">—</option>
                      <option
                        v-for="opt in field(e, k)?.kind === 'Boolean'
                          ? ['true', 'false']
                          : field(e, k)?.options"
                      >
                        {{ opt }}
                      </option></select
                    ><input
                      v-else
                      :aria-label="k"
                      :type="field(e, k)?.kind === 'Date' ? 'date' : 'text'"
                      :value="propertyText(e.properties[k])"
                      @change="edit(e, k, $event)"
                    />
                  </td>
                  <td>
                    <input
                      aria-label="Documentation"
                      :value="e.documentation.en"
                      @change="edit(e, ':documentation', $event)"
                    />
                  </td>
                  <td>
                    <details v-if="uses.get(e.id)?.size">
                      <summary>
                        {{ uses.get(e.id)?.size }}
                        {{ uses.get(e.id)?.size === 1 ? "view" : "views" }}
                      </summary>
                      <button
                        v-for="id in uses.get(e.id)"
                        @click="emit('open', id)"
                      >
                        {{ viewNames.get(id) }}
                      </button>
                    </details>
                    <span v-else>—</span>
                  </td>
                </tr></template
              >
            </tbody>
          </table>
        </div>
        <div class="bar">
          {{ results.length }} records · Page {{ page + 1 }}
          <button :disabled="!page" @click="page--">Previous</button
          ><button
            :disabled="(page + 1) * 50 >= results.length"
            @click="page++"
          >
            Next
          </button>
        </div>
      </template>
      <template v-else-if="tab === 'Fields'">
        <p>
          Define properties for an element or relationship type. Existing values
          stay in place. Defaults apply to new records.
        </p>
        <form class="bar" @submit.prevent="defineField">
          <label
            >Applies to<select v-model="draft.scope">
              <option v-for="t in [...types, ...relationshipTypes]" :value="t">
                {{ humanize(t) }}
              </option>
            </select></label
          >
          <input required placeholder="Field name" v-model="draft.name" /><input
            placeholder="Group"
            v-model="draft.group"
          />
          <select aria-label="Data type" v-model="draft.kind">
            <option
              v-for="k in [
                'Text',
                'Number',
                'Currency',
                'Choice',
                'Boolean',
                'Date',
              ]"
            >
              {{ k }}
            </option>
          </select>
          <input
            v-if="draft.kind === 'Choice'"
            required
            v-model="options"
            placeholder="Choices, comma separated"
          />
          <input
            placeholder="Default"
            v-model="draft.initial"
            :required="draft.required"
          /><label
            ><input type="checkbox" v-model="draft.required" />Required</label
          >
          <button class="primary">
            {{ editing < 0 ? "Add field" : "Save field" }}
          </button>
        </form>
        <p v-if="draft.required">
          Supply a default for new records created on the diagram.
        </p>
        <table v-if="data.fields.length">
          <thead>
            <tr>
              <th>Group</th>
              <th>Field</th>
              <th>Applies to</th>
              <th>Data type</th>
              <th>Default</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(f, i) in data.fields">
              <td>{{ f.group }}</td>
              <td>{{ f.name }}</td>
              <td>{{ humanize(f.scope) }}</td>
              <td>{{ f.kind }} {{ f.required ? "· Required" : "" }}</td>
              <td>{{ f.initial }}</td>
              <td>
                <button
                  @click="
                    draft = plain(f);
                    options = f.options.join(',');
                    editing = i;
                  "
                >
                  Edit</button
                ><button
                  :disabled="editing >= 0"
                  @click="
                    update({ fields: data.fields.filter((x) => x !== f) })
                  "
                >
                  Remove definition
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-else>No custom fields defined yet.</p>
        <details v-if="problems.length">
          <summary>{{ problems.length }} field issues</summary>
          <p v-for="p in problems">{{ names.get(p.id) }} · {{ p.message }}</p>
        </details>
      </template>
      <CatalogMatrix v-else-if="tab === 'Matrix'" />
      <CatalogFolders
        v-else-if="tab === 'Folders'"
        @open="emit('open', $event)"
      />
      <CatalogRoadmap
        v-else-if="tab === 'Roadmap'"
        @open="emit('open', $event)"
      />
      <CatalogCompare v-else-if="tab === 'Compare'" />
      <template v-else>
        <div class="bar">
          <input v-model="viewSearch" placeholder="Search views" /><button
            @click="
              update({
                templates: data.templates.includes(store.view.id)
                  ? data.templates.filter((id) => id !== store.view.id)
                  : [...data.templates, store.view.id],
              })
            "
          >
            {{
              data.templates.includes(store.view.id)
                ? "Unmark template"
                : "Use current view as template"
            }}
          </button>
        </div>
        <p>
          Templates use the latest version of the view. Copies reuse the
          underlying elements and relationships.
        </p>
        <table>
          <thead>
            <tr>
              <th>View</th>
              <th>Links to</th>
              <th>Linked from</th>
              <th>Template</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="v in store.model.views.filter((v) =>
                label(v).toLowerCase().includes(viewSearch.toLowerCase()),
              )"
            >
              <td>
                <button @click="emit('open', v.id)">{{ label(v) }}</button>
              </td>
              <td v-for="side in ['from', 'to'] as const">
                <button
                  v-for="id in new Set(
                    links
                      .filter((l) => l[side] === v.id)
                      .map((l) => (side === 'from' ? l.to : l.from)),
                  )"
                  @click="emit('open', id)"
                >
                  {{ viewNames.get(id) }}
                </button>
              </td>
              <td>
                <button
                  v-if="data.templates.includes(v.id)"
                  @click="copy(v.id)"
                >
                  Create from {{ label(v) }}
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </template>
    </div>
  </div>
</template>
<style>
.dialog.inventory-dialog {
  width: min(1220px, 96vw);
  max-width: 96vw;
  height: min(840px, 94dvh);
  max-height: 94dvh;
  display: flex;
  flex-direction: column;
  overflow: auto;
}
.catalog,
.inventory-panel {
  display: flex;
  flex-direction: column;
  gap: 12px;
  min-height: 0;
  flex: 1;
}
.catalog h2,
.catalog p {
  margin: 0;
}
.catalog p {
  color: var(--muted);
  max-width: 80ch;
}
.catalog .bar {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.catalog .bar label {
  flex-direction: row;
  min-width: 0;
}
.catalog .bar select {
  min-width: 0;
  font-weight: 400;
}
.catalog .record-tools input[type="search"] {
  flex: 1 1 180px;
  min-width: 0;
}
.catalog .record-tools select {
  max-width: 210px;
}
.catalog .transfer {
  display: flex;
  gap: 6px;
  margin-left: auto;
}
.catalog .record-options {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 24px;
  font-size: 13px;
}
.catalog .record-options details[open] {
  width: 100%;
}
.catalog .record-options summary {
  padding-block: 5px;
}
.catalog .empty {
  text-align: center;
  color: var(--muted);
  padding: 24px;
}
.catalog .bar label,
.catalog .bar input,
.catalog .bar select,
.catalog .bar button,
.catalog table input,
.catalog table select,
.catalog table button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  width: auto;
  max-width: 100%;
  font-size: 13px;
}
.catalog input:not([type="checkbox"]),
.catalog select {
  padding: 6px 8px;
  min-height: 34px;
  border: 1px solid var(--border);
  border-radius: 5px;
  background: var(--panel);
  color: inherit;
}
.catalog input[type="checkbox"] {
  width: 16px;
  height: 16px;
}
.catalog summary {
  cursor: pointer;
  color: var(--active-ink);
  font-weight: 600;
}
.catalog details[open] summary {
  margin-bottom: 10px;
}
.catalog .grid-scroll {
  overflow: auto;
  min-height: 170px;
  flex: 1;
  border: 1px solid var(--border);
  border-radius: 7px;
}
.catalog table {
  border-collapse: separate;
  border-spacing: 0;
  width: 100%;
  font-size: 13px;
}
.catalog th,
.catalog td {
  text-align: left;
  padding: 7px 10px;
  border-bottom: 1px solid var(--border);
  white-space: nowrap;
}
.catalog th {
  background: var(--background);
  font-weight: 600;
  color: var(--muted);
}
.catalog thead th {
  position: sticky;
  top: 0;
  z-index: 1;
}
.catalog td input:not([type="checkbox"]) {
  min-width: 145px;
  border-color: transparent;
  background: transparent;
}
.catalog tbody tr:hover,
.catalog tbody tr:focus-within {
  background: var(--hover);
}
.catalog td input:hover {
  border-color: var(--border);
}
.folder-layout {
  display: grid;
  grid-template-columns: minmax(180px, 26%) minmax(0, 1fr);
  gap: 12px;
  min-height: 250px;
  flex: 1;
}
.folder-tree {
  overflow: auto;
}
.folder-tree button {
  width: 100%;
  justify-content: flex-start;
  text-align: left;
  overflow-wrap: anywhere;
  border-color: transparent;
}
@media (max-width: 720px) {
  .catalog,
  .inventory-panel {
    min-height: auto;
  }
  .catalog .record-tools input[type="search"],
  .catalog .record-tools > select {
    flex-basis: 100%;
    max-width: 100%;
  }
  .catalog .record-tools label {
    flex: 1;
  }
  .catalog .record-tools label select {
    flex: 1;
    width: 0;
  }
  .catalog .transfer {
    width: 100%;
  }
  .catalog .transfer button {
    flex: auto;
  }
  .catalog .grid-scroll {
    max-height: 55dvh;
    flex: auto;
  }
  .folder-layout {
    display: block;
  }
  .folder-tree {
    max-height: 180px;
  }
  .catalog .bar {
    gap: 6px;
  }
  .dialog.inventory-dialog {
    padding: 14px;
  }
  .catalog table {
    display: block;
    overflow: auto;
    max-width: 100%;
  }
  .catalog .grid-scroll table {
    display: table;
  }
}
</style>
