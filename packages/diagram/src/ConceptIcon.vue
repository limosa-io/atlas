<script setup lang="ts">
import { glyph, glyphPaths } from "./glyphs.js";
import { layerColors, layerOf } from "../../core/src/model.js";
defineProps<{ type: string }>();
</script>
<template>
  <svg
    class="atlas-glyph"
    viewBox="0 0 28 24"
    width="28"
    height="24"
    aria-hidden="true"
    focusable="false"
    :style="{ '--layer-fill': layerColors[layerOf(type)] }"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linejoin="round"
    stroke-linecap="round"
    :fill="
      type === 'OrJunction'
        ? 'var(--panel, white)'
        : 'var(--icon-fill, var(--layer-fill))'
    "
    v-html="glyphPaths(glyph(type) ?? { body: 'M3 3H25V21H3Z' })"
  />
</template>
<style scoped>
.atlas-glyph {
  flex-shrink: 0;
  color: var(--ink);
}
:root[data-theme="dark"] .atlas-glyph {
  --icon-fill: color-mix(in srgb, var(--layer-fill) 33%, var(--panel));
}
</style>
