<script setup lang="ts">
import type { UnwrapRef } from "vue";
import { label, type Element } from "../../../packages/core/src/model.js";
import { download } from "./export";
import { useEditor } from "./store";
import type { useModelFiles } from "./use-model-files";
const store = useEditor();
defineProps<{
  modal: string;
  busy: boolean;
  files: UnwrapRef<ReturnType<typeof useModelFiles>>;
  selectedElement?: Element;
  locate: (id: string) => void;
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
      The imported model will become the active project. Your current project
      stays in local storage.
    </p>
    <button class="primary" @click="files.acceptImport">
      Open imported model
    </button></template
  >
  <template v-if="modal === 'export'"
    ><h2>Export model</h2>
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
        Download export</button
      ><button
        v-if="store.model.source"
        @click="
          download(
            store.model.source.xml,
            'application/xml',
            'original-source.' +
              (store.model.source.format === 'archi' ? 'archimate' : 'xml'),
          )
        "
      >
        Original source
      </button>
    </div></template
  >
  <template v-if="modal === 'analysis' && files.report"
    ><h2>Model analysis</h2>
    <div class="analysis-stats">
      <span>{{ files.report.elements }} elements</span
      ><span>{{ files.report.relationships }} relationships</span
      ><span>{{ files.report.views }} views</span>
    </div>
    <h3>Validation</h3>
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
    <p v-if="!files.report.diagnostics.length">
      No reference, relationship-type or junction errors found.
    </p>
    <button
      v-for="d in files.report.diagnostics"
      :key="d.code + d.objectId"
      class="report-row"
      @click="locate(d.objectId)"
    >
      {{ d.severity }}: {{ d.message }}
    </button>
    <h3>Orphan elements ({{ files.report.orphans.length }})</h3>
    <p class="muted">Elements without model relationships.</p>
    <button
      v-for="id in files.report.orphans"
      :key="id"
      class="report-row"
      @click="locate(id)"
    >
      {{
        label(store.model.elements.find((e) => e.id === id)!)
      }}</button><template v-if="selectedElement"
      ><h3>Dependencies of {{ label(selectedElement) }}</h3>
      <div class="inline-actions">
        <button @click="files.analysis(selectedElement.id, 'outgoing')">
          Outgoing</button
        ><button @click="files.analysis(selectedElement.id, 'incoming')">
          Incoming
        </button>
      </div>
      <p>{{ files.report.traversalLabel }}</p>
      <button
        v-for="id in files.report.reachable"
        :key="id"
        class="report-row"
        @click="locate(id)"
      >
        {{
          label(
            store.model.elements.find((e) => e.id === id) ?? {
              labels: { en: id },
            },
          )
        }}
      </button>
      <p v-if="!files.report.reachable.length">
        No reachable elements in this direction.
      </p></template
    ></template
  >
</template>
