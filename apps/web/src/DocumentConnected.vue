<script setup lang="ts">
import { ref, computed, watch } from "vue";
import { Search } from "lucide-vue-next";
const props = defineProps<{
  types: { id: string; name: string; icon: string }[];
  compatibleOnly?: boolean;
  source: string;
  reverse: boolean;
  existing: { id: string; name: string }[];
  canConnect: (id: string, reverse: boolean, existing: boolean) => string | undefined;
}>();
const emit = defineEmits<{
  cancel: [];
  create: [id: string, name: string, reverse: boolean, existing: boolean];
}>();

const existingMode = ref(false),
  query = ref(""),
  reverse = ref(props.reverse),
  name = ref(""),
  choice = ref("");
const options = computed(() =>
  (existingMode.value ? props.existing.map((e) => ({ ...e, icon: "↗" })) : props.types)
    .filter((t) => !props.compatibleOnly || props.canConnect(t.id, reverse.value, existingMode.value))
    .filter((t) => t.name.toLowerCase().includes(query.value.toLowerCase().trim())),
);
watch(
  options,
  (items) => {
    if (!items.some((i) => i.id === choice.value)) choice.value = items[0]?.id ?? "";
  },
  { immediate: true },
);
const relation = computed(
  () => choice.value && props.canConnect(choice.value, reverse.value, existingMode.value),
);
</script>
<template>
  <form
    class="connect-form"
    @submit.prevent="relation && emit('create', choice, name.trim(), reverse, existingMode)"
  >
    <header class="connect-header">
      <h2>{{ source ? "Create and connect" : "Add element" }}</h2>
      <p v-if="source">
        Connect to <strong>{{ source }}</strong>.
      </p>
    </header>
    <div class="connect-body">
      <section class="connect-palette" aria-label="Choose an element">
        <div v-if="source" class="connect-modes">
          <button
            type="button"
            :aria-pressed="!existingMode"
            @click="
              existingMode = false;
              query = '';
            "
          >
            New element</button
          ><button
            type="button"
            :aria-pressed="existingMode"
            @click="
              existingMode = true;
              query = '';
            "
          >
            Use existing
          </button>
        </div>
        <label class="connect-search"
          ><Search :size="16" /><input
            type="search"
            v-model="query"
            placeholder="Search elements"
            aria-label="Search elements"
        /></label>
        <div class="connect-element-list">
          <label
            v-for="item in options"
            :key="item.id"
            class="connect-element"
            :class="{ chosen: choice === item.id }"
            ><input
              type="radio"
              class="connect-radio"
              v-model="choice"
              :value="item.id"
              :aria-label="item.name"
            /><span aria-hidden="true">{{ item.icon }}</span
            >{{ item.name }}</label
          >
          <p v-if="!options.length" class="connect-empty">No matching elements</p>
        </div>
      </section>
      <section class="connect-settings" aria-label="Connection settings">
        <div class="connect-selected">
          <strong>{{ options.find((o) => o.id === choice)?.name }}</strong>
        </div>
        <label v-if="!existingMode" class="connect-name"
          >Element name<input
            v-model="name"
            aria-label="Element name"
            maxlength="1000"
            placeholder="Optional"
        /></label>
        <fieldset v-if="source" class="connect-relations">
          <legend>Relationship</legend>
          <p role="status">
            {{ relation || "No valid flow in this direction." }}
          </p>
          <label class="reverse"> <input type="checkbox" v-model="reverse" /> Reverse direction</label>
        </fieldset>
      </section>
    </div>
    <footer class="connect-footer">
      <span class="connect-undo">One undo restores the diagram.</span>
      <div class="connect-actions">
        <button type="button" @click="emit('cancel')">Cancel</button
        ><button class="primary" :disabled="!relation">
          {{ source ? "Create connection" : "Add element" }}
        </button>
      </div>
    </footer>
  </form>
</template>
<style scoped src="./create-connected.css"></style>
<style scoped>
.reverse {
  flex-direction: row;
  align-items: center;
  gap: 8px;
}
i {
  font-style: normal;
  font-size: 20px;
}
</style>
