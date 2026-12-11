<script setup lang="ts">
import { nextTick, onMounted, onUnmounted, ref, type CSSProperties } from "vue";
import type { MenuAction } from "./context-actions";
const props = defineProps<{ x: number; y: number; actions: MenuAction[] }>();
const emit = defineEmits<{
  close: [restore: boolean];
  choose: [action: MenuAction];
}>();
const menu = ref<HTMLElement>();
const position = ref<CSSProperties>({
  left: "0px",
  top: "0px",
  visibility: "hidden",
});
let search = "",
  lastKey = 0;
function items() {
  return Array.from(
    menu.value?.querySelectorAll<HTMLButtonElement>("[role=menuitem]") ?? [],
  );
}
function keydown(e: KeyboardEvent) {
  e.stopPropagation();
  const buttons = items(),
    index = buttons.indexOf(document.activeElement as HTMLButtonElement);
  if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
    e.preventDefault();
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? buttons.length - 1
          : (index + (e.key === "ArrowDown" ? 1 : -1) + buttons.length) %
            buttons.length;
    buttons[next]?.focus();
  } else if (e.key === "Escape" || e.key === "Tab") {
    e.preventDefault();
    emit("close", true);
  } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && e.key !== " ") {
    if (Date.now() - lastKey > 600) search = "";
    lastKey = Date.now();
    search += e.key.toLowerCase();
    const ordered = [
      ...buttons.slice(index + 1),
      ...buttons.slice(0, index + 1),
    ];
    ordered
      .find((b) => b.textContent?.trim().toLowerCase().startsWith(search))
      ?.focus();
  }
}
function outside(e: PointerEvent) {
  if (!menu.value?.contains(e.target as Node)) emit("close", false);
}
function dismiss() {
  emit("close", false);
}
onMounted(async () => {
  await nextTick();
  const rect = menu.value!.getBoundingClientRect();
  position.value = {
    left: `${Math.max(8, Math.min(props.x, innerWidth - rect.width - 8))}px`,
    top: `${Math.max(8, Math.min(props.y, innerHeight - rect.height - 8))}px`,
    visibility: "visible",
  };
  await nextTick();
  items()[0]?.focus();
  window.addEventListener("pointerdown", outside, true);
  window.addEventListener("resize", dismiss);
  window.addEventListener("wheel", dismiss, { passive: true });
});
onUnmounted(() => {
  window.removeEventListener("pointerdown", outside, true);
  window.removeEventListener("resize", dismiss);
  window.removeEventListener("wheel", dismiss);
});
</script>
<template>
  <Teleport to="body">
    <div
      ref="menu"
      class="context-menu"
      role="menu"
      aria-label="Context actions"
      :style="position"
      @keydown="keydown"
      @contextmenu.prevent
      @wheel.stop
    >
      <template v-for="action in actions" :key="action.id">
        <div
          v-if="action.separator"
          role="separator"
          class="context-separator"
        />
        <button
          role="menuitem"
          tabindex="-1"
          :aria-disabled="action.disabled || undefined"
          :class="{ danger: action.danger }"
          @click="!action.disabled && emit('choose', action)"
        >
          <span>{{ action.label }}</span><kbd
            v-if="action.shortcut"
            aria-hidden="true"
            >{{ action.shortcut }}</kbd
          >
        </button>
      </template>
    </div>
  </Teleport>
</template>
<style>
.context-menu {
  position: fixed;
  z-index: 200;
  width: max-content;
  min-width: 220px;
  max-width: calc(100vw - 16px);
  max-height: calc(100dvh - 16px);
  overflow: auto;
  padding: 5px;
  background: var(--panel);
  border-radius: 6px;
  box-shadow: 0 6px 24px #24344330;
}
.context-menu button {
  display: flex;
  width: 100%;
  align-items: center;
  justify-content: space-between;
  gap: 20px;
  text-align: left;
  border: 0;
  background: transparent;
  padding: 9px 11px;
}
.context-menu button:hover,
.context-menu button:focus-visible {
  background: var(--hover);
}
.context-menu button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.context-menu button[aria-disabled="true"] {
  color: var(--muted);
  opacity: 0.65;
  cursor: default;
}
.context-menu kbd {
  font: inherit;
  font-size: 11px;
  color: var(--muted);
}
.context-separator {
  height: 1px;
  background: var(--border);
  margin: 5px;
}
@media (pointer: coarse) {
  .context-menu button {
    min-height: 44px;
  }
}
</style>
