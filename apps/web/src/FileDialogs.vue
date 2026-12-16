<script setup lang="ts">
import type { UnwrapRef } from "vue";
import NativeSelection from "./NativeSelection.vue";
import MigrationReview from "./MigrationReview.vue";
import NativeExport from "./NativeExport.vue";
import { ref } from "vue";
const search = ref(""),
  diagramSearch = ref("");
import NativeDiagram from "./NativeDiagram.vue";
import ReferenceDialog from "./ReferenceDialog.vue";
import { download } from "./local-files";
import DependencyExplorer from "./DependencyExplorer.vue";
import ModelingDiagnostics from "./ModelingDiagnostics.vue";
import {
  label,
  layers,
  usesProjectArchive,
  humanize,
  relationshipTypes,
  type Element,
} from "../../../packages/core/src/model.js";
import { useEditor } from "./store";
import type { useModelFiles } from "./use-model-files";
const formatNames = {
  uml: "UML XMI",
  visio: "Visio",
  catalog: "Catalog",
  leanix: "SAP LeanIX",
  sparx: "Sparx Enterprise Architect XML",
  qea: "Sparx Enterprise Architect SQLite",
  bluedolphin: "BlueDolphin",
  bizzdesign: "Bizzdesign",
  archi: "Archi",
  exchange: "ArchiMate Exchange",
  json: "Editor JSON",
  migration: "Atlas migration ZIP",
};
const elementTypes = Object.values(layers).flat().sort();
const store = useEditor();
const emit = defineEmits<{
  nativeSaved: [library: boolean];
  explored: [id: string];
}>();
defineProps<{
  modal: string;
  busy: boolean;
  files: UnwrapRef<ReturnType<typeof useModelFiles>>;
  selectedElement?: Element;
  locate: (id: string, viewId?: string) => void;
}>();
</script>
<template>
  <ReferenceDialog
    v-if="modal === 'references'"
    :pending="files.pending"
    @attached="files.pending = undefined"
    @edit="files.editProcess"
    @locate="
      (id, viewId) => {
        store.openBpmn();
        locate(id, viewId);
      }
    "
  />
  <template v-if="modal === 'mapping' && files.mapping">
    <h2>Map LeanIX fact sheets</h2>
    <p>
      {{ files.mapping.rows }} rows found. Check the suggested types.
      <span v-if="'BusinessContext' in files.mapping.mapping.elements"
        >Only map a business context to a process if it describes one.</span
      >
    </p>
    <div class="import-mapping">
      <label v-for="(_, key) in files.mapping.mapping.elements" :key="key"
        >{{ key }}
        <select v-model="files.mapping.mapping.elements[key]">
          <option value="">Skip type</option>
          <option v-for="t in elementTypes" :key="t" :value="t">
            {{ humanize(t) }}
          </option>
        </select>
      </label>
      <label v-for="(_, key) in files.mapping.mapping.relationships" :key="key"
        >{{ key }}
        <select v-model="files.mapping.mapping.relationships[key]">
          <option value="">Skip relationship</option>
          <option v-for="t in relationshipTypes" :key="t">{{ t }}</option>
        </select>
      </label>
    </div>
    <p v-if="Object.keys(files.mapping.mapping.relationships).length">
      Links run from the row’s fact sheet to the target in each relationship
      column. Atlas creates missing targets from IDs or names.
    </p>
    <label class="check-label"
      ><input
        type="checkbox"
        v-model="files.mapping.mapping.overview"
      />Generate an overview diagram</label
    >
    <label class="check-label"
      ><input type="checkbox" v-model="files.mapping.mapping.reviewed" />I
      reviewed the types and relationships</label
    >
    <button
      class="primary"
      :disabled="busy || !files.mapping.mapping.reviewed"
      @click="files.previewImport"
    >
      Preview import
    </button>
  </template>
  <template v-if="modal === 'native' && files.inventory">
    <h2>{{ files.inventory.package.name || "Bizzdesign package" }}</h2>
    <p>
      Read-only inspection · {{ files.inventory.models.length }}
      {{ files.inventory.models.length === 1 ? "model" : "models" }} ·
      {{ files.inventory.diagrams.length }}
      {{
        files.inventory.diagrams.length === 1
          ? "diagram record"
          : "diagram records"
      }}
      · {{ files.inventory.resources }} resources
    </p>
    <p v-if="files.inventory.unsupported.length">
      Custom model types include
      {{ files.inventory.unsupported.join(", ") }}. Visible objects can be
      imported as generic diagrams. Native write-back preserves the original
      custom model.
    </p>
    <p>
      Embedded metamodels: {{ files.inventory.metamodels.join(", ") || "None" }}
    </p>
    <details>
      <summary>Models and source IDs</summary>
      <ul>
        <li v-for="m in files.inventory.models" :key="m.id">
          {{ m.name || m.type }} · {{ m.type }} · {{ m.id }}
        </li>
      </ul>
    </details>
    <template v-if="files.choices.length">
      <label
        >Primary model<select v-model="files.modelId">
          <option v-for="m in files.choices" :key="m.id" :value="m.id">
            {{ m.name || m.type }} · {{ m.notation }} · {{ m.id }}
          </option>
        </select></label
      >
      <details v-if="files.choices.length > 1">
        <summary>
          Include additional models · {{ files.additionalModels.length }}
        </summary>
        <input
          aria-label="Search models"
          type="search"
          v-model="search"
          placeholder="Find model or notation"
        />
        <div style="max-height: 180px; overflow: auto">
          <label
            class="check-label"
            v-for="m in files.choices.filter(
              (m) =>
                m.id !== files.modelId &&
                [m.name, m.notation, m.id]
                  .join(' ')
                  .toLowerCase()
                  .includes(search.toLowerCase()),
            )"
            :key="m.id"
            ><input
              type="checkbox"
              v-model="files.additionalModels"
              :value="m.id"
            />{{ m.name || m.id }} · {{ m.notation }}</label
          >
        </div>
      </details>
      <details>
        <summary>Companion files · {{ files.companions.length }}</summary>
        <label
          >Attach documents<input
            type="file"
            multiple
            @change="
              files.companions = Array.from(
                ($event.target as HTMLInputElement).files ?? [],
              )
            "
        /></label>
        <label
          >Attach a folder<input
            type="file"
            multiple
            webkitdirectory
            @change="
              files.companions = Array.from(
                ($event.target as HTMLInputElement).files ?? [],
              )
            "
        /></label>
      </details>
      <NativeSelection
        :inventory="files.inventory"
        :model-ids="[files.modelId, ...files.additionalModels]"
        v-model:mappings="files.typeMappings"
        v-model:diagrams="files.diagramIds"
      />
      <details>
        <summary>
          Choose diagrams · {{ files.diagramIds.length || "All" }}
        </summary>
        <label
          >Search diagrams<input type="search" v-model="diagramSearch"
        /></label>
        <p>
          Leave all unchecked to import every diagram. Atlas includes linked
          diagrams from the chosen models, along with their full inventories of
          objects and relationships.
        </p>
        <div style="max-height: 180px; overflow: auto">
          <label
            class="check-label"
            v-for="d in files.inventory.diagrams.filter(
              (d) =>
                (d.modelId === files.modelId ||
                  files.additionalModels.includes(d.modelId ?? '')) &&
                (d.name || d.id)
                  .toLowerCase()
                  .includes(diagramSearch.toLowerCase()),
            )"
            :key="d.id"
            ><input
              type="checkbox"
              v-model="files.diagramIds"
              :value="d.id"
            />{{ d.name || d.id }}</label
          >
        </div>
      </details>
      <button class="primary" :disabled="busy" @click="files.previewImport">
        Preview editable import
      </button>
    </template>
    <NativeDiagram
      v-if="files.inventory.diagrams.length"
      :inventory="files.inventory"
    />
    <p>
      This local preview reconstructs recognized shapes and lines. The inventory
      includes source IDs, names and geometry. Keep the original file for
      recovery. Your project stays unchanged.
    </p>
    <p>
      For unsupported models, export the model from Enterprise Studio as
      ArchiMate Model Exchange XML with views. Export other diagrams separately
      as BPMN, SVG or PNG.
    </p>
    <button
      class="primary"
      @click="
        download(
          JSON.stringify(files.inventory),
          'application/json',
          'bizzdesign-inventory.json',
        )
      "
    >
      Download partial inventory
    </button>
  </template>
  <template v-if="modal === 'import' && files.imported"
    ><h2>Import {{ files.imported.model.name }}</h2>
    <p>
      {{ files.imported.summary.elements }}
      {{ files.imported.summary.elements === 1 ? "element" : "elements" }} ·
      {{ files.imported.summary.relationships }}
      {{
        files.imported.summary.relationships === 1
          ? "relationship"
          : "relationships"
      }}
      · {{ files.imported.summary.views }}
      {{ files.imported.summary.views === 1 ? "view" : "views" }}
    </p>
    <MigrationReview
      v-if="files.imported.model.migrationReport"
      :inventory="files.inventory"
      :model="files.imported.model"
      v-model="files.improvements"
      :cloud="!!store.session.email"
    />
    <details>
      <summary>
        {{ formatNames[files.imported.format ?? "json"] }}
        · Review views and references ({{
          files.imported.model.references?.length ?? 0
        }}
        attached)
      </summary>
      <ul>
        <li v-for="v in files.imported.model.views" :key="v.id">
          {{ label(v) }} · {{ v.nodes.length }} nodes
        </li>
        <li v-for="r in files.imported.model.references" :key="r.id">
          {{ r.name }} · {{ r.format.toUpperCase() }}
        </li>
      </ul>
    </details>
    <details v-if="files.imported.summary.elements">
      <summary>Review elements and relationships</summary>
      <ul>
        <li
          v-for="e in files.imported.model.elements.slice(0, 100)"
          :key="e.id"
        >
          {{ label(e) }} · {{ humanize(e.type) }} · {{ e.id }}
        </li>
        <li
          v-for="r in files.imported.model.relationships.slice(0, 100)"
          :key="r.id"
        >
          {{ r.source }} → {{ r.target }} · {{ r.type }}
        </li>
      </ul>
      <p
        v-if="
          files.imported.summary.elements > 100 ||
          files.imported.summary.relationships > 100
        "
      >
        Showing the first 100 of each.
      </p>
    </details>
    <details v-if="files.imported.connectors?.length">
      <summary>
        Review Sparx connectors ({{ files.imported.connectors.length }})
      </summary>
      <p>
        Choose the direction and meaning of each link. Unmapped links remain
        visual where possible.
      </p>
      <div class="connector-list" @change="files.connectorsDirty = true">
        <div v-for="c in files.imported.connectors" :key="c.id">
          <strong
            >{{ c.reversed ? c.targetName : c.sourceName }} →
            {{ c.reversed ? c.sourceName : c.targetName }}</strong
          >
          <small>{{ c.native }} · {{ c.direction }} {{ c.name }}</small>
          <label
            ><input
              type="checkbox"
              v-model="c.reversed"
              @change="c.type = ''"
            />Reverse</label
          >
          <select aria-label="Connector type" v-model="c.type">
            <option value="">Keep visual</option>
            <option v-for="t in c.reversed ? c.reverse : c.forward" :key="t">
              {{ t }}
            </option>
          </select>
        </div>
      </div>
    </details>
    <button
      v-if="files.connectorsDirty"
      :disabled="busy"
      @click="files.previewImport"
    >
      Validate mappings
    </button>
    <ul class="import-issues">
      <li v-for="(issue, i) in files.imported.issues" :key="i">{{ issue }}</li>
    </ul>
    <p>
      {{
        store.session.email
          ? "This import creates a new cloud project."
          : "The imported model will become the active project."
      }}
      Your current project stays in local storage.
    </p>
    <p
      v-if="
        store.session.email &&
        (files.imported.model.source?.archive ||
          files.imported.model.source?.xml)
      "
    >
      The whole original file will be saved with this cloud project, including
      any content you skipped.
    </p>
    <button v-if="files.mapping" :disabled="busy" @click="files.reviseMapping">
      Change mappings
    </button>
    <button
      class="primary"
      :disabled="busy || files.connectorsDirty"
      @click="files.acceptImport"
    >
      Open imported model
    </button></template
  >
  <template v-if="modal === 'export'"
    ><h2>
      {{
        files.exportFormat === "pptx"
          ? "Export PowerPoint slide"
          : "Export model"
      }}
    </h2>
    <template v-if="files.libraryModel"
      ><strong>{{ files.libraryModel.name }}</strong>
      <img
        v-if="!['bpmn', 'pptx'].includes(files.exportFormat)"
        class="export-preview"
        alt="Design preview"
        :src="files.preview"
      />
    </template>
    <label
      v-if="
        files.exportFormat !== 'bpmn' &&
        (files.libraryModel ||
          (!files.activeProcess &&
            (['svg', 'png', 'pdf', 'pptx'].includes(files.exportFormat) ||
              (files.exportSelected &&
                ['exchange', 'archi'].includes(files.exportFormat)))))
      "
      >{{
        files.renderModel.views.some((v) => v.notation)
          ? "Diagram"
          : "ArchiMate view"
      }}<select v-model="files.viewIndex">
        <option
          v-for="(view, i) in files.renderModel.views"
          :key="view.id"
          :value="i"
        >
          {{ label(view) }}
        </option>
      </select></label
    >
    <label
      >File format<select v-model="files.exportFormat">
        <option v-for="option in files.exportOptions" :key="option.id" :value="option.id">
          {{ option.label }}
        </option>
      </select></label
    >
    <NativeExport
      v-if="files.exportFormat === 'native'"
      :model="files.renderModel"
      @saved="
        files.libraryModel
          ? emit('nativeSaved', true)
          : emit('nativeSaved', false)
      "
    />
    <p
      v-if="
        usesProjectArchive(files.renderModel) &&
        ['exchange', 'archi', 'zip'].includes(files.exportFormat)
      "
    >
      Only ArchiMate content will be included. Choose an Atlas migration ZIP to
      keep all notations.
    </p>
    <p
      v-if="
        files.renderModel.source?.localKey &&
        ['json', 'migration'].includes(files.exportFormat)
      "
    >
      The original native package stays on this device. Download it separately
      to keep a complete backup.
    </p>
    <p v-if="files.exportFormat === 'uml'">
      Experimental UML XMI includes recognized UML concepts and diagram
      geometry. Edited exports may omit unsupported behavior, profiles and
      extensions. Keep Editor JSON for full fidelity.
    </p>
    <label v-if="files.exportFormat === 'dmn'"
      >Decision document<select v-model="files.decisionId">
        <option v-for="r in files.decisions" :key="r.id" :value="r.id">
          {{ r.name }}
        </option>
      </select></label
    >
    <template v-if="files.exportFormat === 'pptx'">
      <div class="slide-controls">
        <label
          >Slide title
          <input
            v-model="files.slideTitle"
            maxlength="100"
            placeholder="No title"
          />
        </label>
        <label
          >Slide theme
          <select v-model="files.slideTheme">
            <option value="standard">Standard</option>
            <option value="presentation">Presentation</option>
          </select>
        </label>
      </div>
      <img
        class="slide-preview"
        alt="PowerPoint slide preview"
        :src="files.slidePreview"
      />
      <p class="muted">
        {{
          files.slideTitle.trim()
            ? "Editable title and one high-resolution picture."
            : "One high-resolution picture."
        }}
        Your view stays unchanged.
      </p>
    </template>
    <label v-if="files.exportFormat === 'bpmn'"
      >BPMN document
      <select v-model="files.processId">
        <option v-for="r in files.processes" :key="r.id" :value="r.id">
          {{ r.name }}
        </option>
      </select>
    </label>
    <p
      v-if="
        (files.renderModel.references?.length ||
          files.renderModel.migrationReport?.length) &&
        ['archi', 'exchange', 'zip'].includes(files.exportFormat)
      "
    >
      This export omits reference documents, including BPMN processes, their
      links and the migration report. Choose Editor JSON or an Atlas migration ZIP
      to keep them.
    </p>
    <label
      v-if="
        (!store.bpmn || files.libraryModel) &&
        ['exchange', 'archi'].includes(files.exportFormat)
      "
      class="check-label"
      ><input type="checkbox" v-model="files.exportSelected" />Only this view
      and its referenced content</label
    ><template
      v-if="files.requiresExportAck"
      ><h3>Compatibility report</h3>
      <ul v-if="files.exportIssues.length">
        <li v-for="(issue,i) in files.exportIssues.slice(0,8)" :key="i">{{issue.objectId}} {{issue.message}}</li>
        <li v-if="files.exportIssues.length>8">{{files.exportIssues.length-8}} more affected objects</li>
      </ul>
      <p v-else>
        XML rebuilds supported content. Field definitions, saved filters,
        template settings, detail links, images, diagram themes, presentation
        rules, locks, collapsed state, unsupported extensions and some style
        details may be omitted. Use Editor JSON to retain all editor data.
      </p>
      <label class="check-label"
        ><input type="checkbox" v-model="files.ack" />I understand that this
        export may omit information.</label
      ></template
    >
    <p v-if="files.exportFormat === 'bpmn'">
      Includes all diagrams in this BPMN document. Use Editor JSON to keep
      ArchiMate links and the original source.
    </p>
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
        :disabled="busy || (files.requiresExportAck && !files.ack)"
        v-if="files.exportFormat !== 'native'"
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
        v-if="
          files.renderModel.source?.xml ||
          files.renderModel.source?.archive ||
          files.renderModel.source?.localKey
        "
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
    <details v-if="files.report.documentDependencies.length">
      <summary>
        Linked processes, decisions and documents ({{
          files.report.documentDependencies.length
        }})
      </summary>
      <section v-for="doc in files.report.documentDependencies" :key="doc.id">
        <h3>{{ doc.name }} · {{ doc.format.toUpperCase() }}</h3>
        <p>
          {{ doc.elements.length }} linked elements ·
          {{ doc.views.length }} linked views
        </p>
        <button
          v-if="['bpmn', 'dmn'].includes(doc.format)"
          @click="files.editProcess(doc.id, '')"
        >
          Open {{ doc.name }}
        </button>
        <div v-for="link in doc.decisions" :key="link.task">
          <button @click="files.editProcess(doc.id, 'task:' + link.task)">
            Task {{ link.task }}
          </button>
          →
          <button @click="files.editProcess(link.document, link.decision)">
            {{ link.name }} · {{ link.decision }}
          </button>
        </div>
      </section>
    </details>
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
.slide-controls {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(142px, 32%);
  gap: 12px;
}
.slide-controls label {
  margin: 0;
  min-width: 0;
}
@media (max-width: 510px) {
  .slide-controls {
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
  }
  .slide-controls label:last-child {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
  .slide-controls select {
    width: auto;
  }
}
.slide-preview {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 9;
  margin-top: 16px;
  border: 1px solid var(--border);
  background: white;
}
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

<style scoped>
.connector-list {
  max-height: 38vh;
  overflow: auto;
}
.connector-list > div {
  border-bottom: 1px solid var(--border);
  padding: 10px 0;
}
.connector-list small {
  display: block;
  margin: 4px 0;
}
.connector-list label {
  display: inline-flex;
  margin-right: 12px;
}
.import-issues {
  max-height: 30vh;
  overflow: auto;
  overflow-wrap: anywhere;
}
.import-mapping label {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: center;
  gap: 12px;
  overflow-wrap: anywhere;
  margin: 10px 0;
}
.import-mapping select {
  min-width: 0;
  width: 100%;
}
.check-label {
  margin-block: 12px;
}
@media (max-width: 540px) {
  .import-mapping label {
    grid-template-columns: 1fr;
    gap: 4px;
  }
}
details li {
  overflow-wrap: anywhere;
}
</style>
