<script setup lang="ts">
import { languageForView } from "../../../packages/core/src/languages.js";
import { computed, ref, watch, onMounted, nextTick } from "vue";
import { Check, ChevronRight, Search, ArrowLeftRight } from "lucide-vue-next";
import {
  humanize,
  label,
  layers,
  layerOf,
  layerColors,
  uid,
  type Point,
} from "../../../packages/core/src/model.js";
import {
  createConnected,
  type ConnectionSide,
} from "../../../packages/core/src/modeling.js";
import {
  defaultConnectionType,
  defaultElementName,
  defaultRelationship,
} from "../../../packages/core/src/connection-defaults.js";
import {
  permittedRelationships,
  relationshipDescriptions,
} from "../../../packages/core/src/relationships.js";
import { conceptHints } from "../../../packages/core/src/modeling-help.js";
import ConceptIcon from "../../../packages/diagram/src/ConceptIcon.vue";
import RelationshipPreview from "../../../packages/diagram/src/RelationshipPreview.vue";
import { plain, useEditor } from "./store";
const props = defineProps<{
  sourceId: string;
  viewId: string;
  position?: Point;
  placementSide?: ConnectionSide;
  reverse?: boolean;
}>();
const emit = defineEmits<{ saved: [id: string]; cancel: [] }>();
const store = useEditor();
const searchInput = ref<HTMLInputElement>();
onMounted(async () => {
  await nextTick();
  requestAnimationFrame(() => {
    searchInput.value?.focus({ preventScroll: true });
    const dialog = searchInput.value?.closest(".dialog");
    if (dialog) dialog.scrollTop = 0;
  });
});
const source = computed(() =>
  store.model.elements.find(
    (e) =>
      e.id ===
      store.model.views
        .find((v) => v.id === props.viewId)
        ?.nodes.find((n) => n.id === props.sourceId)?.elementId,
  ),
);
const mode = ref("new"),
  type = ref(
    defaultConnectionType(source.value?.type ?? "ApplicationComponent"),
  );
const name = ref(defaultElementName(type.value)),
  targetId = ref(""),
  query = ref("");
const reverse = ref(props.reverse ?? false),
  relationship = ref(""),
  error = ref(""),
  saving = ref(false);
