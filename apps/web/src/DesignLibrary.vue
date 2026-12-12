<script setup lang="ts">
import { computed, ref, type UnwrapRef } from "vue";
import { applyCommands } from "../../../packages/core/src/commands";
import {
  Pencil,
  Cloud,
  CloudUpload,
  Download,
  Plus,
  Search,
  Upload,
  Trash2,
  Copy,
  Monitor,
  LayoutGrid,
  List,
} from "lucide-vue-next";
import { uid, type Model } from "../../../packages/core/src/model";
import type { ProjectSnapshot } from "../../../packages/core/src/project";
import { plain, useEditor } from "./store";
import type { useWorkspace } from "./use-workspace";
import DesignPreview from "./DesignPreview.vue";
const props = defineProps<{
  workspace: UnwrapRef<ReturnType<typeof useWorkspace>>;
  safely: (action: () => unknown) => Promise<void>;
}>();
const emit = defineEmits<{ import: []; export: [model: Model] }>();
const modal = defineModel<string>("modal", { required: true });
const store = useEditor();
const query = ref(""),
  sort = ref("recent"),
  list = ref(false),
  busy = ref(false),
  deleting = ref("");
const renaming = ref(""),
  nameDraft = ref("");
const filtered = computed(() => {
  const match = query.value.trim().toLowerCase();
  const found = props.workspace.projects.filter((p) =>
    p.name.toLowerCase().includes(match),
  );
  return sort.value === "name"
    ? found.sort((a, b) => a.name.localeCompare(b.name))
    : found;
});
const date = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
});
async function run(action: () => unknown) {
  if (busy.value) return;
  busy.value = true;
  try {
    await props.safely(action);
  } finally {
    busy.value = false;
  }
}
async function projectModel(id: string) {
  if (id === store.cloud?.id) return store.model;
  return (await store.api<ProjectSnapshot>("/api/projects/" + id)).model;
}
async function duplicate(id: string) {
  const model = await projectModel(id);
  await store.startProject({
    ...plain(model),
    id: uid(),
    name: ("Copy of " + model.name).slice(0, 1000),
  });
  modal.value = "";
}
async function rename(project: (typeof filtered.value)[number]) {
  const name = nameDraft.value.trim();
  if (!name) return;
  const command = { type: "renameModel", name } as const;
  if (store.cloud?.id === project.id) {
    await store.apply([command]);
    await store.beforeSwitch();
  } else {
    const model = applyCommands(await projectModel(project.id), [command]);
    await store.api("/api/projects/" + project.id, {
      method: "PUT",
      body: JSON.stringify({ model, expectedRevision: project.revision }),
    });
  }
  renaming.value = "";
  await props.workspace.cloudDialog();
}
async function remove(project: (typeof filtered.value)[number]) {
  await store.api("/api/projects/" + project.id, {
    method: "DELETE",
    body: JSON.stringify({ expectedRevision: project.revision }),
  });
  if (store.cloud?.id === project.id) await store.disconnectCloud();
  deleting.value = "";
  await props.workspace.cloudDialog();
}
async function upload() {
  await store.saveCloud();
  if (store.cloud) modal.value = "";
}
</script>
<template>
  <div class="library" :aria-busy="busy">
    <div class="heading">
      <h2>My designs</h2>
      <div class="actions">
        <button :disabled="busy" @click="$emit('import')">
          <Upload :size="16" />Import
        </button>
        <button class="primary" :disabled="busy" @click="modal = 'new'">
          <Plus :size="18" />New design
        </button>
      </div>
    </div>
    <div class="current">
      <button class="resume" @click="modal = ''">
        <DesignPreview />
        <span class="description"
          ><span
            ><component :is="store.cloud ? Cloud : Monitor" :size="15" />
            {{
              store.cloud
                ? "Cloud revision " + store.cloud.revision
                : "On this device"
            }}
            · In editor</span
          >
          <strong>{{ store.model.name }}</strong>
          <span
            >{{ store.model.views.length }}
            {{ store.model.views.length === 1 ? "view" : "views" }} ·
            {{ store.model.elements.length }} elements</span
          ></span
        >
      </button>
      <div class="actions">
        <button @click="$emit('export', store.model)">
          <Download :size="16" />Export
        </button>
        <button v-if="!store.cloud" :disabled="busy" @click="run(upload)">
          <CloudUpload :size="17" />Save to cloud
        </button>
        <button
          v-else
          :disabled="busy"
          @click="
            run(async () => {
              await store.beforeSwitch();
              store.replace({ ...plain(store.model), id: uid() });
              modal = '';
            })
          "
        >
          Keep a local copy
        </button>
      </div>
    </div>
    <div v-if="workspace.projects.length" class="tools">
      <h3>
        Cloud projects <span>{{ workspace.projects.length }}</span>
      </h3>
      <label
        ><Search :size="16" /><input
          v-model="query"
          type="search"
          aria-label="Search designs"
          placeholder="Search designs"
      /></label>
      <select v-model="sort" aria-label="Sort designs">
        <option value="recent">Last modified</option>
        <option value="name">Name A–Z</option>
      </select>
      <div class="switch">
        <button
          aria-label="Grid view"
          :aria-pressed="!list"
          @click="list = false"
        >
          <LayoutGrid :size="17" /></button
        ><button
          aria-label="List view"
          :aria-pressed="list"
          @click="list = true"
        >
          <List :size="18" />
        </button>
      </div>
    </div>
    <div v-if="workspace.loadingCloud" class="empty" role="status">
      Loading projects…
    </div>
    <div v-else-if="!filtered.length && !store.error" class="empty">
      <template v-if="query"
        >No matching designs.
        <button @click="query = ''">Clear search</button></template
      >
      <template v-else
        ><Cloud :size="34" /><strong>No cloud designs yet</strong>New designs
        and imports save automatically to your account.<button
          @click="modal = 'examples'"
        >
          Browse examples
        </button></template
      >
    </div>
    <div class="designs" :class="{ list }">
      <article v-for="p in filtered" :key="p.id + '-' + p.revision">
        <button
          class="open"
          :disabled="busy"
          :aria-label="p.name + ' Revision ' + p.revision"
          @click="
            p.id === store.cloud?.id
              ? (modal = '')
              : run(() => workspace.openCloud(p.id))
          "
        >
          <DesignPreview :id="p.id === store.cloud?.id ? undefined : p.id" />
          <span class="description"
            ><strong>{{ p.name }}</strong
            ><span
              >Revision {{ p.revision }}
              {{ p.updated ? " · " + date.format(p.updated) : "" }}</span
            ></span
          >
        </button>
        <form
          v-if="renaming === p.id"
          class="confirm"
          @submit.prevent="run(() => rename(p))"
        >
          <label
            >Design name<input v-model="nameDraft" required maxlength="1000"
          /></label>
          <div class="actions">
            <button type="button" @click="renaming = ''">Cancel</button
            ><button class="primary" :disabled="busy || !nameDraft.trim()">
              Save name
            </button>
          </div>
        </form>
        <div v-else-if="deleting === p.id" class="confirm">
          <strong>Delete {{ p.name }} from the cloud?</strong> Assistants will
          lose access. Local copies stay on this device.
          <div class="actions">
            <button @click="deleting = ''">Cancel</button
            ><button
              class="danger"
              :disabled="busy"
              @click="run(() => remove(p))"
            >
              Delete cloud project
            </button>
          </div>
        </div>
        <div v-else class="actions">
          <button
            class="quiet"
            :disabled="busy"
            @click="run(async () => $emit('export', await projectModel(p.id)))"
          >
            <Download :size="15" />Export
          </button>
          <button
            class="quiet"
            :disabled="busy"
            @click="run(() => duplicate(p.id))"
          >
            <Copy :size="15" />Duplicate
          </button>
          <button
            class="quiet"
            :aria-label="'Rename ' + p.name"
            title="Rename"
            :disabled="busy"
            @click="
              renaming = p.id;
              nameDraft = p.name;
              deleting = '';
            "
          >
            <Pencil :size="15" />
          </button>
          <button
            title="Delete"
            class="quiet danger"
            :aria-label="'Delete ' + p.name"
            :disabled="busy"
            @click="
              deleting = p.id;
              renaming = '';
            "
          >
            <Trash2 :size="16" />
          </button>
        </div>
      </article>
    </div>
  </div>
