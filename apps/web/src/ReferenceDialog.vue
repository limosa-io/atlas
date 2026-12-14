<script setup lang="ts">
import { bpmnTheme, styleProcess } from "./bpmn-theme";
import { computed, ref, watch, onBeforeUnmount } from "vue";
import {
  emptyModel,
  referenceData,
  label,
  type ReferenceDocument,
} from "../../../packages/core/src/model.js";
import { download } from "./local-files";
import { useEditor } from "./store";
import { plain } from "./snapshot";
const props = defineProps<{ pending?: ReferenceDocument }>();
const emit = defineEmits<{ attached: []; edit: [id: string, page: string] }>();
const store = useEditor();
const selected = ref(store.bpmn?.id ?? store.model.references?.[0]?.id);
const current = computed(
  () =>
    props.pending ??
    store.model.references?.find((r) => r.id === selected.value) ??
    store.model.references?.[0],
);
const host = ref<HTMLDivElement>();
const saved = ref(false);
const warning = ref(""),
  image = ref(""),
  busy = ref(false),
  confirmRemove = ref(false);
const draft = ref<ReferenceDocument>();
const diagrams = ref<string[]>([]),
  diagram = ref("");
let destroy: (() => void) | undefined;
onBeforeUnmount(() => destroy?.());
function bytes(data: string) {
  return Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
}
watch(
  current,
  (r, previous) => {
    draft.value = r && plain(r);
    if (!r || r.id !== previous?.id) saved.value = false;
    diagram.value = "";
    confirmRemove.value = false;
  },
  { immediate: true },
);
watch(
  [current, host, diagram],
  async ([r, el, id], _, cleanup) => {
    destroy?.();
    destroy = undefined;
    image.value = warning.value = "";
    diagrams.value = [];
    if (!r || !el) return;
    let active = true;
    cleanup(() => {
      active = false;
    });
    try {
      if (r.format === "png") {
        image.value = "data:image/png;base64," + r.data;
        return;
      }
      const xml = new TextDecoder().decode(bytes(referenceData(r)));
      if (r.format === "svg") {
        const { default: purify } = await import("dompurify");
        if (!active) return;
        const svg = purify
          .sanitize(xml, {
            USE_PROFILES: { svg: true },
            FORBID_TAGS: [
              "style",
              "image",
              "use",
              "a",
              "foreignObject",
              "animate",
              "animateTransform",
              "set",
            ],
            FORBID_ATTR: ["style", "href", "xlink:href"],
            RETURN_DOM_FRAGMENT: true,
          })
          ?.querySelector("svg");
        if (!svg) throw Error();
        for (const node of [svg, ...svg.querySelectorAll("*")])
          for (const attr of [...node.attributes])
            if (
              /url\s*\(/i.test(attr.value) &&
              !/^url\(#[\w.-]+\)$/.test(attr.value)
            )
              node.removeAttributeNode(attr);
        image.value =
          "data:image/svg+xml;charset=utf-8," +
          encodeURIComponent(new XMLSerializer().serializeToString(svg));
        warning.value =
          "The preview strips scripts, external images and some styles. The original stays unchanged.";
        return;
      }
      const [{ default: Viewer }] = await Promise.all([
        import("bpmn-js/lib/NavigatedViewer"),
        import("bpmn-js/dist/assets/diagram-js.css"),
        import("bpmn-js/dist/assets/bpmn-js.css"),
      ]);
      if (!active) return;
      const viewer = new Viewer({ container: el, ...bpmnTheme });
      styleProcess(viewer);
      destroy = () => viewer.destroy();
      const result = await viewer.importXML(xml, id || undefined);
      if (!active) return;
      diagrams.value = (viewer.getDefinitions()?.diagrams ?? []).map(
        (d: { id: string }) => d.id,
      );
      viewer
        .get<{ zoom: (mode: string) => void }>("canvas")
        .zoom("fit-viewport");
      if (result.warnings.length)
        warning.value =
          "Some BPMN details could not be displayed. Check the original before relying on this preview.";
    } catch {
      if (active)
        warning.value =
          "Preview unavailable. Download the original to inspect the file.";
    }
  },
  { flush: "post", immediate: true },
);
async function openProject() {
  const r = props.pending;
  if (!r || busy.value) return;
  busy.value = true;
  try {
    const model = emptyModel(
      r.name.replace(/(\.bpmn2?)?(\.xml)?$/i, "") || "Process",
    );
    model.references = [plain(r)];
    await store.startProject(model);
    emit("edit", r.id, diagram.value);
  } catch (e) {
    store.error = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
async function save(remove = false, edit = false) {
  const r = draft.value;
  const page = diagram.value;
  if (!r || busy.value) return;
  busy.value = true;
  try {
    await store.apply([
      remove
        ? { type: "removeReference", id: r.id }
        : { type: "putReference", reference: r },
    ]);
    selected.value = remove ? store.model.references?.[0]?.id : r.id;
    saved.value = !remove;
    emit("attached");
    if (edit) emit("edit", r.id, page);
  } catch (e) {
    store.error = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <h2>{{ pending ? "Attach a diagram" : "Reference diagrams" }}</h2>
  <template v-if="current && draft">
    <label v-if="!pending"
      >Document<select v-model="selected">
        <option v-for="r in store.model.references" :key="r.id" :value="r.id">
          {{ r.name }}
        </option>
      </select></label
    >
    <p v-else>
      {{ current.name }} · {{ current.format.toUpperCase() }} ·
      {{ current.format === "bpmn" ? "Editable BPMN" : "Read only" }}. Attaching
      saves the original file with {{ store.model.name
      }}{{ store.cloud ? " in the cloud" : " on this device" }}.
    </p>
    <label v-if="diagrams.length > 1"
      >Diagram<select v-model="diagram">
        <option v-for="(id, i) in diagrams" :key="id" :value="i ? id : ''">
          {{ id }}
        </option>
      </select></label
    >
    <div ref="host" class="reference-preview">
      <img
        v-if="image"
        :src="image"
        :alt="current.name"
        @error="warning = 'Cannot display this image.'"
      />
    </div>
    <p v-if="warning" role="status">{{ warning }}</p>
    <p v-if="!pending && store.model.source?.archive">
      Removing an attachment leaves the original imported ZIP intact.
    </p>
    <div v-if="pending && current.format === 'bpmn'" class="inline-actions">
      <button :disabled="busy" @click="openProject">
        Open as new {{ store.session.email ? "cloud" : "local" }} project
      </button>
      <span>Or attach it to {{ store.model.name }} with optional links.</span>
    </div>
    <div class="links" @change="saved = false">
      <label
        >Linked views<select multiple v-model="draft.viewIds">
          <option v-for="v in store.model.views" :key="v.id" :value="v.id">
            {{ label(v) }}
          </option>
        </select></label
      >
      <label
        >Linked elements<select multiple v-model="draft.elementIds">
          <option v-for="e in store.model.elements" :key="e.id" :value="e.id">
            {{ label(e) }} · {{ e.type }}
          </option>
        </select></label
      >
    </div>
    <div class="inline-actions">
      <span v-if="saved" role="status">Links saved</span
      ><button class="primary" :disabled="busy" @click="save()">
        {{ pending ? "Attach to project" : "Save links" }}
      </button>
      <button
        v-if="current.format === 'bpmn'"
        :disabled="busy"
        @click="pending ? save(false, true) : emit('edit', current.id, diagram)"
      >
        {{ pending ? "Attach and edit" : "Open BPMN editor" }}
      </button>
      <button
        @click="
          download(
            bytes(current.data),
            'application/octet-stream',
            current.name,
          )
        "
      >
        Download original
      </button>
      <button
        v-if="!pending"
        :disabled="busy"
        @click="confirmRemove ? save(true) : (confirmRemove = true)"
      >
        {{ confirmRemove ? "Confirm removal" : "Remove" }}
      </button>
    </div>
  </template>
  <p v-else>Use Import to attach BPMN, SVG or PNG files.</p>
</template>
<style scoped>
.reference-preview {
  height: clamp(210px, 42dvh, 520px);
  border: 1px solid var(--border);
  background: white;
  overflow: hidden;
  margin-block: 12px;
}
.reference-preview img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}
.links {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
  gap: 12px;
  margin-bottom: 16px;
}
.links label {
  min-width: 0;
}
.links select {
  height: 92px;
  width: 100%;
}
</style>
