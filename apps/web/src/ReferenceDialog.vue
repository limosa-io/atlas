<script setup lang="ts">
import { currentData } from "../../../packages/adapters/src/structured.js";

import DocumentCanvas from "../../../packages/diagram/src/DocumentCanvas.vue";
import { readDiagram } from "../../../packages/core/src/document-diagram";
import { computed, ref, watch, shallowRef } from "vue";
import {
  emptyModel,
  label,
  type ReferenceDocument,
} from "../../../packages/core/src/model.js";
import { download } from "./local-files";
import { useEditor } from "./store";
import { plain } from "./snapshot";
const props = defineProps<{ pending?: ReferenceDocument }>();
const emit = defineEmits<{
  attached: [];
  edit: [id: string, page: string];
  locate: [id: string, viewId: string];
}>();
const store = useEditor();
const selected = ref(store.bpmn?.id ?? store.model.references?.[0]?.id);
const current = computed(
  () =>
    props.pending ??
    store.model.references?.find((r) => r.id === selected.value) ??
    store.model.references?.[0],
);
const linkedViews = computed(() => {
  const r = current.value;
  if (!r || props.pending) return [];
  const linked = new Set(r.elementIds);
  return store.model.views.flatMap((v) => {
    const id = v.nodes.find(
      (n) => n.elementId && linked.has(n.elementId),
    )?.elementId;
    return id || r.viewIds.includes(v.id)
      ? [{ id: id ?? v.id, view: v.id, name: label(v) }]
      : [];
  });
});
const host = ref<HTMLDivElement>();
const saved = ref(false);
const warning = ref(""),
  image = ref(""),
  busy = ref(false),
  confirmRemove = ref(false);
const draft = ref<ReferenceDocument>();
const diagrams = ref<string[]>([]),
  diagram = ref("");
const preview = shallowRef<ReturnType<typeof readDiagram>>();
import {decoded as bytes} from "../../../packages/adapters/src/xml.js";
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
    preview.value = undefined;
    image.value = warning.value = "";
    diagrams.value = [];
    if (!r || !el) return;
    let active = true;
    cleanup(() => {
      active = false;
    });
    try {
      if (r.format === "png" || r.format === "jpg") {
        image.value =
          (r.format === "jpg"
            ? "data:image/jpeg;base64,"
            : "data:image/png;base64,") + r.data;
        return;
      }
      if (r.format === "svg") {
        const xml = new TextDecoder().decode(bytes(currentData(r)));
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
      if (r.format !== "bpmn") {
        warning.value =
          r.format === "dmn"
            ? "Open the decision editor to inspect requirements, tables and expressions."
            : "Preserved as a download only.";
        return;
      }
      const parsed = readDiagram(r, id);
      preview.value = parsed;
      diagrams.value = parsed.diagrams.map((d) => d.id);
      if (parsed.incomplete)
        warning.value = "Some details are preserved in XML only.";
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
      r.name.replace(/(\.bpmn2?|\.dmn)?(\.xml)?$/i, "") ||
        (r.format === "dmn" ? "Decision" : "Process"),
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
      {{
        ["bpmn", "dmn"].includes(current.format)
          ? "Editable " + current.format.toUpperCase()
          : "Read only"
      }}. Attaching saves the original file with {{ store.model.name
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
      <DocumentCanvas v-if="preview" :diagram="preview" readonly />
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
    <div
      v-if="pending && ['bpmn', 'dmn'].includes(current.format)"
      class="inline-actions"
    >
      <button :disabled="busy" @click="openProject">
        Open as new {{ store.session.email ? "cloud" : "local" }} project
      </button>
      <span>Or attach it to {{ store.model.name }} with optional links.</span>
    </div>
    <div v-if="linkedViews.length" class="inline-actions">
      <button
        v-for="target in linkedViews"
        :key="target.view"
        @click="emit('locate', target.id, target.view)"
      >
        Go to {{ target.name }}
      </button>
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
        v-if="['bpmn', 'dmn'].includes(current.format)"
        :disabled="busy"
        @click="pending ? save(false, true) : emit('edit', current.id, diagram)"
      >
        {{
          pending
            ? "Attach and edit"
            : "Open " + current.format.toUpperCase() + " editor"
        }}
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