const relationshipChosen = ref(false);
const target = computed(() =>
  store.model.elements.find((e) => e.id === targetId.value),
);
const targetType = computed(() =>
  mode.value === "new" ? type.value : (target.value?.type ?? ""),
);
const targetName = computed(() =>
  mode.value === "new"
    ? name.value.trim() || humanize(type.value)
    : target.value
      ? label(target.value)
      : "Choose an element",
);
const candidateId = uid();
const choices = computed(() => {
  if (!source.value || (mode.value === "existing" && !target.value)) return [];
  const id = mode.value === "existing" ? targetId.value : candidateId;
  const model = plain(store.model);
  if (mode.value === "new")
    model.elements.push({
      id,
      type: type.value,
      labels: {},
      documentation: {},
      properties: {},
    });
  return permittedRelationships(
    model,
    reverse.value ? id : source.value.id,
    reverse.value ? source.value.id : id,
  );
});
watch(
  [choices, targetType, reverse],
  () => {
    if (
      !relationshipChosen.value ||
      !choices.value.includes(relationship.value)
    ) {
      relationship.value = defaultRelationship(
        reverse.value ? targetType.value : (source.value?.type ?? ""),
        reverse.value ? (source.value?.type ?? "") : targetType.value,
        choices.value,
      );
      relationshipChosen.value = false;
    }
  },
  { immediate: true },
);
watch(type, (next, previous) => {
  if (name.value === defaultElementName(previous))
    name.value = defaultElementName(next);
});
watch(mode, () => {
  query.value = "";
  error.value = "";
});
const palette = computed(() =>
  Object.entries(
    store.view.notation
      ? {
          [store.view.family ?? "Types"]: languageForView(store.view).palette(
            store.view.family,
          ),
        }
      : layers,
  )
    .map(([layer, types]) => ({
      layer,
      types: types.filter((t: string) =>
        `${humanize(t)} ${layer}`
          .toLowerCase()
          .includes(query.value.toLowerCase().trim()),
      ),
    }))
    .filter((group) => group.types.length),
);
const existing = computed(() =>
  store.model.elements.filter((e) =>
    `${label(e)} ${humanize(e.type)}`
      .toLowerCase()
      .includes(query.value.toLowerCase().trim()),
  ),
);
const from = computed(() =>
  reverse.value
    ? targetName.value
    : source.value
      ? label(source.value)
      : "Selected element",
);
const to = computed(() =>
  reverse.value
    ? source.value
      ? label(source.value)
      : "Selected element"
    : targetName.value,
);
const fromType = computed(() =>
  reverse.value ? targetType.value : (source.value?.type ?? ""),
);
const toType = computed(() =>
  reverse.value ? (source.value?.type ?? "") : targetType.value,
);
async function save() {
  error.value = "";
  saving.value = true;
  try {
    const result = createConnected(plain(store.model), {
      viewId: props.viewId,
      sourceOccurrence: props.sourceId,
      targetType: type.value,
      targetId: mode.value === "existing" ? targetId.value : undefined,
      name: name.value,
      relationshipType: relationship.value,
      reverse: reverse.value,
      position: props.position,
      placementSide: props.placementSide,
    });
    await store.apply(result.commands);
    emit("saved", result.occurrenceId);
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    saving.value = false;
  }
}
</script>
<template>
  <form @submit.prevent="save" class="connect-form">
    <header class="connect-header">
      <h2>Create and connect</h2>
      <p>
        {{
          placementSide
            ? {
                top: "Add above",
                right: "Add to the right of",
                bottom: "Add below",
                left: "Add to the left of",
              }[placementSide]
            : "Connect to"
        }}
        <strong>{{ source ? label(source) : "the selected element" }}</strong>.
      </p>
    </header>
    <div class="connect-body">
      <section class="connect-palette" aria-label="Choose an element">
        <div
          class="connect-modes"
          role="group"
          aria-label="Element selection mode"
        >
          <button
            type="button"
            :aria-pressed="mode === 'new'"
            @click="mode = 'new'"
          >
            New element
          </button>
          <button
            type="button"
            :aria-pressed="mode === 'existing'"
            @click="mode = 'existing'"
          >
            Use existing
          </button>
        </div>
        <label class="connect-search"
          ><Search :size="16" aria-hidden="true" /><input
            ref="searchInput"
            v-model="query"
            type="search"
            :aria-label="
              mode === 'new' ? 'Search element types' : 'Find existing concept'
            "
            :placeholder="
              mode === 'new' ? 'Search element types…' : 'Find an element…'
            "
        /></label>
        <div
          class="connect-element-list"
          :aria-label="mode === 'new' ? 'Element types' : 'Existing concepts'"
        >
          <template v-if="mode === 'new'">
            <details
              v-for="group in palette"
              :key="group.layer"
              :open="group.layer === layerOf(type) || !!query"
            >
              <summary>
                <span
                  class="connect-layer-dot"
                  :style="{ background: layerColors[group.layer] }"
                />{{ group.layer
                }}<ChevronRight :size="16" aria-hidden="true" />
              </summary>
              <label
                v-for="t in group.types"
                :key="t"
                class="connect-element"
                :class="{ chosen: type === t }"
              >
                <input
                  class="connect-radio"
                  type="radio"
                  name="connected-type"
                  :value="t"
                  v-model="type"
                  :aria-label="humanize(t)"
                />
                <ConceptIcon :type="t" /><span>{{ humanize(t) }}</span
                ><Check v-if="type === t" :size="16" aria-hidden="true" />
              </label>
            </details>
            <p v-if="!palette.length" class="connect-empty" role="status">
              No element types match “{{ query }}”.
              <button type="button" class="quiet" @click="query = ''">
                Clear search
              </button>
            </p>
          </template>
          <template v-else>
            <label
              v-for="e in existing"
              :key="e.id"
              class="connect-element"
              :class="{ chosen: targetId === e.id }"
            >
              <input
                class="connect-radio"
                type="radio"
                name="connected-existing"
                :value="e.id"
                v-model="targetId"
                :aria-label="`${label(e)} · ${humanize(e.type)}`"
              />
              <ConceptIcon :type="e.type" /><span
                >{{ label(e) || "Unnamed element"
                }}<small>{{ humanize(e.type) }}</small></span
              ><Check v-if="targetId === e.id" :size="16" aria-hidden="true" />
            </label>
            <p v-if="!existing.length" class="connect-empty" role="status">
              No matching elements.
              <button
                v-if="query"
                type="button"
                class="quiet"
                @click="query = ''"
              >
                Clear search
              </button>
            </p>
          </template>
        </div>
        <p v-if="mode === 'existing'" class="connect-note">
          Reuses the model element in a new occurrence.
        </p>
      </section>
      <section class="connect-settings" aria-label="Connection settings">
        <div class="connect-selected">
          <ConceptIcon :type="targetType" /><strong>{{
            targetType ? humanize(targetType) : "Select an existing element"
          }}</strong>
        </div>
        <label v-if="mode === 'new'" class="connect-name"
          >Element name<input
            v-model="name"
            aria-label="Element name"
            required
            maxlength="1000"
            @focus="($event.target as HTMLInputElement).select()"
        /></label>
        <p v-else-if="target" class="connect-existing-name">
          {{ label(target) }}
        </p>
        <details v-if="conceptHints[targetType]" class="connect-hint">
          <summary>When to use this element</summary>
          <p>{{ conceptHints[targetType] }}</p>
        </details>
        <fieldset class="connect-relations">
          <legend>Relationship</legend>
          <div class="connect-relation-list">
            <label
              v-for="r in choices"
              :key="r"
              class="connect-relation"
              :class="{ chosen: relationship === r }"
              :title="relationshipDescriptions[r]"
            >
              <input
                class="connect-radio"
                type="radio"
                name="connected-relation"
                :value="r"
                v-model="relationship"
                :aria-label="r"
                @change="relationshipChosen = true"
              />
              <RelationshipPreview :type="r" /><span>{{ humanize(r) }}</span
              ><Check v-if="relationship === r" :size="14" aria-hidden="true" />
            </label>
          </div>
          <p v-if="!choices.length" role="status">
            {{
              mode === "existing" && !target
                ? "Choose an element to see its relationships."
                : "No permitted relationships. Try another element or reverse the direction."
            }}
          </p>
        </fieldset>
        <p v-if="relationship" class="connect-explanation" role="status">
          {{ relationshipDescriptions[relationship] }}
        </p>
        <div class="connect-preview" aria-label="Connection preview">
          <div class="connect-endpoint">
            <small>From</small><ConceptIcon :type="fromType" /><span>{{
              from
            }}</span>
          </div>
          <RelationshipPreview v-if="relationship" :type="relationship" />
          <div class="connect-endpoint">
            <small>To</small><ConceptIcon :type="toType" /><span>{{ to }}</span>
          </div>
        </div>
        <button
          type="button"
          class="quiet connect-reverse"
          @click="reverse = !reverse"
          :aria-pressed="reverse"
        >
          <ArrowLeftRight :size="16" aria-hidden="true" />Reverse direction
        </button>
      </section>
    </div>
    <footer class="connect-footer">
      <p v-if="error" role="alert" class="danger">{{ error }}</p>
      <span class="connect-undo">One undo restores the diagram.</span>
      <div class="connect-actions">
        <button type="button" @click="emit('cancel')">Cancel</button
        ><button
          class="primary"
          :disabled="
            saving ||
            !relationship ||
            !source ||
            (mode === 'new' && !name.trim())
          "
        >
          {{ saving ? "Creating…" : "Create connection" }}
        </button>
      </div>
    </footer>
  </form>
</template>
<style scoped src="./create-connected.css"></style>
