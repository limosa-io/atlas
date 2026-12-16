<script setup lang="ts">
import NativeDiagram from "./NativeDiagram.vue";
import type { inspectNative } from "../../../packages/adapters/src/bizzdesign.js";
import { computed, ref } from "vue";
import {
  duplicates,
  improvements,
  type Improvements,
} from "../../../packages/adapters/src/migration-review.js";
import { label, type Model } from "../../../packages/core/src/model.js";
import { viewSvg } from "./export";
import { plain } from "./snapshot";
import { download } from "./local-files";
import { work } from "./processing-client";
const props = defineProps<{
  model: Model;
  cloud: boolean;
  inventory?: ReturnType<typeof inspectNative>;
}>();
const settings = defineModel<Improvements>({ required: true });
const index = ref(0),
  expanded = ref(false),
  check = ref(false);
const report = computed(() => props.model.migrationReport ?? []);
const skipped = computed(() =>
  report.value.filter((o) => o.outcome.startsWith("Skipped")),
);
const duplicateNames = computed(() => duplicates(props.model));
const view = computed(
  () => props.model.views[index.value] ?? props.model.views[0],
);
const counts = computed(() => {
  const m = props.model;
  const objects = [...m.elements, ...m.relationships];
  return {
    occurrences: m.views.reduce((n, v) => n + v.nodes.length, 0),
    properties: objects.reduce(
      (n, e) =>
        n +
        Object.keys(e.properties).filter((k) => !k.startsWith("Bizzdesign "))
          .length,
      0,
    ),
    documentation: objects.filter((o) =>
      Object.values(o.documentation).some(Boolean),
    ).length,
  };
});
const original = computed(() =>
  props.inventory?.diagrams.find((d) => "biz-" + d.id === view.value.id),
);
const compareSource = ref(true);
const before = computed(() => image(view.value));
const after = computed(() => {
  const source = { ...props.model, views: [plain(view.value)] };
  const commands = improvements(source, settings.value);
  const command = settings.value.overview ? commands.at(-1) : commands[0];
  return command?.type === "putView" ? image(command.view) : before.value;
});
function image(v: Model["views"][number]) {
  return (
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(viewSvg(props.model, v))
  );
}
async function csv() {
  const rows = [
    ["id", "name", "model", "notation", "outcome"],
    ...report.value.map((o) => [o.id, o.name, o.model, o.notation, o.outcome]),
  ];
  const result = await work({ type: "inventoryWrite", rows, excel: false });
  download(new Uint8Array(result), "text/csv", "migration.csv");
}
const options = {
  containment: "Group enclosed parts with an explicit composition",
  snap: "Align to grid",
  overlap: "Separate overlapping boxes",
  route: "Reroute connectors",
  theme: "Presentation theme",
  overview: "Generate relationship overview",
};
function save() {
  localStorage.setItem(
    "atlas-migration-settings",
    JSON.stringify(settings.value),
  );
}
function restore() {
  const previous = JSON.parse(
    localStorage.getItem("atlas-migration-settings") ?? "{}",
  );
  for (const key of Object.keys(options) as (keyof Improvements)[])
    settings.value[key] = previous[key] === true;
}
</script>
<template>
  <p>
    {{ counts.occurrences }} occurrences · {{ counts.properties }} profile
    values · {{ counts.documentation }} documented objects
  </p>
  <p>
    Layout and styling are approximate. Native write-back is experimental.
    {{
      model.source?.xml
        ? cloud
          ? "The complete source package will accompany the cloud project."
          : "The complete package is retained locally."
        : "The original package stays on this device."
    }}
  </p>
  <p v-for="r in skipped">{{ r.name }} · {{ r.outcome }}</p>
  <p v-if="model.references?.length">
    {{ cloud ? "Cloud attachments" : "Local attachments" }} ·
    {{ model.references.map((r) => r.name).join(", ") }}
  </p>
  <details @toggle="expanded = ($event.target as HTMLDetailsElement).open">
    <summary>Compare diagrams and improve layout</summary>
    <template v-if="expanded">
      <label
        >Preview diagram<select v-model="index">
          <option v-for="(v, i) in model.views" :value="i">
            {{ label(v) }}
          </option>
        </select></label
      >
      <label v-if="original" class="check-label"
        ><input type="checkbox" v-model="compareSource" />Compare against source
        reconstruction</label
      >
      <div class="comparison">
        <figure v-if="inventory && original && compareSource">
          <figcaption>Source reconstruction</figcaption>
          <NativeDiagram :inventory="inventory" :diagram-id="original.id" />
        </figure>
        <figure v-else>
          <figcaption>Imported layout</figcaption>
          <img :src="before" alt="Imported layout" />
        </figure>
        <figure>
          <figcaption>
            {{
              Object.values(settings).some(Boolean)
                ? "Proposed layout"
                : "Converted layout"
            }}
          </figcaption>
          <img :src="after" alt="Proposed layout" />
        </figure>
      </div>
      <p>
        Changes apply to all imported diagrams in one undo step. Final routing
        runs when the project opens.
      </p>
      <label v-for="(name, key) in options" class="check-label"
        ><input type="checkbox" v-model="settings[key]" />{{ name }}</label
      >
      <label class="check-label"
        ><input type="checkbox" v-model="check" />Find duplicate names</label
      >
      <p v-if="check">
        {{ duplicateNames.length }} possible duplicates ·
        {{ duplicateNames.slice(0, 20).join(", ") }}
      </p>
      <button @click="save">Save preferences</button>
      <button @click="restore">Load preferences</button>
    </template>
  </details>
  <div class="inline-actions">
    <span>Migration report</span
    ><button
      @click="
        download(
          JSON.stringify({ counts, artifacts: report, settings }, null, 2),
          'application/json',
          'migration.json',
        )
      "
    >
      JSON</button
    ><button @click="csv">CSV</button>
  </div>
</template>
<style scoped>
.comparison {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
figure :deep(svg) {
  height: 160px;
  margin: 0;
}
figure {
  margin: 0;
}
img {
  background: white;
  width: 100%;
  height: 160px;
  object-fit: contain;
  border: 1px solid var(--border);
  border-radius: 4px;
}
</style>
