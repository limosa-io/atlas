<script setup lang="ts">
import { computed, useId } from "vue";
import { edgeNotation } from "./edge-notation.js";
const props = defineProps<{ type: string }>();
const id = useId();
const notation = computed(() => edgeNotation(props.type));
</script>
<template>
  <svg
    class="relationship-line-preview"
    viewBox="0 0 110 28"
    width="110"
    height="28"
    aria-hidden="true"
    focusable="false"
  >
    <defs>
      <marker
        :id="`${id}-end`"
        viewBox="0 0 12 12"
        refX="11"
        refY="6"
        markerWidth="10"
        markerHeight="10"
        orient="auto-start-reverse"
      >
        <path
          v-if="notation.endShape === 'openTriangle'"
          d="M1 1L11 6L1 11Z"
          fill="var(--panel)"
          stroke="currentColor"
        />
        <path
          v-else-if="notation.endShape === 'triangle'"
          d="M1 1L11 6L1 11Z"
          fill="currentColor"
          stroke="currentColor"
        />
        <path v-else d="M2 2L10 6L2 10" fill="none" stroke="currentColor" />
      </marker>
      <marker
        :id="`${id}-start`"
        viewBox="0 0 14 12"
        refX="1"
        refY="6"
        markerWidth="12"
        markerHeight="10"
        orient="auto"
      >
        <path
          v-if="notation.startShape === 'diamond'"
          d="M1 6L7 1L13 6L7 11Z"
          :fill="notation.filledDiamond ? 'currentColor' : 'var(--panel)'"
          stroke="currentColor"
        />
        <circle
          v-else-if="notation.startShape === 'circle'"
          cx="5"
          cy="6"
          r="3"
          fill="currentColor"
        />
        <path v-else d="M10 2L2 6L10 10" fill="none" stroke="currentColor" />
      </marker>
    </defs>
    <path
      d="M7 14H103"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      :stroke-dasharray="notation.dash"
      :marker-end="notation.end ? `url(#${id}-end)` : undefined"
      :marker-start="notation.start ? `url(#${id}-start)` : undefined"
    />
  </svg>
</template>
