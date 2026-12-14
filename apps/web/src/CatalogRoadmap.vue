<script setup lang="ts">
import { computed, ref } from "vue";
import { useCatalog } from "./catalog-tools";
import { roadmap } from "../../../packages/core/src/catalog";
import {
  emptyModel,
  uid,
  type Occurrence,
} from "../../../packages/core/src/model";
const { store, data, save } = useCatalog();
const emit = defineEmits<{ open: [id: string] }>();
const keys = computed(() => [
  ...new Set([
    "Start",
    "End",
    "Lifecycle",
    ...data.value.fields.map((f) => f.name),
    ...store.model.elements.flatMap((e) => Object.keys(e.properties)),
  ]),
]);
const from = ref("Start"),
  until = ref("End"),
  phase = ref("Lifecycle"),
  unit = ref("Quarter"),
  asOf = ref(new Date().toISOString().slice(0, 10)),
  future = ref("");
const schedule = computed(() =>
  roadmap(store.model, from.value, until.value, phase.value),
);
const ticks = computed(() => {
  const rows = schedule.value.rows;
  if (!rows.length) return [];
  const step = unit.value === "Year" ? 12 : unit.value === "Quarter" ? 3 : 1;
  const start = new Date(rows[0].a),
    end = rows.reduce((n, r) => Math.max(n, r.b), 0);
  const d = new Date(
    Date.UTC(
      start.getUTCFullYear(),
      Math.floor(start.getUTCMonth() / step) * step,
      1,
    ),
  );
  const marks = [];
  while (+d <= end && marks.length < 241) {
    const y = d.getUTCFullYear(),
      m = d.getUTCMonth();
    marks.push({
      date: +d,
      label:
        step === 12
          ? String(y)
          : step === 3
            ? "Q" + (m / 3 + 1) + " " + y
            : d.toISOString().slice(0, 7),
    });
    d.setUTCMonth(m + step);
  }
  return [...marks, { date: +d, label: "" }];
});
const width = computed(() => Math.max(600, (ticks.value.length - 1) * 110));
function x(date: number) {
  const t = ticks.value;
  return ((date - t[0].date) / (t.at(-1)!.date - t[0].date)) * width.value;
}
const rows = computed(() =>
  schedule.value.rows.map((r) => ({
    ...r,
    x: x(r.a),
    w: Math.max(12, x(r.b) - x(r.a)),
    active:
      r.a <= Date.parse(asOf.value) && Date.parse(asOf.value) < r.b + 86400000,
    next:
      r.a <= Date.parse(future.value) &&
      Date.parse(future.value) < r.b + 86400000,
  })),
);
const names = computed(() => new Map(rows.value.map((r) => [r.id, r.title])));
const date = (v: number) => new Date(v).toISOString().slice(0, 10);
async function snapshot() {
  const v = emptyModel().views[0];
  v.labels.en = "Roadmap";
  const node = (
    label: string,
    x: number,
    y: number,
    width: number,
    kind: Occurrence["kind"] = "text",
  ): Occurrence => ({
    id: uid(),
    kind,
    label,
    x,
    y,
    width,
    height: 48,
    style: { fontSize: 12 },
  });
  for (const t of ticks.value.slice(0, -1))
    v.nodes.push(node(t.label, 250 + x(t.date), 0, 110));
  const ids = new Map<string, string>();
  rows.value.forEach((r, i) => {
    const n = node("", 0, 60 + i * 70, 230, "element");
    n.elementId = r.id;
    ids.set(r.id, n.id);
    const bar = node(r.w > 100 ? r.stage : "", 250 + r.x, n.y, r.w, "shape");
    bar.shape = r.a === r.b ? "diamond" : "rounded";
    bar.style.fillColor = "#a5d9cd";
    v.nodes.push(n, bar);
  });
  for (const link of schedule.value.links)
    v.connections.push({
      id: uid(),
      kind: "relationship",
      relationshipId: link.id,
      source: ids.get(link.source)!,
      target: ids.get(link.target)!,
      bendpoints: [],
      style: {},
    });
  if (await save([{ type: "putView", view: v }])) emit("open", v.id);
}
</script>
<template>
  <p>
    Choose date properties in YYYY-MM-DD format. A start without an end marks a
    milestone. Use Fields to define dates and Elements to set values.
  </p>
  <div class="bar">
    <label
      >Start<select v-model="from">
        <option v-for="k in keys">{{ k }}</option>
      </select></label
    ><label
      >End<select v-model="until">
        <option v-for="k in keys">{{ k }}</option>
      </select></label
    ><label
      >Phase<select v-model="phase">
        <option v-for="k in keys">{{ k }}</option>
      </select></label
    ><label
      >Scale<select v-model="unit">
        <option>Month</option>
        <option>Quarter</option>
        <option>Year</option>
      </select></label
    >
  </div>
  <div class="bar">
    <label>As of<input type="date" v-model="asOf" /></label
    ><label>Compare with<input type="date" v-model="future" /></label>
    <button
      :disabled="!rows.length || rows.length > 500 || ticks.length > 241"
      @click="snapshot"
    >
      Create diagram snapshot
    </button>
  </div>
  <p>
    {{ rows.length }} dated {{ rows.length === 1 ? "element" : "elements" }} ·
    {{ store.model.elements.length - rows.length }} missing or invalid dates ·
    {{ rows.filter((r) => r.active).length }} active
    <span v-if="future">→ {{ rows.filter((r) => r.next).length }} active</span>
  </p>
  <p v-if="ticks.length > 241">
    More than 240 periods. Choose a wider time scale or check the dates.
  </p>
  <div class="grid-scroll" v-else-if="rows.length">
    <table>
      <thead>
        <tr>
          <th>Element</th>
          <th>Phase</th>
          <th>
            <div class="track" :style="{ width: width + 'px' }">
              <span v-for="t in ticks" :style="{ left: x(t.date) + 'px' }">{{
                t.label
              }}</span>
            </div>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="r in rows" :key="r.id">
          <td>
            {{ r.title }}
            <small v-if="future && r.active !== r.next">{{
              r.next ? "Starts" : "Ends"
            }}</small>
          </td>
          <td>{{ r.stage }}</td>
          <td>
            <div class="track" :style="{ width: width + 'px' }">
              <i v-for="t in ticks" :style="{ left: x(t.date) + 'px' }"></i
              ><b
                :class="{ milestone: r.a === r.b, active: r.active }"
                :title="date(r.a) + ' – ' + date(r.b)"
                :style="{ left: r.x + 'px', width: r.w + 'px' }"
              ></b>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <details v-if="schedule.links.length">
    <summary>
      {{ schedule.links.length }} relationships between dated elements
    </summary>
    <p v-for="l in schedule.links">
      {{ names.get(l.source) }} → {{ names.get(l.target) }} · {{ l.type }}
    </p>
  </details>
</template>
<style scoped>
.track {
  position: relative;
  height: 22px;
}
.track > * {
  position: absolute;
}
.track i {
  height: 30px;
  border-left: 1px solid var(--border);
}
.track b {
  background: #8094ab;
  height: 12px;
  top: 5px;
  border-radius: 4px;
}
.track b.active {
  background: #25816d;
}
.track b.milestone {
  transform: rotate(45deg);
  border-radius: 1px;
}
</style>