</template>
<style scoped>
.heading,
.actions,
.tools,
.current,
.resume,
.switch,
.description span {
  display: flex;
  align-items: center;
  gap: 10px;
}
.heading,
.current {
  justify-content: space-between;
}
.heading {
  margin: 12px 0 24px;
}
.library h2 {
  font-size: 30px;
  letter-spacing: -0.03em;
  padding: 0;
  margin: 0;
}
.current,
article,
.empty {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
}
.current {
  padding: 14px 20px 14px 14px;
  flex-wrap: wrap;
}
.resume,
.open {
  text-align: left;
  border: 0;
  padding: 0;
  justify-content: start;
  min-width: 0;
  gap: 18px;
}
.resume {
  flex: 1 1 300px;
}
.resume .preview,
.list .preview {
  width: 144px;
  height: 90px;
  flex-shrink: 0;
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 6px;
}
.description {
  display: grid;
  gap: 6px;
  min-width: 0;
  color: var(--muted);
  font-size: 13px;
  overflow-wrap: anywhere;
}
.description strong {
  color: var(--ink);
  font-size: 16px;
}
.resume strong {
  font-size: 19px;
}
.tools {
  margin: 36px 0 16px;
}
.tools h3 {
  margin: 0 auto 0 0;
  font-size: 18px;
}
.tools h3 span {
  color: var(--muted);
  font-weight: 400;
  margin-left: 4px;
}
.tools select {
  width: auto;
}
.tools label {
  position: relative;
  margin: 0;
}
.tools label svg {
  position: absolute;
  left: 10px;
  top: 10px;
  color: var(--muted);
}
.tools input {
  padding-left: 34px;
}
.switch {
  gap: 0;
}
.switch button {
  padding: 7px 10px;
  border-radius: 6px 0 0 6px;
}
.switch button + button {
  border-radius: 0 6px 6px 0;
  margin-left: -1px;
}
.switch button[aria-pressed="true"] {
  background: var(--active);
  color: var(--active-ink);
}
.designs {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(310px, 100%), 1fr));
  gap: 20px;
}
article {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-width: 0;
}
article:hover {
  border-color: var(--active-border);
}
.open {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  width: 100%;
  gap: 0;
  border-radius: 0;
  flex: 1;
}
.open .description {
  padding: 16px;
}
article .actions {
  padding: 6px 10px;
  gap: 2px;
  flex-wrap: wrap;
  border-top: 1px solid var(--border);
}
article button.quiet {
  font-size: 13px;
  padding: 6px 8px;
}
article .danger {
  margin-left: auto;
}
.confirm {
  padding: 12px;
  overflow-wrap: anywhere;
  line-height: 1.55;
}
.confirm .actions {
  margin-top: 8px;
  padding: 6px 0 0;
}
.list {
  grid-template-columns: 100%;
  gap: 8px;
}
.list article,
.list .open {
  flex-direction: row;
  align-items: center;
}
.list .open {
  padding: 8px;
}
.list .preview {
  height: 64px;
  width: 104px;
}
.list .actions {
  border: 0;
}
.empty {
  margin-top: 24px;
  display: grid;
  justify-items: center;
  gap: 12px;
  padding: 48px 20px;
  text-align: center;
  color: var(--muted);
  border-style: dashed;
}
.empty strong {
  color: var(--ink);
  font-size: 18px;
}
@media (max-width: 760px) {
  .heading,
  .tools {
    flex-wrap: wrap;
  }
  .heading {
    margin: 4px 0 16px;
  }
  .tools {
    margin: 22px 0 12px;
  }
  .tools h3 {
    font-size: 16px;
  }
  .library h2 {
    font-size: 25px;
  }
  .tools h3 {
    width: 100%;
  }
  .tools label {
    flex: 1 1 100%;
    min-width: 0;
  }
  .switch {
    margin-left: auto;
  }
  .current {
    padding: 12px;
  }
  .resume .preview {
    width: 88px;
    height: 76px;
  }
  .resume {
    gap: 10px;
  }
  .resume strong {
    font-size: 16px;
  }
  .actions {
    flex-wrap: wrap;
  }
  .list article {
    flex-direction: column;
  }
  .list .open .description {
    padding: 8px;
  }
  .list .actions {
    width: 100%;
  }
}
</style>
