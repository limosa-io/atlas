<script setup lang="ts">
import { computed } from "vue";
import {
  uid,
  type View,
  type DiagramConnection,
  type Routing,
  type Attachment,
} from "../../../packages/core/src/model.js";
import {
  routeIntent,
  sides,
  connectionPath,
  pathLabel,
  absolutePins,
  moveRoutePoint,
} from "../../../packages/core/src/routing-geometry.js";
import { absolutePosition } from "../../../packages/core/src/nesting.js";
const preservePoints = defineModel<boolean>("preservePoints", {
  required: true,
});
const props = defineProps<{
  bpmn?: boolean;
  view: View;
  connection: DiagramConnection;
}>();
const emit = defineEmits<{
  change: [routing: Routing];
  reroute: [];
  remove: [];
  delete: [];
}>();
const intent = computed(() => routeIntent(props.connection));
function patch(change: Partial<Routing>) {
  emit("change", {
    ...JSON.parse(JSON.stringify(intent.value)),
    ...change,
    signature: undefined,
    resolved: undefined,
  });
}
function mode(mode: Routing["mode"]) {
  const r = intent.value;
  patch({
    mode,
    points:
      mode === "automatic"
        ? []
        : mode === "manual" && r.mode !== "manual"
          ? connectionPath(props.view, props.connection)
              .slice(1, -1)
              .map((p) => ({ ...p, id: uid() }))
          : r.points,
  });
}
function attachment(value: string): Attachment {
  return value === "auto"
    ? { mode: "auto" }
    : sides.includes(value as any)
      ? { mode: "side", side: value as (typeof sides)[number] }
      : { mode: "port", portId: value };
}
function selected(end: "source" | "target") {
  const a = intent.value[end];
  return a?.mode === "port" ? a.portId : a?.mode === "side" ? a.side : "auto";
}
function updatePoint(index: number, key: "x" | "y", event: Event) {
  const p = absolutePins(props.view, intent.value)[index];
  emit(
    "change",
    moveRoutePoint(props.view, props.connection, index, {
      ...p,
      [key]: Number((event.target as HTMLInputElement).value),
    }),
  );
}
function frame(index: number, frameId: string) {
  const points = JSON.parse(JSON.stringify(intent.value.points));
  const p = absolutePins(props.view, intent.value)[index];
  const origin = frameId
    ? absolutePosition(props.view, frameId)
    : { x: 0, y: 0 };
  points[index] = {
    ...points[index],
    x: p.x - origin.x,
    y: p.y - origin.y,
    frameId: frameId || undefined,
  };
  patch({ points });
}
function add() {
  const p = pathLabel(connectionPath(props.view, props.connection));
  patch({
    mode: intent.value.mode === "manual" ? "manual" : "guided",
    points: [...intent.value.points, { ...p, id: uid() }],
  });
}
function reorder(index: number, delta: number) {
  const points = JSON.parse(JSON.stringify(intent.value.points));
  [points[index], points[index + delta]] = [
    points[index + delta],
    points[index],
  ];
  patch({ points });
}
</script>
<template>
  <section class="routing-inspector" aria-label="Connector routing">
    <h3>Connector routing</h3>
    <p
      v-if="connection.routing?.status === 'conflict'"
      class="routing-conflict"
      role="status"
    >
      {{ connection.routing.message }}
    </p>
    <label
      >Routing mode<select
        :value="intent.mode"
        @change="
          mode(($event.target as HTMLSelectElement).value as Routing['mode'])
        "
      >
        <option value="automatic">Automatic</option>
        <option value="guided">Guided · keep points</option>
        <option value="manual">Manual polyline</option>
      </select></label
    >
    <label v-if="intent.mode !== 'manual'"
      >Line style<select
        :value="intent.style"
        @change="
          patch({
            style: ($event.target as HTMLSelectElement)
              .value as Routing['style'],
          })
        "
      >
        <option value="orthogonal">Orthogonal</option>
        <option value="polyline">Polyline</option>
      </select></label
    >
    <label
      >Container routing<select
        :value="intent.containerPolicy ?? 'permeable'"
        @change="
          patch({
            containerPolicy: ($event.target as HTMLSelectElement).value as
              'permeable' | 'avoid',
          })
        "
      >
        <option value="permeable">Allow crossing container bodies</option>
        <option value="avoid">Avoid unrelated containers</option>
      </select></label
    >
    <h3>Attachments</h3>
    <label v-for="end in ['source', 'target'] as const" :key="end"
      >{{ end === "source" ? "Source" : "Target" }} attachment<select
        :value="selected(end)"
        @change="
          patch({
            [end]: attachment(($event.target as HTMLSelectElement).value),
          })
        "
      >
        <option value="auto">Automatic</option>
        <option v-for="side in sides" :value="side">{{ side }}</option>
        <option
          v-for="port in view.nodes.find((n) => n.id === connection[end])
            ?.ports ?? []"
          :value="port.id"
        >
          {{ port.name || "Connection point" }} · {{ port.side }}
        </option>
      </select></label
    >
    <h3>Routing points</h3>
    <details>
      <summary>Edit points on the canvas</summary>
      <p class="muted">
        Double-click the connector line to add a routing point. Click a point
        and press Delete to remove it. Drag a segment grip sideways or move a
        corner. Adjacent segments stay at right angles. Alt ignores the grid;
        Escape cancels. Invalid moves leave the route unchanged.
      </p>
      <p class="muted">
        Dragging switches automatic routing to Guided and replaces the path’s
        bend constraints. Points are pinned in canvas coordinates;
        container-relative points follow their container.
      </p>
    </details>
    <fieldset
      v-for="(p, i) in absolutePins(view, intent)"
      :key="intent.points[i].id"
      class="routing-point"
    >
      <legend>Routing point {{ i + 1 }}</legend>
      <label
        >Move with<select
          aria-label="Point coordinate frame"
          :value="intent.points[i].frameId ?? ''"
          @change="frame(i, ($event.target as HTMLSelectElement).value)"
        >
          <option value="">Canvas</option>
          <option
            v-for="node in view.nodes.filter((n) =>
              view.nodes.some((c) => c.parentId === n.id),
            )"
            :value="node.id"
          >
            {{ node.label || node.id }}
          </option>
        </select></label
      >
      <div class="geometry">
        <label
          >X<input
            type="number"
            :value="p.x"
            @change="updatePoint(i, 'x', $event)" /></label
        ><label
          >Y<input
            type="number"
            :value="p.y"
            @change="updatePoint(i, 'y', $event)"
        /></label>
      </div>
      <div class="route-actions">
        <button
          :disabled="i === 0"
          @click="reorder(i, -1)"
          :aria-label="`Move point ${i + 1} earlier`"
        >
          Earlier</button
        ><button
          :disabled="i === intent.points.length - 1"
          @click="reorder(i, 1)"
          :aria-label="`Move point ${i + 1} later`"
        >
          Later</button
        ><button
          @click="
            patch({ points: intent.points.filter((_, index) => index !== i) })
          "
          :aria-label="`Remove routing point ${i + 1}`"
        >
          Remove
        </button>
      </div>
    </fieldset>
    <button @click="add">Add routing point</button>
    <h3>Rerouting</h3>
    <label class="check-label">
      <input type="checkbox" v-model="preservePoints" />
      Keep manual bends and guided points
    </label>
    <div class="route-actions">
      <button
        title="Set both attachments to Automatic"
        @click="emit('reroute')"
      >
        Reroute selected</button
      ><button
        @click="mode('automatic')"
        :disabled="intent.mode === 'automatic'"
      >
        Reset to automatic
      </button>
    </div>
    <details v-if="!bpmn">
      <summary>
        Label position · {{ intent.label ? "Manual" : "Automatic" }}
      </summary>
      <p class="muted">
        Drag the label on the canvas, or use these position controls.
      </p>
      <button
        :disabled="!intent.label"
        @click="emit('change', { ...intent, label: undefined })"
      >
        Reset label to automatic
      </button>
      <label
        >Along route (%)<input
          type="number"
          min="0"
          max="100"
          :value="(intent.label?.t ?? 0.5) * 100"
          @change="
            patch({
              label: {
                t: Number(($event.target as HTMLInputElement).value) / 100,
                dx: intent.label?.dx ?? 0,
                dy: intent.label?.dy ?? 0,
              },
            })
          "
      /></label>
      <div class="geometry">
        <label v-for="key in ['dx', 'dy'] as const"
          >Offset {{ key === "dx" ? "X" : "Y"
          }}<input
            type="number"
            :value="intent.label?.[key] ?? 0"
            @change="
              patch({
                label: {
                  t: intent.label?.t ?? 0.5,
                  dx: intent.label?.dx ?? 0,
                  dy: intent.label?.dy ?? 0,
                  [key]: Number(($event.target as HTMLInputElement).value),
                },
              })
            "
        /></label>
      </div>
    </details>
    <h3 v-if="!bpmn">Remove connection</h3>
    <button v-if="!bpmn" @click="emit('remove')">Remove from view</button
    ><button
      v-if="connection.relationshipId"
      class="danger"
      @click="emit('delete')"
    >
      Delete relationship from model…
    </button>
  </section>
</template>
<style>
.routing-inspector {
  display: grid;
  gap: 12px;
  grid-template-columns: minmax(0, 1fr);
}
.routing-point {
  min-width: 0;
  margin: 0;
  padding: 10px;
  border: 1px solid var(--border);
  border-radius: 5px;
}
.routing-point legend {
  font-size: 12px;
  padding: 0 4px;
}
.route-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.routing-conflict {
  color: var(--danger);
  background: var(--error-bg);
  padding: 10px;
  font-size: 12px;
}
</style>
