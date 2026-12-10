<script setup lang="ts">
import {
  uid,
  type View,
  type Occurrence,
  type Port,
} from "../../../packages/core/src/model.js";
import { sides } from "../../../packages/core/src/routing-geometry.js";
import type { Command } from "../../../packages/core/src/commands.js";
const props = defineProps<{
  view: View;
  node: Occurrence;
  editing?: boolean;
}>();
const emit = defineEmits<{
  change: [commands: Command[]];
  edit: [value: boolean];
}>();
function update(ports: Port[]) {
  emit("change", [
    {
      type: "putOccurrence",
      viewId: props.view.id,
      node: { ...JSON.parse(JSON.stringify(props.node)), ports },
    },
  ]);
}
function patch(id: string, change: Partial<Port>) {
  update(
    (props.node.ports ?? []).map((p) =>
      p.id === id ? { ...p, ...change } : p,
    ),
  );
}
function uses(id: string) {
  return props.view.connections.filter((c) =>
    (["source", "target"] as const).some(
      (end) =>
        c[end] === props.node.id &&
        c.routing?.[end]?.mode === "port" &&
        (c.routing[end] as { portId: string }).portId === id,
    ),
  );
}
function remove(id: string) {
  const commands: Command[] = uses(id).map((c) => {
    const routing = JSON.parse(JSON.stringify(c.routing));
    for (const end of ["source", "target"])
      if (
        c[end as "source" | "target"] === props.node.id &&
        routing[end]?.portId === id
      )
        routing[end] = { mode: "auto" };
    routing.resolved = undefined;
    return {
      type: "putConnection",
      viewId: props.view.id,
      connection: { ...JSON.parse(JSON.stringify(c)), routing },
    };
  });
  commands.push({
    type: "putOccurrence",
    viewId: props.view.id,
    node: {
      ...JSON.parse(JSON.stringify(props.node)),
      ports: props.node.ports?.filter((p) => p.id !== id),
    },
  });
  emit("change", commands);
}
</script>
<template>
  <details class="port-inspector">
    <summary>Connection points</summary>
    <label
      ><input
        type="checkbox"
        :checked="editing"
        @change="emit('edit', ($event.target as HTMLInputElement).checked)"
      />Edit points on canvas</label
    >
    <p class="muted">
      Drag points along the boundary or double-click the boundary to add one.
      Points belong to this occurrence and follow its size. Use them as fixed
      source or target attachments.
    </p>
    <fieldset
      class="routing-point"
      v-for="(p, i) in node.ports ?? []"
      :key="p.id"
    >
      <legend>Connection point {{ i + 1 }}</legend>
      <label
        >Point name<input
          :value="p.name"
          @change="
            patch(p.id, { name: ($event.target as HTMLInputElement).value })
          " /></label
      ><label
        >Side<select
          aria-label="Side"
          :value="p.side"
          @change="
            patch(p.id, {
              side: ($event.target as HTMLSelectElement).value as Port['side'],
            })
          "
        >
          <option v-for="side in sides">{{ side }}</option>
        </select></label
      ><label
        >Position along side (%)<input
          type="number"
          min="0"
          max="100"
          :value="p.offset * 100"
          @change="
            patch(p.id, {
              offset: Number(($event.target as HTMLInputElement).value) / 100,
            })
          " /></label
      ><button @click="remove(p.id)">
        {{
          uses(p.id).length
            ? `Remove point; detach ${uses(p.id).length} connections`
            : "Remove connection point"
        }}
      </button>
    </fieldset>
    <button
      @click="
        update([
          ...(node.ports ?? []),
          {
            id: uid(),
            name: `Point ${(node.ports?.length ?? 0) + 1}`,
            side: 'right',
            offset: 0.5,
          },
        ])
      "
    >
      Add connection point
    </button>
  </details>
</template>
<style>
.port-inspector {
  margin-top: 16px;
}
.port-inspector summary {
  cursor: pointer;
  font-weight: 600;
}
.port-inspector fieldset {
  margin: 12px 0;
}
</style>
