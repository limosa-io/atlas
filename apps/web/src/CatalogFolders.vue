<script setup lang="ts">
import { computed, ref } from "vue";
import { useCatalog } from "./catalog-tools";
import { humanize, label, uid } from "../../../packages/core/src/model";
import { plain } from "./store";
const { store, data, update } = useCatalog();
const emit = defineEmits<{ open: [id: string] }>();
const current = ref(""),
  query = ref(""),
  title = ref(""),
  destination = ref(""),
  selection = ref<string[]>([]),
  showAll = ref(true),
  page = ref(0);
const folder = computed(() =>
  data.value.folders.find((f) => f.id === current.value),
);
function path(id: string) {
  const names: string[] = [];
  for (let i = 0; i < 101 && id; i++) {
    const f = data.value.folders.find((f) => f.id === id);
    if (!f) break;
    names.unshift(f.name);
    id = f.parent || "";
  }
  return names.join(" / ");
}
const tree = computed(() =>
  data.value.folders
    .map((f) => ({ ...f, path: path(f.id) }))
    .sort((a, b) => a.path.localeCompare(b.path)),
);
const items = computed(() => {
  const locations = new Map(
    data.value.folders.flatMap((f) => f.items.map((id) => [id, f.id] as const)),
  );
  return [
    ...store.model.views.map((v) => ({
      id: v.id,
      name: label(v),
      type: "View",
    })),
    ...[...store.model.elements, ...store.model.relationships].map((e) => ({
      id: e.id,
      name: label(e) || e.id,
      type: humanize(e.type),
    })),
  ]
    .map((x) => ({ ...x, folder: locations.get(x.id) || "" }))
    .filter(
      (x) =>
        (showAll.value || x.folder === current.value) &&
        [x.name, x.type]
          .join(" ")
          .toLowerCase()
          .includes(query.value.toLowerCase()),
    );
});
function choose(id: string, all = false) {
  current.value = id;
  showAll.value = all;
  selection.value = [];
  title.value = "";
  page.value = 0;
}
async function edit(action: string) {
  const folders = plain(data.value.folders),
    id = current.value;
  const f = folders.find((f) => f.id === id);
  if (action === "new") {
    const key = uid();
    folders.push({
      name: title.value.trim(),
      id: key,
      parent: id || undefined,
      items: [],
    });
    if (await update({ folders })) choose(key);
    return;
  }
  if (!f) return;
  if (action === "rename") f.name = title.value.trim();
  if (action === "move") f.parent = destination.value || undefined;
  if (action === "delete") {
    for (const child of folders)
      if (child.parent === id) child.parent = f.parent;
    folders.find((x) => x.id === f.parent)?.items.push(...f.items);
    folders.splice(folders.indexOf(f), 1);
  }
  if (await update({ folders }))
    choose(action === "delete" ? f.parent || "" : id);
}
async function move(to: string, ids = selection.value) {
  const picked = new Set(ids);
  const folders = data.value.folders.map((f) => ({
    ...f,
    items: [
      ...f.items.filter((id) => !picked.has(id)),
      ...(f.id === to ? ids : []),
    ],
  }));
  if (await update({ folders })) choose(to);
}
function drop(event: DragEvent, to: string) {
  const id = event.dataTransfer?.getData("application/x-atlas-record");
  if (id) void move(to, selection.value.includes(id) ? selection.value : [id]);
}
</script>
<template>
  <div class="bar">
    <input
      v-model="query"
      @input="page = 0"
      placeholder="Search in folder"
    /><input v-model="title" placeholder="Folder name" /><button
      :disabled="!title.trim()"
      @click="edit('new')"
    >
      New folder</button
    ><button v-if="folder" :disabled="!title.trim()" @click="edit('rename')">
      Rename
    </button>
    <select aria-label="Destination folder" v-model="destination">
      <option value="">Root</option>
      <option v-for="f in tree" :value="f.id">{{ f.path }}</option>
    </select>
    <button v-if="folder" @click="edit('move')">Move folder</button
    ><button
      v-if="folder"
      @click="edit('delete')"
      title="Move contents to parent"
    >
      Dissolve folder</button
    ><button :disabled="!selection.length" @click="move(destination)">
      Move selected ({{ selection.length }})
    </button>
  </div>
  <div class="folder-layout">
    <div class="folder-tree">
      <button :class="{ active: showAll }" @click="choose('', true)">
        Entire model</button
      ><button
        :class="{ active: !showAll && !current }"
        @click="choose('')"
        @dragover.prevent
        @drop.prevent="drop($event, '')"
      >
        Root
      </button>
      <button
        v-for="f in tree"
        :class="{ active: current === f.id }"
        :key="f.id"
        @click="choose(f.id)"
        @dragover.prevent
        @drop.prevent="drop($event, f.id)"
      >
        {{ f.path }} ({{ f.items.length }})
      </button>
    </div>
    <div class="grid-scroll">
      <table>
        <tbody>
          <tr
            v-for="x in items.slice(page * 100, page * 100 + 100)"
            :key="x.id"
            draggable="true"
            @dragstart="
              $event.dataTransfer?.setData('application/x-atlas-record', x.id)
            "
          >
            <td>
              <input
                type="checkbox"
                v-model="selection"
                :value="x.id"
                :aria-label="'Select ' + x.name"
              />
            </td>
            <td>
              <button v-if="x.type === 'View'" @click="emit('open', x.id)">
                {{ x.name }}</button
              ><span v-else>{{ x.name }}</span>
            </td>
            <td>{{ x.type }}</td>
            <td>{{ path(x.folder) || "Root" }}</td>
          </tr>
        </tbody>
      </table>
      <div class="bar">
        {{ items.length }} records<button :disabled="!page" @click="page--">
          Previous</button
        ><button :disabled="items.length <= (page + 1) * 100" @click="page++">
          Next
        </button>
      </div>
    </div>
  </div>
</template>
