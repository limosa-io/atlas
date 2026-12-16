<script setup lang="ts">
import { computed, ref } from "vue";
import { layers, humanize } from "../../../packages/core/src/model.js";
import type { inspectNative } from "../../../packages/adapters/src/bizzdesign.js";

const props = defineProps<{
  inventory: ReturnType<typeof inspectNative>;
  modelIds: string[];
}>();
const mappings = defineModel<Record<string, string>>("mappings", {
  required: true,
});
const diagrams = defineModel<string[]>("diagrams", { required: true });
const types = Object.values(layers).flat().sort();
const message = ref("");
const available = computed(() => {
  const selected = new Set(props.modelIds);
  return [
    ...new Set(
      props.inventory.objects
        .filter(
          (o) =>
            o.archimate &&
            selected.has(o.modelId ?? "") &&
            !/(Folder|Scheme|View)$/.test(o.type),
        )
        .map((o) => o.type),
    ),
  ].sort();
});
const folders = computed(() => {
  const selected = new Set(props.modelIds);
  const groups = new Map<string, { name: string; ids: string[] }>();
  const byId = new Map(props.inventory.objects.map((o) => [o.id, o]));
  const refs = new Map(
    props.inventory.references.map((o) => [o.id, o.attributes.to]),
  );
  for (const node of props.inventory.occurrences) {
    if (
      node.attributes.mm_concept !== "Canvas" ||
      !node.diagramId ||
      !selected.has(node.modelId ?? "")
    )
      continue;
    const semantic = node.attributes.mm_semanticObject;
    let item = byId.get(refs.get(semantic) ?? semantic);
    for (let i = 0; item && i < 256; i++) {
      if (item.type.endsWith(":AbstractFolder")) {
        if (!groups.has(item.id))
          groups.set(item.id, { name: item.name ?? item.id, ids: [] });
        groups.get(item.id)!.ids.push(node.diagramId);
      }
      item = byId.get(item.parentId ?? "");
    }
  }
  return [...groups.values()];
});
const profile = ref("Default");
function preferences(save: boolean) {
  try {
    const key = "atlas-native-map:" + profile.value;
    if (save) {
      localStorage.setItem(key, JSON.stringify(mappings.value));
      message.value = "Saved on this device.";
    } else {
      const raw = localStorage.getItem(key);
      if (!raw) {
        message.value = "No saved profile with this name.";
        return;
      }
      const parsed = JSON.parse(raw);
      mappings.value = Object.fromEntries(
        available.value
          .filter((k) => types.includes(parsed[k]))
          .map((k) => [k, parsed[k]]),
      );
      message.value = "Loaded matching types.";
    }
  } catch {
    message.value = "Profile storage unavailable.";
  }
}
</script>
<template>
  <details v-if="folders.length">
    <summary>Choose diagrams by folder</summary>
    <div class="groups">
      <label
        class="check-label"
        v-for="group in folders"
        :key="group.ids[0] + group.name"
      >
        <input
          type="checkbox"
          :checked="group.ids.every((id) => diagrams.includes(id))"
          @change="
            diagrams = ($event.target as HTMLInputElement).checked
              ? [...new Set([...diagrams, ...group.ids])]
              : diagrams.filter((id) => !group.ids.includes(id))
          "
        />
        {{ group.name }} · {{ group.ids.length }}
      </label>
    </div>
  </details>
  <details v-if="available.length">
    <summary>Review ArchiMate type mappings</summary>
    <p>
      Overrides affect the Atlas interpretation. Updating a package keeps each
      original class. Creating a package uses the mapped class.
    </p>
    <div class="groups">
      <label v-for="key in available" :key="key"
        >{{ key }}
        <select
          :value="mappings[key] ?? ''"
          @change="mappings[key] = ($event.target as HTMLSelectElement).value"
        >
          <option value="">Automatic</option>
          <option v-for="t in types" :key="t" :value="t">
            {{ humanize(t) }}
          </option>
        </select>
      </label>
    </div>
    <label>Mapping profile<input v-model="profile" maxlength="80" /></label>
    <button @click="preferences(true)">Save mappings</button>
    <button @click="preferences(false)">Load mappings</button>
    <p role="status" v-if="message">{{ message }}</p>
  </details>
</template>
<style scoped>
.groups {
  max-height: 200px;
  overflow: auto;
  overflow-wrap: anywhere;
}
</style>
