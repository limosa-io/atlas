<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import type { ProjectSnapshot } from "../../../packages/core/src/project";
import { viewSvg } from "./export";
import { useEditor } from "./store";
const props = defineProps<{ id?: string }>();
const store = useEditor();
const root = ref<HTMLElement>();
const image = ref("");
const message = ref("Loading preview…");
const controller = new AbortController();
async function load() {
  try {
    const model = props.id
      ? (
          await store.api<ProjectSnapshot>("/api/projects/" + props.id, {
            signal: controller.signal,
          })
        ).model
      : store.model;
    const view = props.id
      ? model.views.find((v) => v.nodes.length)
      : store.view;
    if (!view?.nodes.length) {
      message.value = "Empty view";
      return;
    }
    image.value =
      "data:image/svg+xml;charset=utf-8," +
      encodeURIComponent(viewSvg(model, view));
  } catch {
    message.value = "Preview unavailable";
  }
}
const observer = new IntersectionObserver((entries) => {
  if (entries.some((entry) => entry.isIntersecting)) {
    observer.disconnect();
    void load();
  }
});
onMounted(() => observer.observe(root.value!));
onUnmounted(() => {
  observer.disconnect();
  controller.abort();
});
</script>
<template>
  <span ref="root" class="preview"
    ><img v-if="image" alt="" :src="image" /><span v-else>{{
      message
    }}</span></span
  >
</template>
<style scoped>
.preview {
  background: #f9fafb radial-gradient(#dbe2e6 0.8px, transparent 0.9px)
    center/14px 14px;
  display: grid;
  place-items: center;
  height: 190px;
  width: 100%;
  color: #536477;
  font-size: 13px;
  padding: 12px;
  grid-template: 100% / 100%;
}
img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
</style>
