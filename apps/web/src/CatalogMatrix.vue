<script setup lang="ts">
import { ref, computed } from "vue";
import { useCatalog } from "./catalog-tools";
import {
  label,
  humanize,
  uid,
  relationshipTypes,
  type Element,
  type Relationship,
} from "../../../packages/core/src/model";
import { allowedRelationshipTypes } from "../../../packages/core/src/relationships";
const { store, save, spreadsheet } = useCatalog();
const types = computed(() =>
  [...new Set(store.model.elements.map((e) => e.type))].sort(),
);
const left = ref(types.value[0]),
  right = ref(types.value[1] || left.value),
  reverse = ref(false),
  kind = ref<string>("Association"),
  target = ref<Relationship>(),
  query = ref(""),
  offset = ref(0),
  start = ref(0);
const rows = computed(() =>
  store.model.elements.filter(
    (e) =>
      e.type === left.value &&
      label(e).toLowerCase().includes(query.value.toLowerCase()),
  ),
);
const cols = computed(() =>
  store.model.elements.filter((e) => e.type === right.value),
);
const allowed = computed(() =>
  allowedRelationshipTypes(
    reverse.value ? right.value : left.value,
    reverse.value ? left.value : right.value,
  ),
);
const matches = ref<Relationship[]>([]);
const links = computed(() => {
  const map = new Map<string, Relationship[]>();
  for (const r of store.model.relationships.filter(
    (r) => r.type === kind.value,
  )) {
    const key = JSON.stringify([r.source, r.target]);
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(r);
  }
  return map;
});
const ends = (a: Element, b: Element) =>
  reverse.value ? [b.id, a.id] : [a.id, b.id];
function cell(a: Element, b: Element) {
  return links.value.get(JSON.stringify(ends(a, b))) ?? [];
}
async function click(a: Element, b: Element) {
  const hit = cell(a, b)[0];
  if (hit) {
    matches.value = cell(a, b);
    target.value = hit;
    return;
  }
  const [source, targetId] = ends(a, b);
  await save([
    {
      type: "putRelationship",
      relationship: {
        id: uid(),
        type: kind.value,
        source,
        target: targetId,
        labels: {},
        documentation: {},
        properties: {},
      },
    },
  ]);
}
async function remove() {
  if (
    target.value &&
    (await save([{ type: "deleteRelationship", id: target.value.id }]))
  )
    target.value = undefined;
}
function exportMatrix() {
  void spreadsheet(
    [
      [kind.value, ...cols.value.map(label)],
      ...rows.value.map((a) => [
        label(a),
        ...cols.value.map((b) => String(cell(a, b).length)),
      ]),
    ],
    true,
  );
}
</script>
<template>
  <div
    class="bar"
    @change="
      target = undefined;
      offset = start = 0;
    "
  >
    <label
      >Rows<select v-model="left">
        <option v-for="t in types" :value="t">{{ humanize(t) }}</option>
      </select></label
    >
    <label
      >Columns<select v-model="right">
        <option v-for="t in types" :value="t">{{ humanize(t) }}</option>
      </select></label
    >
    <select v-model="kind" aria-label="Matrix relationship">
      <option v-for="t in relationshipTypes">{{ t }}</option>
    </select>
    <label><input type="checkbox" v-model="reverse" />Columns to rows</label>
    <input
      type="search"
      v-model="query"
      placeholder="Find row"
      @input="offset = 0"
    />
    <button
      :disabled="rows.length * cols.length > 250000"
      @click="exportMatrix"
    >
      Export matrix
    </button>
  </div>
  <p>
    {{ reverse ? "Columns → rows" : "Rows → columns" }} ·
    {{
      allowed.includes(kind)
        ? "Click an empty cell to add a relationship."
        : "This type cannot be added in this direction."
    }}
    Select a count to inspect the relationship.
  </p>
  <div v-if="target" class="bar">
    <select
      v-if="matches.length > 1"
      v-model="target"
      aria-label="Inspect relationship"
    >
      <option v-for="r in matches" :value="r">
        {{ label(r) || r.type }} · {{ r.id }}
      </option></select
    ><strong>{{ label(target) || target.type }}</strong
    >{{
      Object.entries(target.properties)
        .map(([k, v]) => k + " = " + v)
        .join(" · ")
    }}<button class="danger" @click="remove">
      Delete relationship from all views</button
    ><button @click="target = undefined">Cancel</button>
  </div>
  <div class="grid-scroll">
    <table>
      <thead>
        <tr>
          <th>{{ kind }}</th>
          <th v-for="b in cols.slice(start, start + 25)">{{ label(b) }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="a in rows.slice(offset, offset + 50)">
          <th>{{ label(a) }}</th>
          <td v-for="b in cols.slice(start, start + 25)">
            <button
              :aria-label="label(a) + ' / ' + label(b)"
              :class="{ active: cell(a, b).length }"
              :disabled="!cell(a, b).length && !allowed.includes(kind)"
              @click="click(a, b)"
            >
              {{ cell(a, b).length || "+" }}
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <div class="bar">
    {{ rows.length }} rows × {{ cols.length }} columns<button
      :disabled="!offset"
      @click="offset -= 50"
    >
      Previous rows</button
    ><button :disabled="offset + 50 >= rows.length" @click="offset += 50">
      Next rows</button
    ><button :disabled="!start" @click="start -= 25">Previous columns</button
    ><button :disabled="start + 25 >= cols.length" @click="start += 25">
      Next columns
    </button>
  </div>
</template>
