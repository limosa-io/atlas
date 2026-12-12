<script setup lang="ts">
import AtlasBrand from "../../../packages/brand/AtlasBrand.vue";
import {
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
import { VueFlow, type VueFlowStore } from "@vue-flow/core";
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
const model = ref<Model>(),
  project = ref(""),
  revision = ref(0),
  viewId = ref(""),
  selected = ref(""),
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
const relationshipOptions = computed(() => {
  const target = view.value?.nodes.find(
    (n) => n.id === targetNode.value,
  )?.elementId;
  return model.value && element.value && target
    ? permittedRelationships(model.value, element.value.id, target)
    : [];
});
const view = computed(
  () =>
    model.value?.views.find((v) => v.id === viewId.value) ??
    model.value?.views[0],
);
const element = computed(() =>
  model.value?.elements.find(
    (e) =>
      e.id ===
      view.value?.nodes.find((n) => n.id === selected.value)?.elementId,
  ),
);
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
function select(id: string) {
  selected.value = id;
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
    query.value = "";
    epoch++;
    selected.value = "";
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
  if (!subject.value) selected.value = "";
  status.value =
    kind === "preview"
      ? "Unsaved preview"
      : kind === "diagram"
        ? `Revision ${data.revision}`
        : `Revision ${data.revision}${canWrite.value ? "" : " · Read only"}`;
}
const projection = computed(() =>
  model.value && view.value
    ? projectDiagram(model.value, view.value)
    : undefined,
);
const displayNodes = computed(() => [
  ...(projection.value?.nodes ?? []).map((n) => ({
    ...n,
    draggable: editable.value && n.draggable,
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
  if (!model.value || !editable.value) return;
  const operationEpoch = epoch;
  busy.value = true;
  error.value = "";
  try {
    applyCommands(JSON.parse(JSON.stringify(model.value)), commands);
    const updated = await call("apply_commands", {
      projectId: project.value,
      expectedRevision: revision.value,
      commands,
    });
    if (operationEpoch === epoch) receive(updated);
  } catch (e) {
    if (operationEpoch === epoch) {
      error.value = (e as Error).message;
      needsRefresh.value = true;
    }
  } finally {
    busy.value = false;
  }
}
async function refresh() {
  if (busy.value || !project.value) return;
  busy.value = true;
  const operationEpoch = epoch;
  try {
    const updated = await call("read_project", { projectId: project.value });
    if (operationEpoch === epoch) {
      receive(updated);
      error.value = "";
    }
  } catch (e) {
    if (operationEpoch === epoch) error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
function connectNodes() {
  if (!view.value || !element.value || !relationshipType.value) return;
  const target = view.value.nodes.find((n) => n.id === targetNode.value);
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
        source: selected.value,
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
function add() {
  if (!view.value) return;
  const id = uid();
  void edit([
    {
      type: "putElement",
      element: {
        id,
        type: conceptType.value,
        labels: { en: conceptName.value.trim() || "New component" },
        documentation: {},
        properties: {},
      },
    },
    {
      type: "putOccurrence",
      viewId: view.value.id,
      node: {
        id: uid(),
        elementId: id,
        kind: "element",
        x: 60,
        y: Math.max(0, ...view.value.nodes.map((n) => n.y + n.height)) + 60,
        width: 200,
        height: 84,
        style: {},
      },
    },
  ]);
}
watch([selected, viewId, revision, project, mode, connected], () => {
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
            selection: subject.value && {
              name: label(subject.value).slice(0, 200),
              type: subject.value.type,
            },
            elementId: element.value?.id,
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
        @click="refresh"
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
        <button
          :aria-pressed="browsing"
          @click="
            browsing = !browsing;
            selected = '';
            editing = false;
          "
        >
          <List />Explore
        </button>
        <button
          v-if="canWrite && connected"
          :aria-pressed="editing"
          :disabled="busy || needsRefresh"
          @click="
            editing = !editing;
            browsing = false;
          "
        >
          <Pencil />{{ editing ? "Done" : "Edit" }}
        </button>
      </div>
      <section aria-label="Diagram">
        <VueFlow
          @init="flow = $event"
          :key="`${project}:${view.id}:${revision}:${mode}`"
          :nodes="displayNodes"
          :nodes-draggable="editable"
          :nodes-connectable="false"
          :edges="edges"
          fit-view-on-init
          :min-zoom="0.03"
          :zoom-on-scroll="fullscreen"
          :prevent-scrolling="fullscreen"
          @pane-click="select('')"
          @edge-click="({ edge }) => select(edge.id)"
          :delete-key-code="null"
          @node-click="({ node }) => select(node.id)"
          @node-drag-stop="
            (event) =>
              edit(
                event.nodes.map((n) => ({
                  type: 'putOccurrence',
                  viewId: view!.id,
                  node: {
                    ...JSON.parse(
                      JSON.stringify(view!.nodes.find((x) => x.id === n.id)),
                    ),
                    x: n.position.x,
                    y: n.position.y,
                  },
                })),
              )
          "
          ><template #node-connectionAnchor><ConnectionAnchor /></template
          ><template #node-archimate="props"
            ><ArchiNode
              v-bind="props"
              :selected="selected === props.id" /></template
          ><template #edge-archimate="props"
            ><ArchiEdge
              v-bind="props"
              :selected="selected === props.id" /></template
        ></VueFlow>
        <div v-if="!displayNodes.length" class="empty">
          This view is empty. Ask your assistant to design a diagram here.
        </div>
      </section>
      <div class="zoom">
        <small
          >{{ projection?.nodes.length }} nodes ·
          {{ edges.length }} connections</small
        ><button aria-label="Zoom out" @click="flow?.zoomOut()">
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
        <button v-for="item in items" :key="item.id" @click="select(item.id)">
          {{ item.title }} <small>{{ item.detail }}</small>
        </button>
      </aside>
      <aside v-else-if="subject" aria-label="Selection">
        <div class="row">
          <strong>{{ label(subject) || subject.type }}</strong
          ><small>{{ subject.type }}</small
          ><button aria-label="Clear selection" @click="select('')">
            <X />
          </button>
        </div>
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
      <template v-if="editing">
        <nav>
          <small>Edits save immediately.</small
          ><button :disabled="!editable" @click="addView">Add view</button>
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
              placeholder="New component"
          /></label>
          <button :disabled="!editable" @click="add">Add element</button>
        </nav>
        <footer v-if="element">
          <label
            >Element name<input
              :disabled="!editable"
              :value="label(element)"
              @change="
                edit([
                  {
                    type: 'putElement',
                    element: {
                      ...JSON.parse(JSON.stringify(element)),
                      labels: {
                        ...element!.labels,
                        en: ($event.target as HTMLInputElement).value,
                      },
                    },
                  },
                ])
              " /></label
          ><span>{{ element.type }}</span>
          <button
            :disabled="!editable"
            @click="
              edit([
                { type: 'removeOccurrence', viewId: view!.id, id: selected },
              ])
            "
          >
            Remove from view
          </button>
          <label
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
                {{
                  label(model.elements.find((e) => e.id === node.elementId)!)
                }}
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
        </footer>
      </template>
    </template>
  </main>
</template>
<style src="./style.css"></style>
