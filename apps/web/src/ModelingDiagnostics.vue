<script setup lang="ts">
import { computed, ref } from "vue";
import { diagnostics, label } from "../../../packages/core/src/model.js";
import {
  diagnosticAdvice,
  diagnosticLocations,
  diagnosticRepairs,
} from "../../../packages/core/src/modeling-help.js";
import { plain, useEditor } from "./store";
const props = defineProps<{ locate: (id: string, viewId?: string) => void }>();
const store = useEditor();
const issues = computed(() => diagnostics(store.model));
const selected = ref(""),
  saving = ref(false),
  error = ref("");
const active = computed(() =>
  issues.value.find((d) => `${d.code}:${d.objectId}` === selected.value),
);
const repairs = computed(() =>
  active.value ? diagnosticRepairs(plain(store.model), active.value) : [],
);
const locations = computed(() =>
  active.value ? diagnosticLocations(store.model, active.value.objectId) : [],
);
const choice = ref("");
const preview = computed(() =>
  repairs.value.find((r) => r.label === choice.value),
);
async function repair() {
  if (!preview.value) return;
  saving.value = true;
  error.value = "";
  try {
    await store.apply(preview.value.commands);
    choice.value = "";
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <section aria-label="Modeling assistance" class="modeling-assistance">
    <h3>Validation and guidance</h3>
    <p v-if="!issues.length">
      No reference, relationship-type or junction errors found. Formal
      conformance is not established by these checks.
    </p>
    <label v-else
      >Issue to review<select v-model="selected" @change="choice = ''">
        <option disabled value="">Choose an issue ({{ issues.length }})</option>
        <option
          v-for="d in issues"
          :key="d.code + d.objectId"
          :value="`${d.code}:${d.objectId}`"
        >
          {{ d.severity }}: {{ d.message }}
        </option>
      </select></label
    >
    <template v-if="active">
      <p>{{ active.message }}</p>
      <p>{{ diagnosticAdvice(active) }}</p>
      <p v-if="!locations.length" class="muted">
        This object has no visual occurrence. Review its model data before
        changing it.
      </p>
      <div class="inline-actions">
        <button
          v-for="l in locations"
          :key="l.viewId + l.objectId"
          @click="props.locate(l.objectId, l.viewId)"
        >
          Locate in
          {{ label(store.model.views.find((v) => v.id === l.viewId)!) }}
        </button>
      </div>
      <template v-if="repairs.length">
        <label
          >Repair option<select v-model="choice">
            <option value="">Choose a repair to preview</option>
            <option v-for="r in repairs" :key="r.label">{{ r.label }}</option>
          </select></label
        >
        <template v-if="preview"
          ><p>{{ preview.explanation }}</p>
          <p class="muted">
            {{ locations.length }} visual occurrence(s). The change is undoable;
            no concepts or relationships are deleted.
          </p>
          <button :disabled="saving" @click="repair">
            Apply selected repair
          </button></template
        >
      </template>
    </template>
    <p v-if="error" role="alert">{{ error }}</p>
  </section>
</template>
