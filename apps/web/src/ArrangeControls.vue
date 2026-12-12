<script setup lang="ts">
import { ref, type Component } from "vue";
import {
  AlignHorizontalJustifyStart,
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignVerticalJustifyStart,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignHorizontalSpaceBetween,
  AlignVerticalSpaceBetween,
  MoveHorizontal,
  MoveVertical,
  Scaling,
  BringToFront,
  SendToBack,
  Copy,
  Paintbrush,
} from "lucide-vue-next";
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
const choices: [Arrangement, string, Component][] = [
  ["left", "Align left", AlignHorizontalJustifyStart],
  ["center", "Align center", AlignHorizontalJustifyCenter],
  ["right", "Align right", AlignHorizontalJustifyEnd],
  ["top", "Align top", AlignVerticalJustifyStart],
  ["middle", "Align middle", AlignVerticalJustifyCenter],
  ["bottom", "Align bottom", AlignVerticalJustifyEnd],
  ["width", "Match width", MoveHorizontal],
  ["height", "Match height", MoveVertical],
  ["size", "Match size", Scaling],
  ["horizontal", "Space horizontally", AlignHorizontalSpaceBetween],
  ["vertical", "Space vertically", AlignVerticalSpaceBetween],
  ["front", "Bring to front", BringToFront],
  ["back", "Send to back", SendToBack],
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
  <details name="canvas-tools" class="arrange-controls">
    <summary>
      <AlignHorizontalJustifyStart class="mobile-only" :size="18" /><span
        >Arrange</span
      >
    </summary>
    <div class="arrange-menu">
      <button
        v-for="[action, name, icon] in choices"
        :key="action"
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
        <component :is="icon" :size="16" aria-hidden="true" />
        <span>{{ name }}</span>
      </button>
      <button :disabled="!ids.length" @click="copy">
        <Copy :size="16" aria-hidden="true" />
        <span>Copy format</span>
      </button>
      <button :disabled="!ids.length || !copied" @click="paste">
        <Paintbrush :size="16" aria-hidden="true" />
        <span>Apply format</span>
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
  border: 1px solid var(--border);
  border-radius: 6px;
}
.arrange-menu {
  position: absolute;
  top: 100%;
  right: 0;
  z-index: 50;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  width: 360px;
  max-width: calc(100vw - 32px);
  background: var(--panel);
  border: 1px solid var(--border);
  padding: 8px;
  gap: 4px;
  box-shadow: 0 6px 16px #24344322;
  max-height: 70vh;
  overflow: auto;
}
.arrange-menu button {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12px;
  text-align: left;
}
.arrange-menu button svg {
  flex-shrink: 0;
}
@media (max-width: 600px) {
  .arrange-menu {
    left: 0;
    right: auto;
  }
}
</style>
