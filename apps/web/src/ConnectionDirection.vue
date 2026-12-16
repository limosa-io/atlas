<script setup lang="ts">
import { ArrowDownUp } from "lucide-vue-next";
import ConceptIcon from "../../../packages/diagram/src/ConceptIcon.vue";

defineProps<{
  from: string;
  to: string;
  fromType?: string;
  toType?: string;
  reason?: string;
  hint?: string;
}>();
defineEmits<{ reverse: [] }>();
</script>

<template>
  <div class="direction" role="group" aria-label="Connection preview">
    <div class="endpoints" aria-live="polite" aria-atomic="true">
      <small>From</small>
      <span :title="from"
        ><ConceptIcon v-if="fromType" :type="fromType" />{{ from }}</span
      >
      <small>To</small>
      <span :title="to"
        ><ConceptIcon v-if="toType" :type="toType" />{{ to }}</span
      >
    </div>
    <button
      type="button"
      aria-label="Reverse direction"
      :title="reason || hint || 'Reverse direction'"
      :disabled="!!reason"
      @click="$emit('reverse')"
    >
      <ArrowDownUp :size="17" aria-hidden="true" />Reverse
    </button>
    <small v-if="reason || hint" class="hint">{{ reason || hint }}</small>
  </div>
</template>

<style scoped>
.direction {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  padding: 9px 10px;
  border-radius: 8px;
  background: var(--background);
  color: var(--ink);
  font-size: 13px;
}
.endpoints {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 6px 9px;
  align-items: center;
}
small {
  color: var(--muted);
  font-size: 12px;
}
span {
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow-wrap: anywhere;
  white-space: normal;
  font-weight: 550;
}
span :deep(svg) {
  width: 21px;
  height: 16px;
  vertical-align: middle;
  margin-right: 6px;
}
.direction button {
  flex-direction: column;
  gap: 2px;
  padding: 5px 8px;
  min-height: 44px;
  color: var(--active-ink);
  border-color: var(--active-border);
  font-size: 12px;
  font-weight: 600;
}
.direction button:enabled:hover {
  background: var(--active);
  border-color: var(--accent);
}
.hint {
  grid-column: 1 / -1;
  line-height: 1.4;
}
</style>
