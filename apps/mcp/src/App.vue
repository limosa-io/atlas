<script setup lang="ts">
import AtlasBrand from "../../../packages/brand/AtlasBrand.vue";
import {
  ListChecks,
  ArrowRightLeft,
  Maximize,
  Minimize,
  Minus,
  Plus,
  Scan,
  RefreshCw,
  Pencil,
  List,
  X,
} from "lucide-vue-next";
import { App, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";
import { VueFlow, type NodeDragEvent, type VueFlowStore } from "@vue-flow/core";
import { computed, shallowRef, onMounted, onUnmounted, ref, watch } from "vue";
import {
  applyCommands,
  type Command,
} from "../../../packages/core/src/commands.js";
import {
  label,
  uid,
  layers,
  modelSchema,
  type Model,
} from "../../../packages/core/src/model.js";
import {
  moveSelection,
  selectionFor,
  nextOccurrencePosition,
} from "../../../packages/core/src/editor.js";
import { growForText } from "../../../packages/core/src/text-sizing.js";
import { permittedRelationships } from "../../../packages/core/src/relationships.js";
import ArchiEdge from "../../../packages/diagram/src/ArchiEdge.vue";
import ArchiNode from "../../../packages/diagram/src/ArchiNode.vue";
import ConnectionAnchor from "../../../packages/diagram/src/ConnectionAnchor.vue";
import { projectDiagram } from "../../../packages/diagram/src/projection.js";
const host = new App(
  { name: "Limosa Atlas", version: "0.2.0" },
  { availableDisplayModes: ["inline", "fullscreen"] },
);
const flow = shallowRef<VueFlowStore>();
const editing = ref(false),
  browsing = ref(false),
  query = ref("");
const mode = ref<"project" | "diagram" | "preview">("project");
const fullscreen = ref(false),
  canExpand = ref(false);
function syncHost() {
  const ctx = host.getHostContext();
  if (!ctx) return;
  document.documentElement.dataset.theme = ctx.theme;
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  fullscreen.value = ctx.displayMode === "fullscreen";
  canExpand.value = !!ctx.availableDisplayModes?.includes(
    fullscreen.value ? "inline" : "fullscreen",
  );
  const bounds = ctx.containerDimensions;
  const height =
    bounds && ("height" in bounds ? bounds.height : bounds.maxHeight);
  document.documentElement.style.setProperty(
    "--host-height",
    height ? height + "px" : "none",
  );
}
async function toggleDisplay() {
  try {
    const { mode } = await host.requestDisplayMode({
      mode: fullscreen.value ? "inline" : "fullscreen",
    });
    fullscreen.value = mode === "fullscreen";
  } catch {
    error.value = "The host could not change the display mode.";
  }
}
const model = shallowRef<Model>(),
  project = ref(""),
  revision = ref(0),
  viewId = ref(""),
  selection = ref<string[]>([]),
  multiple = ref(false),
  snapshotEditable = ref(false),
  existing = ref(""),
  error = ref(""),
  status = ref("Connecting to host…"),
  busy = ref(false),
  canWrite = ref(false),
  connected = ref(false),
  needsRefresh = ref(false),
  conceptType = ref("ApplicationComponent"),
  conceptName = ref(""),
  targetNode = ref(""),
  relationshipType = ref("");
const editable = computed(
  () =>
    editing.value &&
    connected.value &&
    canWrite.value &&
    !busy.value &&
    !needsRefresh.value,
);
let alive = true;
let epoch = 0;
const view = computed(
  () =>
    model.value?.views.find((v) => v.id === viewId.value) ??
    model.value?.views[0],
);
const projection = computed(() =>
  model.value && view.value
    ? projectDiagram(model.value, view.value)
    : undefined,
);
const visibleIds = computed(
  () =>
    new Set([
      ...(projection.value?.nodes.map((n) => n.id) ?? []),
      ...(projection.value?.edges.map((e) => e.id) ?? []),
    ]),
);
const selected = computed(() =>
  selection.value.length === 1 ? selection.value[0] : "",
);
const selectedIds = computed(() => new Set(selection.value));
const selectedNodes = computed(() =>
  selection.value.flatMap((id) => projection.value?.occurrences.get(id) ?? []),
);
const pair = computed(
  () =>
    selection.value.length === 2 &&
    selectedNodes.value.length === 2 &&
    selectedNodes.value.every((n) => n.elementId),
);
const sourceNode = computed(() =>
  pair.value || selected.value ? selectedNodes.value[0] : undefined,
);
const element = computed(() =>
  projection.value?.elements.get(sourceNode.value?.elementId ?? ""),
);
const destination = computed(() =>
  pair.value
    ? selectedNodes.value[1]
    : projection.value?.occurrences.get(targetNode.value),
);
const relationshipOptions = computed(() => {
  const target = destination.value?.elementId;
  return model.value && element.value && target
    ? permittedRelationships(model.value, element.value.id, target)
    : [];
});
watch(relationshipOptions, (options) => {
  if (!options.includes(relationshipType.value))
    relationshipType.value = options[0] ?? "";
});
const connection = computed(() =>
  view.value?.connections.find((c) => c.id === selected.value),
);
const relationship = computed(() =>
  model.value?.relationships.find(
    (r) => r.id === connection.value?.relationshipId,
  ),
);
const subject = computed(() => element.value ?? relationship.value);
const names = computed(
  () => new Map(model.value?.elements.map((e) => [e.id, label(e)])),
);
function endpoint(id: string) {
  return names.value.get(id) || id;
}
const showRelationships = ref(false);
const items = computed(() => {
  const rows = showRelationships.value
    ? edges.value.flatMap((edge) => {
        const r = projection.value?.relationships.get(
          edge.data.relationshipId ?? "",
        );
        return r
          ? [
              {
                id: edge.id,
                title: endpoint(r.source) + " / " + endpoint(r.target),
                detail: [r.type, label(r)].filter(Boolean).join(" · "),
              },
            ]
          : [];
      })
    : (projection.value?.nodes ?? []).map((n) => ({
        id: n.id,
        title: n.data.label || n.id,
        detail: n.data.concept || n.data.kind,
      }));
  return rows.filter((r) =>
    (r.title + " " + r.detail)
      .toLowerCase()
      .includes(query.value.trim().toLowerCase()),
  );
});
const related = computed(() => {
  const id = element.value?.id;
  return id
    ? model.value?.relationships.filter(
        (r) => r.source === id || r.target === id,
      )
    : [];
});
const between = computed(() => {
  const ids = new Set(selectedNodes.value.map((n) => n.elementId));
  return (
    model.value?.relationships.filter(
      (r) => ids.has(r.source) && ids.has(r.target),
    ) ?? []
  );
});
function describe(id: string) {
  const n = projection.value?.occurrences.get(id);
  if (n) return n.elementId ? endpoint(n.elementId) : n.label || n.kind;
  const c = projection.value?.connections.get(id);
  const r = projection.value?.relationships.get(c?.relationshipId ?? "");
  return r ? describeRelationship(r) : c?.label || id;
}
function describeRelationship(r: Model["relationships"][number]) {
  return [endpoint(r.source), r.type, endpoint(r.target)].join(" → ");
}
function pick(id: string, event: MouseEvent | TouchEvent) {
  select(id, multiple.value || ("shiftKey" in event && event.shiftKey));
}
function select(id: string, toggle = false) {
  selection.value = !id
    ? []
    : !toggle
      ? [id]
      : selectedIds.value.has(id)
        ? selection.value.filter((x) => x !== id)
        : [...selection.value, id];
  targetNode.value = "";
  browsing.value = false;
}
function receive(
  data: any,
  kind: typeof mode.value = "project",
  focus?: string,
) {
  if (!alive || !data?.model) return;
  if (typeof data.id !== "string" || !Number.isInteger(data.revision))
    throw Error("The host returned an invalid project response.");
  if (data.id === project.value && data.revision < revision.value) return;
  const parsed = modelSchema.parse(data.model);
  if (data.id !== project.value || kind !== mode.value) {
    editing.value = browsing.value = false;
    query.value = conceptName.value = "";
    epoch++;
    if (
      data.id !== project.value ||
      mode.value !== "diagram" ||
      kind !== "project"
    )
      select("");
    multiple.value = false;
    existing.value = "";
    if (data.id !== project.value) viewId.value = "";
  }
  mode.value = kind;
  error.value = "";
  model.value = parsed;
  if (focus) viewId.value = focus;
  project.value = data.id;
  revision.value = data.revision;
  canWrite.value = kind === "project" && data.permissions?.canWrite === true;
  needsRefresh.value = false;
  if (!parsed.views.some((v) => v.id === viewId.value))
    viewId.value = parsed.views[0].id;
  if (!canWrite.value) editing.value = false;
  selection.value = selection.value.filter((id) => visibleIds.value.has(id));
  targetNode.value = "";
  status.value =
    kind === "preview"
      ? "Unsaved preview"
      : kind === "diagram"
        ? `Revision ${data.revision}`
        : `Revision ${data.revision}${canWrite.value ? "" : " · Read only"}`;
}
const displayNodes = computed(() => [
  ...(projection.value?.nodes ?? []).map((n) => ({
    ...n,
    draggable: editable.value && n.draggable,
    selected: selectedIds.value.has(n.id),
    data: {
      ...n.data,
      label: n.data.label ?? "",
      readOnlyLabel: true,
      locked: true,
    },
  })),
  ...(projection.value?.anchors ?? []),
]);
const edges = computed(() => projection.value?.edges ?? []);
async function call(name: string, args: any) {
  const result = await host.callServerTool({ name, arguments: args });
  const data =
    result.structuredContent ??
    JSON.parse(
      (result.content?.find((c: any) => c.type === "text") as any)?.text ??
        "{}",
    );
  if (result.isError)
    throw Error((data as any).error?.message ?? "Tool request failed.");
  return data;
}
async function edit(commands: Command[]) {
  if (!model.value || !editable.value || !commands.length) return;
  const operationEpoch = epoch;
  busy.value = true;
  error.value = "";
  try {
    applyCommands(model.value, commands);
    const updated = await call("apply_commands", {
      projectId: project.value,
      expectedRevision: revision.value,
      commands,
    });
    if (operationEpoch === epoch) {
      receive(updated);
      return true;
    }
  } catch (e) {
    if (operationEpoch === epoch) {
      error.value = (e as Error).message;
      needsRefresh.value = true;
    }
  } finally {
    busy.value = false;
  }
}
async function refresh(startEditing = false) {
  if (busy.value || !project.value) return;
  busy.value = true;
  const operationEpoch = epoch;
  try {
    const requestedView = viewId.value;
    const updated = await call("read_project", { projectId: project.value });
    if (operationEpoch === epoch) {
      receive(updated);
      if (startEditing && canWrite.value && viewId.value === requestedView)
        editing.value = true;
    }
  } catch (e) {
    if (operationEpoch === epoch) error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
function connectNodes() {
  if (!view.value || !element.value || !relationshipType.value) return;
  const target = destination.value;
  if (!target?.elementId) return;
  const id = uid();
  void edit([
    {
      type: "putRelationship",
      relationship: {
        id,
        type: relationshipType.value,
        source: element.value.id,
        target: target.elementId,
        labels: {},
        documentation: {},
        properties: {},
      },
    },
    {
      type: "putConnection",
      viewId: view.value.id,
      connection: {
        id: uid(),
        relationshipId: id,
        source: sourceNode.value!.id,
        target: target.id,
        bendpoints: [],
        style: {},
      },
    },
  ]);
}
function addView() {
  const id = uid();
  void edit([
    {
      type: "putView",
      view: {
        id,
        labels: { en: "New view" },
        documentation: {},
        viewpoint: "",
        nodes: [],
        connections: [],
      },
    },
  ]).then(() => {
    if (model.value?.views.some((v) => v.id === id)) viewId.value = id;
  });
}
async function add() {
  if (!view.value || !model.value) return;
  const element = existing.value
    ? projection.value?.elements.get(existing.value)
    : {
        id: uid(),
        type: conceptType.value,
        labels: { en: conceptName.value.trim() || "New " + conceptType.value },
        documentation: {},
        properties: {},
      };
  if (!element) return;
  const junction = /Junction$/.test(element.type);
  const node = {
    id: uid(),
    elementId: element.id,
    kind: "element" as const,
    x: 60,
    y: 60,
    width: junction ? 24 : 200,
    height: junction ? 24 : 84,
    style: {},
  };
  growForText({ ...model.value, elements: [element] }, node);
  Object.assign(node, nextOccurrencePosition(view.value, node));
  const commands: Command[] = existing.value
    ? []
    : [{ type: "putElement", element }];
  commands.push({ type: "putOccurrence", viewId: view.value.id, node });
  if (await edit(commands)) {
    conceptName.value = existing.value = "";
    select(node.id);
  }
}
function rename(event: Event) {
  const value = (event.target as HTMLInputElement).value.trim();
  if (!subject.value || value === label(subject.value)) return;
  const labels = { ...subject.value.labels, en: value };
  if (element.value)
    void edit([{ type: "putElement", element: { ...element.value, labels } }]);
  else if (relationship.value)
    void edit([
      {
        type: "putRelationship",
        relationship: { ...relationship.value, labels },
      },
    ]);
}
function move({ node, nodes }: NodeDragEvent) {
  const start = projection.value?.occurrences.get(node.id);
  if (!start || !view.value) return;
  const dx = node.position.x - start.x,
    dy = node.position.y - start.y;
  if (dx || dy)
    void edit(
      moveSelection(
        view.value,
        nodes.map((n) => n.id),
        dx,
        dy,
      ),
    );
}
function selectNeighbors() {
  if (!view.value || !model.value) return;
  const group = selectionFor(
    view.value,
    model.value,
    [selected.value],
    "neighbors",
  );
  selection.value = group.nodes.filter((id) => visibleIds.value.has(id));
  targetNode.value = "";
}
function removeSelection() {
  const viewId = view.value!.id;
  void edit(
    selection.value.map((id) => ({
      type: projection.value?.connections.has(id)
        ? "removeConnection"
        : "removeOccurrence",
      viewId,
      id,
    })),
  );
}
watch([selection, viewId, revision, project, mode, connected], () => {
  if (!alive || !project.value || !host.getHostContext()) return;
  void host
    .updateModelContext({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            projectId: project.value,
            revision: revision.value,
            viewId: view.value?.id,
            viewName: view.value && label(view.value).slice(0, 200),
            preview: mode.value === "preview",
            occurrenceId: connection.value
              ? undefined
              : selected.value || undefined,
            connectionId: connection.value?.id,
            relationshipId: relationship.value?.id,
            source: relationship.value?.source,
            target: relationship.value?.target,
            selection:
              selected.value && subject.value
                ? {
                    name: label(subject.value).slice(0, 200),
                    type: subject.value.type,
                  }
                : undefined,
            elementId: selected.value ? element.value?.id : undefined,
            selections:
              selection.value.length > 1
                ? selection.value.map((id) => {
                    const c = projection.value?.connections.get(id);
                    return c
                      ? { connectionId: id, relationshipId: c.relationshipId }
                      : {
                          occurrenceId: id,
                          elementId:
                            projection.value?.occurrences.get(id)?.elementId,
                        };
                  })
                : undefined,
          }),
        },
      ],
    })
    .catch(() => {});
});
watch(viewId, () => {
  select("");
  query.value = "";
});
onMounted(async () => {
  host.onhostcontextchanged = syncHost;
  host.ontoolresult = async (params) => {
    try {
      const data: any =
        params.structuredContent ??
        JSON.parse(
          (params.content?.find((c: any) => c.type === "text") as any)?.text ??
            "{}",
        );
      if (params.isError) {
        error.value = data.error?.message ?? "The tool request failed.";
        return;
      }
      if (data.projectId === project.value && data.revision < revision.value)
        return;
      const snapshot = params._meta?.atlasDiagram;
      if (data.model) {
        if (data.id === project.value && data.revision < revision.value) return;
        epoch++;
        receive(data);
      } else if (snapshot && data.projectId) {
        snapshotEditable.value = params._meta?.canEditDiagram === true;
        epoch++;
        receive(
          { id: data.projectId, revision: data.revision, model: snapshot },
          data.dryRun ? "preview" : "diagram",
          data.view?.id,
        );
      } else if (data.projectId && !data.dryRun) {
        const requestEpoch = ++epoch;
        const updated = await call("read_project", {
          projectId: data.projectId,
        });
        if (requestEpoch === epoch) receive(updated, "project", data.view?.id);
      } else if (data.dryRun)
        status.value = model.value
          ? "Preview unavailable · Showing saved diagram"
          : "Preview validated. Changes have not been saved.";
    } catch (e) {
      error.value = (e as Error).message;
    }
  };
  host.onteardown = async () => {
    alive = false;
    epoch++;
    return {};
  };
  try {
    await host.connect();
    syncHost();
    connected.value = !!host.getHostCapabilities()?.serverTools;
    if (!model.value)
      status.value = connected.value
        ? "Open a project with read_project to begin."
        : "This host does not support editor tool calls.";
  } catch (e) {
    error.value = (e as Error).message;
  }
});
onUnmounted(() => {
  alive = false;
  void host.close();
});
</script>
<template>
  <main :aria-busy="busy" :class="{ fullscreen }" @keydown.esc="select('')">
    <header>
      <AtlasBrand compact /><strong>{{ model?.name ?? "Limosa Atlas" }}</strong>
      <span role="status" :class="{ preview: mode === 'preview' }">{{
        busy ? "Updating…" : status
      }}</span>
      <button
        v-if="connected && project"
        :disabled="busy"
        @click="refresh()"
        :aria-label="mode === 'project' ? 'Refresh' : 'Open saved project'"
        :title="mode === 'project' ? 'Refresh' : 'Open saved project'"
      >
        <RefreshCw v-if="mode === 'project'" /><template v-else
          >Open saved project</template
        >
      </button>
      <button
        v-if="canExpand"
        @click="toggleDisplay"
        :aria-label="fullscreen ? 'Exit fullscreen' : 'Fullscreen'"
      >
        <Minimize v-if="fullscreen" /><Maximize v-else />
      </button>
    </header>
    <p v-if="error" role="alert">
      {{ error }}
      <template v-if="needsRefresh"
        >Refresh the project before retrying.</template
      >
    </p>
    <template v-if="model && view">
      <div class="toolbar">
        <select
          v-if="model.views.length > 1"
          aria-label="View"
          v-model="viewId"
          :disabled="busy"
        >
          <option v-for="v in model.views" :key="v.id" :value="v.id">
            {{ label(v) }}
          </option>
        </select>
        <strong v-else>{{ label(view) }}</strong>
        <button :aria-pressed="browsing" @click="browsing = !browsing">
          <List />Explore
        </button>
        <button
          v-if="
            connected && (canWrite || (mode === 'diagram' && snapshotEditable))
          "
          :aria-pressed="editing"
          :disabled="busy || needsRefresh"
          @click="
            if (mode === 'diagram') refresh(true);
            else editing = !editing;
            browsing = false;
          "
        >
          <Pencil />{{ editing ? "Done" : "Edit" }}
        </button>
      </div>
      <div v-if="editing || multiple" class="hint">
        <small>
          <template v-if="multiple"
            >Tap items to add or remove them from the selection.</template
          >
          <template v-else
            ><span class="keyboard">Shift-click to select more. </span>Drag
            selected elements together.</template
          >
          {{ editing ? "Edits save immediately." : "" }}</small
        >
      </div>
      <section aria-label="Diagram">
        <VueFlow
          @init="flow = $event"
          :key="`${project}:${view.id}:${view.nodes.length}:${mode}`"
          :nodes="displayNodes"
          :elements-selectable="false"
          :selection-key-code="null"
          :multi-selection-key-code="null"
          :select-nodes-on-drag="false"
          :node-drag-threshold="3"
          :nodes-draggable="editable"
          @node-drag-start="
            ({ node }) => {
              if (!selectedIds.has(node.id)) select(node.id);
            }
          "
          :nodes-connectable="false"
          :edges="edges"
          fit-view-on-init
          :min-zoom="0.03"
          :zoom-on-scroll="fullscreen"
          :prevent-scrolling="fullscreen"
          @pane-click="select('')"
          @edge-click="({ edge, event }) => pick(edge.id, event)"
          :delete-key-code="null"
          @node-click="({ node, event }) => pick(node.id, event)"
          @node-drag-stop="move"
          ><template #node-connectionAnchor><ConnectionAnchor /></template
          ><template #node-archimate="props"
            ><ArchiNode
              v-bind="props"
              :selected="selectedIds.has(props.id)" /></template
          ><template #edge-archimate="props"
            ><ArchiEdge
              v-bind="props"
              :selected="selectedIds.has(props.id)" /></template
        ></VueFlow>
        <div v-if="!displayNodes.length" class="empty">
          <template v-if="editing"
            >Add an element below to start this view.</template
          >
          <button
            v-else-if="canWrite && connected"
            @click="
              editing = true;
              browsing = false;
            "
          >
            <Plus />Add the first element
          </button>
          <template v-else>This view is empty.</template>
        </div>
      </section>
      <div class="zoom">
        <small
          >{{ projection?.nodes.length }} nodes ·
          {{ edges.length }} connections</small
        ><button
          :aria-pressed="multiple"
          title="Shift-click to add or remove items"
          aria-label="Select multiple"
          @click="multiple = !multiple"
        >
          <ListChecks /><span>Select multiple</span>
        </button>
        <button aria-label="Zoom out" @click="flow?.zoomOut()">
          <Minus /></button
        ><button aria-label="Fit diagram" @click="flow?.fitView()">
          <Scan /></button
        ><button aria-label="Zoom in" @click="flow?.zoomIn()"><Plus /></button>
      </div>
      <aside v-if="browsing" aria-label="Explore view">
        <div class="row">
          <button
            :aria-pressed="!showRelationships"
            @click="showRelationships = false"
          >
            Elements</button
          ><button
            :aria-pressed="showRelationships"
            @click="showRelationships = true"
          >
            Relationships
          </button>
        </div>
        <input
          type="search"
          v-model="query"
          aria-label="Find in view"
          placeholder="Find by name or type"
        />
        <p v-if="!items.length">No matching items in this view.</p>
        <button
          v-for="item in items"
          :key="item.id"
          :aria-pressed="selectedIds.has(item.id)"
          @click="pick(item.id, $event)"
        >
          {{ item.title }} <small>{{ item.detail }}</small>
        </button>
      </aside>
      <aside
        v-else-if="selection.length > 1 || (selected && !subject)"
        aria-label="Selection"
      >
        <div class="row">
          <strong>{{ selection.length }} selected</strong>
          <button aria-label="Clear selection" @click="select('')">
            <X />
          </button>
        </div>
        <div class="selected-items">
          <button
            v-for="id in selection"
            :key="id"
            :aria-label="'Deselect ' + describe(id)"
            @click="select(id, true)"
          >
            {{ describe(id) }} <X />
          </button>
        </div>
        <details v-if="selectedNodes.length > 1" :open="!editing">
          <summary>
            Relationships between selected elements ({{ between.length }})
          </summary>
          <p v-for="r in between" :key="r.id">
            {{ describeRelationship(r) }} {{ label(r) }}
          </p>
        </details>
      </aside>
      <aside v-else-if="selected && subject" aria-label="Selection">
        <div class="row">
          <strong>{{ label(subject) || subject.type }}</strong><small>{{
            subject.type
          }}</small
          ><button aria-label="Clear selection" @click="select('')">
            <X />
          </button>
        </div>
        <button
          v-if="
            element &&
            edges.some((e) => e.source === selected || e.target === selected)
          "
          class="neighbors"
          @click="selectNeighbors"
        >
          Select neighbors
        </button>
        <p v-if="relationship">
          Source {{ endpoint(relationship.source) }} · Target
          {{ endpoint(relationship.target) }}
        </p>
        <p v-if="label({ labels: subject.documentation })">
          {{ label({ labels: subject.documentation }) }}
        </p>
        <dl v-if="Object.keys(subject.properties).length">
          <template v-for="(value, key) in subject.properties" :key="key"
            ><dt>{{ key }}</dt>
            <dd>{{ value }}</dd></template
          >
        </dl>
        <details v-if="related?.length">
          <summary>Relationships ({{ related.length }})</summary>
          <p v-for="r in related" :key="r.id">
            {{ endpoint(r.source) }} · {{ r.type }} · {{ endpoint(r.target) }}
          </p>
        </details>
      </aside>
      <template v-if="editing && !browsing && selection.length">
        <footer>
          <label v-if="subject && selected"
            >{{ element ? "Element name" : "Relationship name"
            }}<input
              :key="selected"
              :disabled="!editable"
              :value="label(subject)"
              @keydown.enter="($event.target as HTMLInputElement).blur()"
              @change="rename"
          /></label>
          <template v-if="element">
            <div class="row" v-if="pair">
              {{ describe(selection[0]) }} → {{ describe(selection[1]) }}
              <button
                :disabled="!editable"
                aria-label="Reverse direction"
                @click="selection = [...selection].reverse()"
              >
                <ArrowRightLeft />
              </button>
            </div>
            <label v-else
              >Connect to<select
                aria-label="Connect to"
                v-model="targetNode"
                :disabled="!editable"
              >
                <option value="">Choose occurrence</option>
                <option
                  v-for="node in view.nodes.filter(
                    (n) => n.elementId && n.id !== selected,
                  )"
                  :key="node.id"
                  :value="node.id"
                >
                  {{ describe(node.id) }}
                  ({{ node.id }})
                </option>
              </select></label
            >
            <label
              >Relationship<select
                aria-label="Relationship"
                v-model="relationshipType"
                :disabled="!editable || !relationshipOptions.length"
              >
                <option v-if="!relationshipOptions.length" value="">
                  {{
                    destination
                      ? "No permitted relationship"
                      : "Choose a target first"
                  }}
                </option>
                <option
                  v-for="type in relationshipOptions"
                  :key="type"
                  :value="type"
                >
                  {{ type }}
                </option>
              </select></label
            >
            <button
              :disabled="!editable || !relationshipType"
              @click="connectNodes"
            >
              Connect
            </button>
          </template>
          <button
            class="remove"
            :disabled="!editable || selectedNodes.some((n) => n.locked)"
            @click="removeSelection"
          >
            Remove from view
          </button>
        </footer>
      </template>
      <template v-if="editing && !browsing">
        <nav>
          <label v-if="model.elements.length"
            >Add to view<select v-model="existing" :disabled="!editable">
              <option value="">New element</option>
              <optgroup label="Existing elements">
                <option v-for="e in model.elements" :key="e.id" :value="e.id">
                  {{ label(e) || e.id }} · {{ e.type }}
                </option>
              </optgroup>
            </select></label
          >
          <template v-if="!existing">
            <label
              >Concept<select
                aria-label="Concept"
                v-model="conceptType"
                :disabled="!editable"
              >
                <optgroup
                  v-for="(types, layer) in layers"
                  :key="layer"
                  :label="layer"
                >
                  <option v-for="type in types" :key="type" :value="type">
                    {{ type }}
                  </option>
                </optgroup>
              </select></label
            >
            <label
              >Name<input
                v-model="conceptName"
                :disabled="!editable"
                @keydown.enter.prevent="add"
                placeholder="Element name"
            /></label>
          </template>
          <button class="primary" :disabled="!editable" @click="add">
            <Plus />{{ existing ? "Place element" : "Add element" }}
          </button>
        </nav>
        <footer>
          <label
            >View name<input
              :key="view.id"
              :value="label(view)"
              :disabled="!editable"
              @keydown.enter="($event.target as HTMLInputElement).blur()"
              @change="
                edit([
                  {
                    type: 'putView',
                    view: {
                      ...view!,
                      labels: {
                        ...view!.labels,
                        en: ($event.target as HTMLInputElement).value,
                      },
                    },
                  },
                ])
              "
          /></label>
          <button :disabled="!editable" @click="addView">Add view</button>
        </footer>
      </template>
    </template>
  </main>
</template>
<style src="./style.css"></style>
