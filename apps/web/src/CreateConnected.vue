<script setup lang="ts">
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
  Object.entries(layers)
    .map(([layer, types]) => ({
      layer,
      types: types.filter((t) =>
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
<style scoped>
.connect-radio {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  min-height: 0;
  opacity: 0;
  padding: 0;
  margin: 0;
  cursor: pointer;
  z-index: 1;
}

.connect-header {
  padding: 24px 54px 0 24px;
}
.connect-header p {
  margin-bottom: 16px;
}
.connect-body {
  display: grid;
  grid-template-columns: minmax(240px, 0.85fr) minmax(0, 1.3fr);
}
.connect-palette {
  padding: 8px 20px 20px 24px;
  border-right: 1px solid var(--border);
  min-width: 0;
}
.connect-settings {
  padding: 8px 24px 20px;
  min-width: 0;
}
.connect-modes {
  display: flex;
  padding: 3px;
  background: var(--background);
  border-radius: 6px;
  gap: 3px;
}
.connect-modes button {
  flex: 1;
  padding: 8px;
  border: 0;
  background: transparent;
}
.connect-modes button[aria-pressed="true"] {
  background: var(--panel);
  color: var(--accent);
  font-weight: 650;
}
.connect-search {
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 8px;
  margin: 14px 0 8px;
  color: var(--muted);
}
.connect-search input {
  min-width: 0;
  width: 100%;
}
.connect-element-list {
  max-height: 370px;
  overflow: auto;
  padding: 3px;
}
.connect-element-list summary {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 4px;
  cursor: pointer;
  list-style: none;
  font-weight: 650;
  font-size: 12px;
  color: var(--muted);
}
.connect-element-list summary::-webkit-details-marker {
  display: none;
}
.connect-element-list summary > svg {
  margin-left: auto;
}
.connect-element-list details[open] > summary > svg {
  transform: rotate(90deg);
}
.connect-layer-dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
  border: 1px solid var(--field-border);
}
.connect-element {
  position: relative;
  display: flex;
  flex-direction: row;
  align-items: center;
  gap: 10px;
  padding: 9px 8px;
  border: 1px solid transparent;
  border-radius: 5px;
  cursor: pointer;
  margin: 2px 0;
  font-size: 13px;
  font-weight: 400;
}
.connect-element > span {
  flex: 1;
  overflow-wrap: anywhere;
  min-width: 0;
}
.connect-element small {
  display: block;
  color: var(--muted);
  margin-top: 3px;
}
.connect-element:hover,
.connect-relation:hover {
  background: var(--hover);
}
.chosen {
  background: var(--active);
  border-color: var(--active-border);
  color: var(--active-ink);
}
.connect-element:focus-within,
.connect-relation:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.connect-selected {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 14px;
}
.connect-name {
  display: flex;
  flex-direction: column;
  gap: 6px;
  font-size: 12px;
}
.connect-name input {
  width: 100%;
}
.connect-hint {
  margin: 12px 0 18px;
  font-size: 12px;
}
.connect-hint summary {
  color: var(--muted);
  cursor: pointer;
}
.connect-relations {
  border: 0;
  padding: 0;
  margin: 18px 0 8px;
  min-width: 0;
}
.connect-relations legend {
  font-weight: 650;
  font-size: 12px;
  margin-bottom: 8px;
}
.connect-relation-list {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 6px;
}
.connect-relation {
  position: relative;
  display: flex;
  flex-direction: row;
  gap: 7px;
  align-items: center;
  padding: 7px;
  margin: 0;
  border: 1px solid var(--border);
  border-radius: 5px;
  cursor: pointer;
  font-size: 12px;
  font-weight: 400;
  min-height: 44px;
}
.connect-relation.chosen {
  border-color: var(--active-border);
}
.connect-relation > .relationship-line-preview {
  width: 50px;
  height: 22px;
  flex-shrink: 0;
}
.connect-relation > span {
  flex: 1;
  min-width: 0;
}
.connect-relation > svg:last-child:not(.relationship-line-preview) {
  flex-shrink: 0;
}
.connect-settings .connect-explanation {
  font-size: 12px;
  line-height: 1.5;
  margin: 10px 0 18px;
  min-height: 36px;
}
.connect-preview {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 14px 0;
  border-block: 1px solid var(--border);
}
.connect-preview > .relationship-line-preview {
  width: 65px;
  flex-shrink: 0;
  color: var(--accent);
}
.connect-endpoint {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-width: 0;
  font-size: 12px;
  overflow-wrap: anywhere;
}
.connect-endpoint small {
  color: var(--muted);
}
.connect-reverse {
  margin-top: 8px;
  font-size: 12px;
}
.connect-footer {
  position: sticky;
  bottom: -1px;
  background: var(--panel);
  border-top: 1px solid var(--border);
  padding: 14px 24px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  z-index: 1;
}
.connect-footer > p {
  width: 100%;
  margin: 0;
}
.connect-undo {
  color: var(--muted);
  font-size: 12px;
  flex: 1;
}
.connect-actions {
  display: flex;
  gap: 8px;
}
@media (max-width: 650px) {
  .connect-header {
    padding: 16px 48px 0 16px;
  }
  .connect-header h2 {
    font-size: 18px;
  }
  .connect-header p {
    margin-bottom: 8px;
  }
  .connect-body {
    grid-template-columns: minmax(0, 1fr);
  }
  .connect-palette {
    border-right: 0;
    border-bottom: 1px solid var(--border);
    padding: 0 18px 12px;
  }
  .connect-settings {
    padding: 18px;
  }
  .connect-element-list {
    max-height: 190px;
  }
  .connect-footer {
    padding: 12px 18px;
  }
  .connect-undo {
    display: none;
  }
  .connect-actions {
    width: 100%;
  }
  .connect-actions > button {
    flex: 1;
  }
}
</style>
