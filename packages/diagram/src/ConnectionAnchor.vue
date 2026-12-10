<script setup lang="ts">
import { Handle, Position } from "@vue-flow/core";
</script>
<template>
  <div class="connection-anchor">
    <Handle id="source:right" type="source" :position="Position.Right" /><Handle
      id="target:left"
      type="target"
      :position="Position.Left"
    />
  </div>
</template>
<style>
.connection-anchor {
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.connection-anchor .vue-flow__handle {
  width: 1px;
  height: 1px;
  min-width: 0;
  min-height: 0;
}
</style>
