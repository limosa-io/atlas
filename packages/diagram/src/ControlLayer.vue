<script setup lang="ts">
import { EdgeLabelRenderer } from "@vue-flow/core";
import type { Point } from "../../core/src/model.js";
defineProps<{
  camera?: {
    x: number;
    y: number;
    zoom: number;
    toWorld: (point: Point) => Point;
  };
}>();
</script>
<template>
  <component
    :is="camera ? 'div' : EdgeLabelRenderer"
    :style="
      camera
        ? {
            position: 'absolute',
            inset: 0,
            transformOrigin: '0 0',
            transform: `translate(${camera.x}px,${camera.y}px) scale(${camera.zoom})`,
            pointerEvents: 'none',
          }
        : undefined
    "
  >
    <slot
  /></component>
</template>
