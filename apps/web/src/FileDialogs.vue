<script setup lang="ts">
import type { UnwrapRef } from "vue";
import DependencyExplorer from "./DependencyExplorer.vue";
import ModelingDiagnostics from "./ModelingDiagnostics.vue";
import { label, type Element } from "../../../packages/core/src/model.js";
import { useEditor } from "./store";
import type { useModelFiles } from "./use-model-files";
const store = useEditor();
const emit = defineEmits<{ explored: [id: string] }>();
defineProps<{
  modal: string;
  busy: boolean;
  files: UnwrapRef<ReturnType<typeof useModelFiles>>;
  selectedElement?: Element;
  locate: (id: string, viewId?: string) => void;
}>();
</script>
<template>
  <template v-if="modal === 'import' && files.imported"
    ><h2>Import {{ files.imported.model.name }}</h2>
    <p>
      {{ files.imported.summary.elements }} elements ·
      {{ files.imported.summary.relationships }} relationships ·
      {{ files.imported.summary.views }} views
    </p>
    <ul>
      <li v-for="issue in files.imported.issues" :key="issue">{{ issue }}</li>
    </ul>
    <p>
      {{
        store.session.email
          ? "This import creates a new cloud project."
          : "The imported model will become the active project."
      }}
      Your current project stays in local storage.
    </p>
    <button class="primary" :disabled="busy" @click="files.acceptImport">
      Open imported model
    </button></template
  >
  <template v-if="modal === 'export'"
    ><h2>Export model</h2>
    <template v-if="files.libraryModel"
      ><strong>{{ files.libraryModel.name }}</strong>
      <img class="export-preview" alt="Design preview" :src="files.preview" />
      <label
        >Preview view<select v-model="files.viewIndex">
          <option
            v-for="(view, i) in files.libraryModel.views"
            :key="view.id"
            :value="i"
          >
            {{ label(view) }}
          </option>
        </select></label
      ></template
    >
    <label
      >File format<select v-model="files.exportFormat">
        <option value="json">Editor JSON · full fidelity</option>
        <option value="exchange">ArchiMate Model Exchange XML</option>
        <option value="archi">Archi native XML (.archimate)</option>
        <option value="zip">Archi ZIP with retained assets</option>
        <option value="svg">Current view as SVG</option>
        <option value="png">Current view as PNG</option>
      </select></label
    ><label
      v-if="['exchange', 'archi'].includes(files.exportFormat)"
      class="check-label"
      ><input type="checkbox" v-model="files.exportSelected" />Only this view
      and its referenced content</label
    ><template
      v-if="
        files.requiresExportAck &&
        !['svg', 'png', 'json'].includes(files.exportFormat)
      "
      ><h3>Compatibility report</h3>
      <p>
        XML rebuilds supported content. Images, presentation rules, locks,
        collapsed state, unsupported extensions and some style details may be
        omitted. Use Editor JSON to retain all editor data.
      </p>
      <label class="check-label"
        ><input type="checkbox" v-model="files.ack" />I understand that this
        export may omit information.</label
      ></template
    >
    <p v-if="['svg', 'png'].includes(files.exportFormat)" class="muted">
      Export the complete current view, including content outside the screen.
      {{
        files.exportFormat === "svg"
          ? "Copy SVG as markup for pasting into an editor."
          : "Copy PNG as an image for pasting into documents or messages."
      }}
    </p>
    <div class="inline-actions">
      <button
        class="primary"
        :disabled="
          busy ||
          (files.requiresExportAck &&
            !files.ack &&
            !['svg', 'png', 'json'].includes(files.exportFormat))
        "
        @click="files.exportModel"
      >
        {{
          files.nativeSave ? "Save export…" : "Download export"
        }}</button><button
        v-if="['svg', 'png'].includes(files.exportFormat)"
        :disabled="busy"
        @click="files.copyImage"
      >
        Copy {{ files.exportFormat.toUpperCase() }} to clipboard</button
      ><button
        v-if="files.renderModel.source"
        :disabled="busy"
        @click="files.exportOriginal"
      >
        Original source
      </button>
    </div>
    <p v-if="files.copyStatus" role="status">
      {{ files.copyStatus }}
    </p></template
  >
  <template v-if="modal === 'analysis' && files.report"
    ><h2>Model analysis</h2>
    <div class="analysis-stats">
      <span>{{ files.report.elements }} elements</span
      ><span>{{ files.report.relationships }} relationships</span
      ><span>{{ files.report.views }} views</span>
    </div>
    <DependencyExplorer
      :root="files.analysisRoot"
      @saved="emit('explored', $event)"
    />
    <ModelingDiagnostics :locate="locate" />
    <template v-if="files.report.grouping?.effects.length">
      <h3>Grouping relationship implications</h3>
      <p>
        These are member-level implications of Grouping relationships, not
        additional saved relationships. Unsupported member combinations do not
        inherit the relationship.
      </p>
      <p
        v-for="(effect, i) in files.report.grouping.effects.slice(0, 100)"
        :key="i"
      >
        {{ label(store.model.elements.find((e) => e.id === effect.source)!) }}
        →
        {{ label(store.model.elements.find((e) => e.id === effect.target)!) }}:
        {{ effect.type }} —
        {{ effect.supported ? "supported" : "not applicable to this member" }}
      </p>
      <p
        v-if="
          files.report.grouping.effects.length > 100 ||
          files.report.grouping.truncated
        "
      >
        Showing the first 100 implications. Use the model data for the remaining
        members.
      </p>
    </template>
    <h3>Orphan elements ({{ files.report.orphans.length }})</h3>
    <p class="muted">Elements without model relationships.</p>
    <button
      v-for="id in files.report.orphans"
      :key="id"
      class="report-row"
      @click="locate(id)"
    >
      {{ label(store.model.elements.find((e) => e.id === id)!) }}
    </button></template
  >
</template>

<style scoped>
.export-preview {
  display: block;
  width: 100%;
  height: 220px;
  object-fit: contain;
  background: white;
  margin: 12px 0;
  border-radius: 6px;
  border: 1px solid var(--border);
}
</style>
