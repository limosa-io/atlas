<script setup lang="ts">
import { ref } from "vue";
import {
  arrange,
  type Arrangement,
} from "../../../packages/core/src/arrange.js";
import type { View } from "../../../packages/core/src/model.js";
import type { Command } from "../../../packages/core/src/commands.js";
const props = defineProps<{ view: View; ids: string[] }>();
const emit = defineEmits<{
  change: [commands: Command[]];
  error: [message: string];
}>();
const copied = ref<Record<string, unknown>>();
const choices: [Arrangement, string][] = [
  ["left", "Align left"],
  ["center", "Align center"],
  ["right", "Align right"],
  ["top", "Align top"],
  ["middle", "Align middle"],
  ["bottom", "Align bottom"],
  ["width", "Match width"],
  ["height", "Match height"],
  ["size", "Match size"],
  ["horizontal", "Space horizontally"],
  ["vertical", "Space vertically"],
  ["front", "Bring to front"],
  ["back", "Send to back"],
];
function run(action: Arrangement) {
  try {
    emit(
      "change",
      arrange(JSON.parse(JSON.stringify(props.view)), props.ids, action),
    );
  } catch (e) {
    emit("error", (e as Error).message);
  }
}
function copy() {
  const n = props.view.nodes.find((n) => n.id === props.ids[0]);
  if (n) {
    const { zOrder, ...style } = n.style;
    copied.value = JSON.parse(JSON.stringify(style));
  }
}
function paste() {
  if (copied.value)
    emit(
      "change",
      props.view.nodes
        .filter((n) => props.ids.includes(n.id))
        .map((node) => ({
          type: "putOccurrence",
          viewId: props.view.id,
          node: {
            ...JSON.parse(JSON.stringify(node)),
            style: { ...copied.value, zOrder: node.style.zOrder },
          },
        })),
    );
}
</script>
<template>
  <details class="arrange-controls">
    <summary>Arrange</summary>
    <div class="arrange-menu">
      <button
        v-for="[action, name] in choices"
        :disabled="
          ids.length <
          (action === 'front' || action === 'back'
            ? 1
            : action === 'horizontal' || action === 'vertical'
              ? 3
              : 2)
        "
        @click="run(action)"
      >
        {{ name }}</button
      ><button :disabled="!ids.length" @click="copy">Copy format</button
      ><button :disabled="!ids.length || !copied" @click="paste">
        Apply format
      </button>
    </div>
  </details>
</template>
<style>
.arrange-controls {
  position: relative;
  font-size: 12px;
}
.arrange-controls summary {
  cursor: pointer;
  padding: 9px;
  border: 1px solid #d5dce2;
  border-radius: 6px;
}
.arrange-menu {
  position: absolute;
  top: 100%;
  right: 0;
  z-index: 50;
  display: grid;
  grid-template-columns: 1fr 1fr;
  width: 280px;
  background: #fff;
  border: 1px solid #d5dce2;
  padding: 8px;
  gap: 4px;
  box-shadow: 0 6px 16px #24344322;
  max-height: 70vh;
  overflow: auto;
}
.arrange-menu button {
  font-size: 12px;
  text-align: left;
}
</style>
