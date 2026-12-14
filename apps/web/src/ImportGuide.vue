<script setup lang="ts">
import { ref } from "vue";
import { Upload } from "lucide-vue-next";

const skip = defineModel<boolean>({ required: true });
const props = defineProps<{ busy: boolean }>();
const emit = defineEmits<{ choose: [file?: File] }>();
const hovering = ref(false);
const formats = [
  [
    "ArchiMate Model Exchange",
    "AMEFF from Archi, Bizzdesign Horizzon or Sparx",
    ".xml",
  ],
  ["Archi", "Native model or archive", ".archimate .zip"],
  [
    "Bizzdesign Enterprise Studio",
    "Select an ArchiMate model from the package.",
    ".xma .xmam",
  ],
  [
    "BlueDolphin",
    "In an Architecture view, choose Download → AMEFF.",
    ".xml .zip",
  ],
  [
    "Sparx Enterprise Architect",
    "Native package XML or experimental SQLite project",
    ".xml .qea .qeax",
  ],
  ["SAP LeanIX", "Experimental inventory import with field mapping", ".xlsx"],
  ["Limosa Atlas", "Editor JSON export", ".json"],
  ["BPMN 2.0", "Editable process with diagram layout", ".bpmn .bpmn2 .xml"],
  [
    "Reference images",
    "Attach to the current project for viewing only.",
    ".svg .png",
  ],
];

function drop(event: DragEvent) {
  hovering.value = false;
  const file = event.dataTransfer?.files[0];
  if (file && !props.busy) emit("choose", file);
}
</script>

<template>
  <h2 id="import-title">Import a model</h2>
  <div
    class="file-drop"
    :class="{ hovering }"
    @dragover.prevent="hovering = !busy"
    @dragleave.self="hovering = false"
    @drop.prevent="drop"
  >
    <Upload :size="23" aria-hidden="true" />
    <div>
      <strong>Drop a file here</strong>
      <span>Review it locally before opening.</span>
    </div>
    <button class="primary" :disabled="busy" @click="emit('choose')">
      Choose file…
    </button>
  </div>
  <table aria-label="Supported imports">
    <thead>
      <tr>
        <th scope="col">Tool or format</th>
        <th scope="col">File extensions</th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="[name, detail, extensions] in formats" :key="name">
        <th scope="row">
          {{ name }}<span>{{ detail }}</span>
        </th>
        <td>
          <code v-for="ext in extensions.split(' ')" :key="ext">{{ ext }}</code>
        </td>
      </tr>
    </tbody>
  </table>
  <p class="limits">
    Files up to <strong>20 MB</strong>. Bizzdesign packages can be up to
    <strong>128 MB</strong>. Keep the original if it exceeds 20 MB.
  </p>
  <label class="check-label">
    <input v-model="skip" type="checkbox" />
    Don’t show me next time
  </label>
</template>

<style scoped>
.file-drop {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 16px;
  border: 1px dashed var(--active-border);
  border-radius: 8px;
  background: var(--notice);
  color: var(--active-ink);
}
.hovering {
  border-color: var(--accent);
  background: var(--selection);
}
.hovering > * {
  pointer-events: none;
}
.file-drop div {
  flex: 1;
}
span {
  display: block;
  font-size: 13px;
  font-weight: 400;
  margin-top: 2px;
  line-height: 1.35;
}
table {
  border-collapse: collapse;
  width: 100%;
  margin-top: 12px;
  text-align: left;
}
th,
td {
  padding: 8px 0;
  border-bottom: 1px solid var(--border);
}
th {
  font-weight: 600;
  padding-right: 12px;
}
thead,
th span,
.limits {
  color: var(--muted);
  font-size: 13px;
}
th:last-child,
td {
  text-align: right;
  padding-right: 0;
}
code {
  display: inline-block;
  color: var(--active-ink);
  background: var(--active);
  border-radius: 4px;
  padding: 3px 6px;
  margin: 2px 0 2px 4px;
  font-size: 13px;
}
.dialog .limits {
  margin: 12px 0;
  line-height: 1.45;
}
.check-label {
  margin: 0;
  cursor: pointer;
}
@media (max-width: 600px) {
  .file-drop {
    gap: 8px;
    padding: 10px;
  }
  .file-drop svg,
  .file-drop strong {
    display: none;
  }
  th,
  td {
    padding-block: 7px;
  }
  td {
    width: 35%;
  }
  code {
    font-size: 12px;
  }
  th span {
    font-size: 12px;
  }
}
</style>
