<script setup lang="ts">
import { conceptIcons } from "./notation.js";
import { layerColors, layerOf } from "../../core/src/model.js";
defineProps<{ type: string }>();
</script>
<template>
  <svg
    viewBox="0 0 28 24"
    width="28"
    height="24"
    aria-hidden="true"
    focusable="false"
    style="flex-shrink: 0"
  >
    <path
      :d="conceptIcons[type] ?? 'M3 3H25V21H3Z'"
      :fill="
        type === 'AndJunction'
          ? 'currentColor'
          : type === 'OrJunction'
            ? '#fff'
            : layerColors[layerOf(type)]
      "
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linejoin="round"
      stroke-linecap="round"
    />
  </svg>
</template>
