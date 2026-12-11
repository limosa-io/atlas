<script setup lang="ts">
import AtlasBrand from "../../../packages/brand/AtlasBrand.vue";
import { App } from "@modelcontextprotocol/ext-apps";
import { VueFlow } from "@vue-flow/core";
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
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
const host = new App({ name: "Limosa Atlas", version: "0.1.0" }, {});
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
  () => connected.value && canWrite.value && !busy.value && !needsRefresh.value,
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
function receive(data: any) {
  if (!alive || !data?.model) return;
  if (typeof data.id !== "string" || !Number.isInteger(data.revision))
    throw Error("The host returned an invalid project response.");
  if (data.id === project.value && data.revision < revision.value) return;
  const parsed = modelSchema.parse(data.model);
  if (data.id !== project.value) {
    epoch++;
    selected.value = "";
    viewId.value = "";
  }
  model.value = parsed;
  project.value = data.id;
  revision.value = data.revision;
  canWrite.value = data.permissions?.canWrite === true;
  needsRefresh.value = false;
  if (!parsed.views.some((v) => v.id === viewId.value))
    viewId.value = parsed.views[0].id;
  status.value = `Revision ${data.revision}${canWrite.value ? "" : " · Read only"}`;
}
const projection = computed(() =>
  model.value && view.value
    ? projectDiagram(model.value, view.value)
    : undefined,
);
const displayNodes = computed(() => [
  ...(projection.value?.nodes ?? []).map((n) => ({
    ...n,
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
watch([selected, viewId, revision], () => {
  if (!connected.value || !project.value) return;
  void host
    .updateModelContext({
      content: [
        {
          type: "text",
          text: JSON.stringify({
            projectId: project.value,
            revision: revision.value,
            viewId: view.value?.id,
            occurrenceId: selected.value || undefined,
            elementId: element.value?.id,
          }),
        },
      ],
    })
    .catch(() => {});
});
watch(viewId, () => {
  selected.value = "";
  targetNode.value = "";
});
onMounted(async () => {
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
      if (data.model) receive(data);
      else if (data.projectId && !data.dryRun) {
        const requestEpoch = ++epoch;
        const updated = await call("read_project", {
          projectId: data.projectId,
        });
        if (requestEpoch === epoch) {
          receive(updated);
          if (data.view?.id) viewId.value = data.view.id;
        }
      } else if (data.dryRun)
        status.value = "Preview validated. Changes have not been saved.";
    } catch (e) {
      error.value = (e as Error).message;
    }
  };
  host.onteardown = async () => {
    alive = false;
    return {};
  };
  try {
    await host.connect();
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
  <main :aria-busy="busy">
    <header>
      <AtlasBrand compact />
      <strong>{{ model?.name ?? "Limosa Atlas" }}</strong><span role="status">{{
        status
      }}</span
      ><button :disabled="!project || busy" @click="refresh">Refresh</button>
    </header>
    <p v-if="error" role="alert">
      {{ error }} Use Refresh to load the saved project before retrying.
    </p>
    <template v-if="model && view"
      ><nav>
        <label
          >View
          <select aria-label="View" v-model="viewId" :disabled="busy">
            <option v-for="v in model.views" :key="v.id" :value="v.id">
              {{ label(v) }}
            </option>
          </select></label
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
      <section>
        <VueFlow
          :key="`${project}:${view.id}:${revision}`"
          :nodes="displayNodes"
          :nodes-draggable="editable"
          :nodes-connectable="false"
          :edges="edges"
          fit-view-on-init
          :delete-key-code="null"
          @node-click="({ node }) => (selected = node.id)"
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
            ><ArchiNode v-bind="props" /></template
          ><template #edge-archimate="props"
            ><ArchiEdge v-bind="props" /></template
        ></VueFlow>
      </section>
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
            edit([{ type: 'removeOccurrence', viewId: view!.id, id: selected }])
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
              {{ label(model.elements.find((e) => e.id === node.elementId)!) }}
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
      </footer></template
    >
    <p v-else>
      Use read_project to display an authorized cloud project. Local files are
      not accessible to this app.
    </p>
  </main>
</template>
<style>
body {
  margin: 0;
  font: 14px system-ui;
  color: #243443;
  background: #f9fafb;
}
main {
  min-height: 450px;
}
header,
nav,
footer {
  padding: 12px 16px;
  display: flex;
  align-items: center;
  gap: 12px;
  background: white;
  border-bottom: 1px solid #d5dce2;
  flex-wrap: wrap;
}
header span {
  margin-left: auto;
  font-size: 12px;
  color: #536477;
}
button,
input,
select {
  font: inherit;
  border: 1px solid #b8c5ce;
  border-radius: 5px;
  padding: 8px;
  color: #243443;
  background: white;
  min-height: 40px;
}
button {
  cursor: pointer;
}
section {
  height: 400px;
}
p {
  padding: 16px;
  line-height: 1.6;
}
p[role="alert"] {
  color: #a73535;
}
label {
  display: flex;
  gap: 8px;
  align-items: center;
}
input,
select {
  min-width: 0;
  max-width: 100%;
}
label {
  min-width: 0;
  max-width: 100%;
  flex-wrap: wrap;
}
header strong {
  overflow-wrap: anywhere;
  min-width: 0;
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
button:not(:disabled):hover {
  background: #edf2f2;
}
@media (max-width: 600px) {
  button,
  input,
  select {
    font-size: 16px;
  }
  nav label,
  footer label {
    width: 100%;
  }
  nav input,
  nav select,
  footer input,
  footer select {
    flex: 1;
    width: 100%;
  }
}
*:focus-visible {
  outline: 2px solid #245c52;
  outline-offset: 2px;
}
</style>
