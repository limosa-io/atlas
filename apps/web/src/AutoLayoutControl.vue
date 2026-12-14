<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from "vue";
import { ChevronDown, LayoutGrid, Route } from "lucide-vue-next";
import {
  layoutStrategies,
  type LayoutStrategy,
} from "../../../packages/core/src/layout.js";
const strategy = defineModel<LayoutStrategy>("strategy", { required: true });
const direction = defineModel<string>("direction", { required: true });
const preservePoints = defineModel<boolean>("preservePoints", {
  required: true,
});
const automaticRouting = defineModel<boolean>("automaticRouting", {
  default: true,
});
defineProps<{ bpmn?: boolean; busy: boolean; hasConnections: boolean }>();
const emit = defineEmits<{ apply: []; reroute: [] }>();
const open = ref(false);
const root = ref<HTMLElement>();
const toggle = ref<HTMLButtonElement>();
function outside(event: PointerEvent) {
  if (!root.value?.contains(event.target as Node)) open.value = false;
}
function escape(event: KeyboardEvent) {
  if (!open.value) return;
  event.preventDefault();
  open.value = false;
  toggle.value?.focus();
}
function focusout(event: FocusEvent) {
  if (event.relatedTarget && !root.value?.contains(event.relatedTarget as Node))
    open.value = false;
}
onMounted(() => document.addEventListener("pointerdown", outside));
onBeforeUnmount(() => document.removeEventListener("pointerdown", outside));
</script>

<template>
  <div
    ref="root"
    class="auto-layout-control"
    @keydown.esc.stop="escape"
    @focusout="focusout"
  >
    <button
      class="auto-layout-apply"
      :disabled="busy"
      :title="`Auto layout: ${layoutStrategies.find((option) => option.id === strategy)?.label}`"
      @click="
        open = false;
        emit('apply');
      "
    >
      <LayoutGrid :size="16" aria-hidden="true" />Auto layout
    </button>
    <button
      ref="toggle"
      class="auto-layout-toggle"
      :disabled="busy"
      aria-label="Auto layout options"
      :aria-expanded="open"
      aria-controls="auto-layout-options"
      @click="open = !open"
    >
      <ChevronDown :size="14" aria-hidden="true" />
    </button>
    <button
      class="reroute-view"
      :disabled="busy || !hasConnections"
      title="Set both ends of every connection to Automatic without moving elements"
      @click="
        open = false;
        emit('reroute');
      "
    >
      <Route :size="16" aria-hidden="true" />Reroute view
    </button>
    <div v-if="open" id="auto-layout-options" class="auto-layout-options">
      <label
        >Strategy
        <select
          v-model="strategy"
          aria-label="Auto layout strategy"
          :disabled="busy"
        >
          <option
            v-for="option in layoutStrategies.filter(
              (o) => !bpmn || o.id !== 'archimate',
            )"
            :key="option.id"
            :value="option.id"
          >
            {{ option.label }}
          </option>
        </select>
      </label>
      <label v-if="strategy === 'flow'"
        >Direction
        <select
          v-model="direction"
          aria-label="Auto layout direction"
          :disabled="busy"
        >
          <option value="RIGHT">Left to right</option>
          <option value="DOWN">Top to bottom</option>
        </select>
      </label>
      <label class="auto-layout-routing">
        <input v-model="automaticRouting" type="checkbox" :disabled="busy" />
        <span>Set all connections to Automatic routing</span>
      </label>
      <label class="auto-layout-routing">
        <input v-model="preservePoints" type="checkbox" :disabled="busy" />
        <span>Keep manual bends and guided points</span>
      </label>
      <p>
        Reroute view sets both ends to Automatic and leaves elements in place.
      </p>
      <p>Choose a strategy, then click Auto layout.</p>
    </div>
  </div>
</template>

<style>
.auto-layout-control {
  position: relative;
  display: flex;
  flex: 0 0 auto;
}
.auto-layout-control .auto-layout-apply {
  border-radius: 6px 0 0 6px;
  white-space: nowrap;
}
.auto-layout-control .auto-layout-toggle {
  border-radius: 0 6px 6px 0;
  margin-left: -1px;
  padding-inline: 7px;
  flex: 0 0 auto;
}
.auto-layout-control .reroute-view {
  margin-left: 5px;
  white-space: nowrap;
}
.auto-layout-options {
  position: absolute;
  top: calc(100% + 6px);
  left: 0;
  z-index: 80;
  width: 230px;
  max-width: calc(100vw - 32px);
  padding: 14px;
  background: var(--panel, #fff);
  border: 1px solid var(--border);
  border-radius: 6px;
  box-shadow: 0 6px 16px #24344322;
}
.auto-layout-options label {
  display: grid;
  gap: 6px;
  font-size: 12px;
  font-weight: 600;
}
.auto-layout-options label + label {
  margin-top: 12px;
}
.auto-layout-options .auto-layout-routing {
  grid-template-columns: auto 1fr;
  align-items: start;
  gap: 8px;
  line-height: 1.5;
}
.auto-layout-routing input {
  margin: 3px 0 0;
}
.auto-layout-options select {
  width: 100%;
  min-width: 0;
  font-weight: 400;
}
.auto-layout-options p {
  margin: 12px 0 0;
  font-size: 12px;
  color: var(--muted, #536477);
  line-height: 1.5;
}
@media (max-width: 600px) {
  .auto-layout-options {
    left: 0;
    right: auto;
  }
  .auto-layout-options select {
    min-height: 44px;
  }
  .auto-layout-control .auto-layout-toggle {
    min-width: 32px;
  }
}
</style>
