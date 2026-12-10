<script setup lang="ts">
import AtlasBrand from "../../../packages/brand/AtlasBrand.vue";
import { App } from "@modelcontextprotocol/ext-apps";
import { VueFlow } from "@vue-flow/core";
import { computed, onMounted, ref } from "vue";
import {
  applyCommands,
  type Command,
} from "../../../packages/core/src/commands.js";
import { label, uid, type Model } from "../../../packages/core/src/model.js";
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
  busy = ref(false);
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
function receive(data: any) {
  if (!data?.model) return;
  model.value = data.model;
  project.value = data.id;
  revision.value = data.revision;
  status.value = `Revision ${data.revision}`;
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
  if (!model.value || busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    applyCommands(JSON.parse(JSON.stringify(model.value)), commands);
    receive(
      await call("apply_commands", {
        projectId: project.value,
        expectedRevision: revision.value,
        commands,
      }),
    );
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
async function refresh() {
  try {
    receive(await call("read_project", { projectId: project.value }));
    error.value = "";
  } catch (e) {
    error.value = (e as Error).message;
  }
}
function add() {
  if (!view.value) return;
  const id = uid();
  void edit([
    {
      type: "putElement",
      element: {
        id,
        type: "ApplicationComponent",
        labels: { en: "New component" },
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
        x: 100,
        y: 100,
        width: 200,
        height: 84,
        style: {},
      },
    },
  ]);
}
onMounted(async () => {
  host.ontoolresult = (params) => receive(params.structuredContent);
  try {
    await host.connect();
    status.value = "Open a project with read_project to begin.";
  } catch (e) {
    error.value = (e as Error).message;
  }
});
</script>
<template>
  <main>
    <header>
      <AtlasBrand compact />
      <strong>{{ model?.name ?? "Limosa Atlas" }}</strong><span>{{
        status
      }}</span
      ><button :disabled="!project || busy" @click="refresh">Refresh</button>
    </header>
    <p v-if="error" role="alert">
      {{ error }} Reload the project before retrying.
    </p>
    <template v-if="model && view"
      ><nav>
        <label
          >View
          <select v-model="viewId">
            <option v-for="v in model.views" :key="v.id" :value="v.id">
              {{ label(v) }}
            </option>
          </select></label
        ><button :disabled="busy" @click="add">Add component</button>
      </nav>
      <section>
        <VueFlow
          :nodes="displayNodes"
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
footer input {
  max-width: 45vw;
}
*:focus-visible {
  outline: 2px solid #245c52;
  outline-offset: 2px;
}
</style>
