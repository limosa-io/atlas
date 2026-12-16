<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import {
  Boxes,
  Waypoints,
  PanelsTopLeft,
  Folders,
  ListFilter,
  Grid3X3,
  ChartGantt,
  GitCompare,
  ChevronLeft,
  ChevronRight,
} from "lucide-vue-next";

const props = defineProps<{ active: string }>();
const emit = defineEmits<{ select: [name: string] }>();
const tabs = [
  { name: "Elements", icon: Boxes },
  { name: "Relationships", icon: Waypoints },
  { name: "Views", icon: PanelsTopLeft },
  { name: "Folders", icon: Folders, start: true },
  { name: "Fields", icon: ListFilter },
  { name: "Matrix", icon: Grid3X3, start: true },
  { name: "Roadmap", icon: ChartGantt },
  { name: "Compare", icon: GitCompare },
];
const list = ref<HTMLElement>();
const before = ref(false);
const after = ref(false);

function measure() {
  const el = list.value!;
  // Measure against the full strip so the chevrons never cause their own overflow.
  const overflow = el.scrollWidth > el.parentElement!.clientWidth + 1;
  before.value = overflow && el.scrollLeft > 1;
  after.value = overflow && el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
}
function reveal() {
  const el = list.value!;
  const selected = el.querySelector<HTMLElement>('[aria-selected="true"]')!;
  const left = selected.offsetLeft;
  const right = left + selected.offsetWidth;
  if (left < el.scrollLeft) el.scrollLeft = left;
  else if (right > el.scrollLeft + el.clientWidth)
    el.scrollLeft = right - el.clientWidth;
  measure();
}
const observer = new ResizeObserver(reveal);
onMounted(() => observer.observe(list.value!));
onUnmounted(() => observer.disconnect());
watch(() => props.active, reveal, { flush: "post" });

function scroll(direction: number) {
  const el = list.value!;
  el.scrollLeft += direction * el.clientWidth * 0.8;
}
function navigate(event: KeyboardEvent, index: number) {
  const count = tabs.length;
  const positions: Record<string, number> = {
    ArrowLeft: (index + count - 1) % count,
    ArrowRight: (index + 1) % count,
    Home: 0,
    End: count - 1,
  };
  const next = positions[event.key];
  if (next === undefined) return;
  event.preventDefault();
  list.value!.querySelectorAll("button")[next].focus({ preventScroll: true });
  emit("select", tabs[next].name);
}
</script>

<template>
  <div class="inventory-tabs">
    <button
      v-if="before || after"
      class="scroll"
      aria-label="Show earlier tabs"
      :disabled="!before"
      @click="scroll(-1)"
    >
      <ChevronLeft :size="18" />
    </button>
    <div
      ref="list"
      role="tablist"
      aria-label="Inventory sections"
      @scroll="measure"
    >
      <button
        v-for="(item, index) in tabs"
        :key="item.name"
        role="tab"
        :id="'inventory-' + item.name"
        aria-controls="inventory-panel"
        :aria-selected="active === item.name"
        :tabindex="active === item.name ? 0 : -1"
        :class="{ start: item.start }"
        @click="emit('select', item.name)"
        @keydown="navigate($event, index)"
      >
        <component :is="item.icon" :size="16" aria-hidden="true" />
        {{ item.name }}
      </button>
    </div>
    <button
      v-if="before || after"
      class="scroll"
      aria-label="Show later tabs"
      :disabled="!after"
      @click="scroll(1)"
    >
      <ChevronRight :size="18" />
    </button>
  </div>
</template>

<style scoped>
.inventory-tabs {
  flex: none;
  display: flex;
  border-bottom: 1px solid var(--border);
}
[role="tablist"] {
  display: flex;
  position: relative;
  overflow-x: auto;
  scrollbar-width: none;
  gap: 2px;
}
button {
  background: transparent;
  border: none;
  color: var(--muted);
  flex: none;
  font-size: 13px;
  font-weight: 600;
  min-height: 42px;
  padding: 8px 12px;
}
button:hover:not(:disabled) {
  background: var(--hover);
  color: var(--ink);
}
button:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -3px;
}
[role="tab"] {
  position: relative;
  border-radius: 6px 6px 0 0;
  border-bottom: 3px solid transparent;
  padding-top: 11px;
}
[role="tab"][aria-selected="true"] {
  color: var(--active-ink);
  background: var(--active);
  border-bottom-color: var(--accent);
}
.start {
  margin-left: 16px;
}
.start::before {
  content: "";
  position: absolute;
  left: -10px;
  height: 18px;
  border-left: 1px solid var(--border);
}
.scroll {
  padding: 0 8px;
}
@media (max-width: 1030px) {
  [role="tab"] {
    padding-inline: 8px;
  }
  .start {
    margin-left: 10px;
  }
  .start::before {
    left: -7px;
  }
  [role="tab"] svg {
    display: none;
  }
}
</style>
