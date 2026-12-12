<script setup lang="ts">
import { computed, ref, watch } from "vue";
import {
  examples,
  instantiateExample,
} from "../../../packages/examples/src/index";
import { viewSvg } from "../../../packages/diagram/src/svg";
import { routeInWorker } from "./routing-client";
import { useEditor } from "./store";
const emit = defineEmits<{ close: [] }>();
const store = useEditor();
const query = ref(""),
  difficulty = ref(""),
  topic = ref(""),
  selected = ref(examples[0].id),
  busy = ref(false);
const topics = [...new Set(examples.flatMap((e) => [...e.topics]))];
const filtered = computed(() =>
  examples.filter(
    (e) =>
      `${e.title} ${e.description} ${e.topics.join(" ")}`
        .toLowerCase()
        .includes(query.value.toLowerCase()) &&
      (!difficulty.value || e.difficulty === difficulty.value) &&
      (!topic.value || e.topics.includes(topic.value)),
  ),
);
watch(filtered, (entries) => {
  if (entries.length && !entries.some((e) => e.id === selected.value))
    selected.value = entries[0].id;
});
const entry = computed(() => examples.find((e) => e.id === selected.value)!);
const previews = new Map(
  examples.map((e) => {
    const m = instantiateExample(e.id);
    return [
      e.id,
      "data:image/svg+xml;charset=utf-8," +
        encodeURIComponent(viewSvg(m, m.views[0])),
    ];
  }),
);
async function open() {
  busy.value = true;
  try {
    const model = await routeInWorker(instantiateExample(entry.value.id));
    await store.startProject(model);
    store.viewId = entry.value.openingView;
    await store.persist();
    emit("close");
  } catch (error) {
    store.error = String(error);
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <h2>Examples</h2>
  <p>
    Explore real-world architecture patterns in fictional teaching models, then
    open an editable copy {{store.session.email ? 'in your cloud account' : 'on this device'}}.
  </p>
  <div class="example-filters">
    <label>Search<input v-model="query" type="search" /></label
    ><label
      >Difficulty<select v-model="difficulty">
        <option value="">All levels</option>
        <option>Introductory</option>
        <option>Intermediate</option>
      </select></label
    ><label
      >Topic<select v-model="topic">
        <option value="">All topics</option>
        <option v-for="t in topics" :key="t">{{ t }}</option>
      </select></label
    >
  </div>
  <p role="status">{{ filtered.length }} examples</p>
  <div class="example-list">
    <button
      v-for="e in filtered"
      :key="e.id"
      :aria-pressed="selected === e.id"
      @click="selected = e.id"
    >
      <img :src="previews.get(e.id)" alt="" /><strong>{{ e.title }}</strong
      ><span>{{ e.difficulty }}</span>
    </button>
  </div>
  <p v-if="!filtered.length">
    No examples match. Try another search or clear the filters.
  </p>
  <section v-if="filtered.length" aria-label="Example details">
    <h3>{{ entry.title }}</h3>
    <p>{{ entry.description }}</p>
    <p v-if="entry.id === 'sustainable-manufacturing'">
      Exchange XML limitation: the pinned schema does not support this example’s
      ValueStream concept.
    </p>
    <ol>
      <li v-for="task in entry.tasks" :key="task">{{ task }}</li>
    </ol>
    <details>
      <summary>Sources and adaptation</summary>
      <p>{{ entry.sourceBasis }}</p>
      <ul>
        <li v-for="source in entry.sources" :key="source">
          <a :href="source" target="_blank" rel="noopener noreferrer">{{
            source
          }}</a>
        </li>
      </ul>
    </details>
    <button class="primary" :disabled="busy" @click="open">
      {{ busy ? "Saving workspace…" : "Open editable copy" }}
    </button>
  </section>
</template>
<style scoped>
.example-filters {
  display: flex;
  gap: 12px;
  flex-wrap: wrap;
}
.example-filters label {
  flex: 1;
  min-width: 120px;
}
.example-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  max-height: 340px;
  overflow: auto;
  padding: 3px;
}
.example-list button {
  display: flex;
  flex-direction: column;
  text-align: left;
  gap: 6px;
  padding: 12px;
  white-space: normal;
}
.example-list button[aria-pressed="true"] {
  outline: 2px solid var(--accent);
}
.example-list img {
  width: 100%;
  height: 100px;
  object-fit: contain;
}
.example-list span {
  font-size: 12px;
}
section {
  margin-top: 20px;
}
section .primary {
  margin-top: 16px;
}
@media (max-width: 480px) {
  .example-list {
    grid-template-columns: 1fr;
  }
  .example-filters {
    display: block;
  }
}
</style>
