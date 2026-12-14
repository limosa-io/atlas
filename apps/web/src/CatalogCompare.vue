<script setup lang="ts">
import { ref, shallowRef, computed } from "vue";
import { compareModel } from "../../../packages/core/src/catalog";
import {
  label,
  type Model,
  modelSchema,
} from "../../../packages/core/src/model";
import { useCatalog } from "./catalog-tools";
import { work } from "./processing-client";
const { store, save } = useCatalog();
const incoming = shallowRef<Model>(),
  source = ref(""),
  offset = ref(0),
  selected = ref<string[]>([]),
  status = ref(""),
  busy = ref(false);
const comparison = computed(() =>
  incoming.value ? compareModel(store.model, incoming.value) : undefined,
);
async function read(event: Event) {
  const input = event.target as HTMLInputElement,
    file = input.files?.[0];
  if (!file) return;
  input.value = "";
  busy.value = true;
  incoming.value = undefined;
  status.value = store.error = "";
  selected.value = [];
  offset.value = 0;
  try {
    if (file.size > 20 * 1024 * 1024) throw Error("Choose a file up to 20 MB.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    source.value = file.name;
    if (/\.(csv|xlsx)$/i.test(file.name))
      incoming.value = await work({ type: "inventoryRead", input: bytes });
    else {
      const review = await work({
        type: "review",
        input: bytes,
        name: file.name,
      });
      if (review.kind !== "model")
        throw Error(
          "Open this file separately and export Editor JSON for comparison.",
        );
      incoming.value = review.result.model;
    }
    const model = modelSchema.parse(incoming.value);
    compareModel(store.model, model);
    incoming.value = model;
  } catch (e) {
    incoming.value = undefined;
    store.error = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
async function merge() {
  const ids = new Set(selected.value);
  const commands = comparison.value!.changes.flatMap((x) =>
    ids.has(x.id) && x.command ? [x.command] : [],
  );
  if (await save(commands)) {
    status.value =
      "Applied " +
      commands.length +
      " changes. Undo restores the previous records.";
    selected.value = [];
    offset.value = 0;
  }
}
</script>
<template>
  <p>
    Choose another model, or an inventory CSV or Excel file with id, type and
    name columns. Use the same IDs to update records. Blank IDs create new
    records. Use the main import for LeanIX mappings.
  </p>
  <input
    aria-label="Compare file"
    type="file"
    accept=".csv,.xlsx,.xml,.json,.archimate,.zip,.qea,.qeax"
    :disabled="busy"
    @change="read"
  />
  <p role="status">{{ status }}</p>
  <template v-if="comparison">
    <h3>{{ source }}</h3>
    <p>
      Check IDs before merging. Only selected records are added or updated.
      Existing views and records missing from the file stay in place. Type and
      endpoint conflicts require manual review.
    </p>
    <details>
      <summary>
        {{ comparison.missing.length }} current records absent from file
      </summary>
      <p v-for="e in comparison.missing.slice(0, 100)">
        {{ label(e) || e.id }}
      </p>
    </details>
    <div class="bar">
      {{ comparison.changes.length }} differences<button
        @click="
          selected = comparison.changes
            .filter((x) => x.command)
            .map((x) => x.id)
        "
      >
        Select applicable</button
      ><button @click="selected = []">Clear selection</button
      ><button
        class="primary"
        :disabled="!selected.length || selected.length > 5000"
        @click="merge"
      >
        Apply {{ selected.length }} changes
      </button>
    </div>
    <div class="grid-scroll">
      <table>
        <tbody>
          <tr
            v-for="x in comparison.changes.slice(offset, offset + 100)"
            :key="x.id"
          >
            <td>
              <input
                type="checkbox"
                v-model="selected"
                :value="x.id"
                :disabled="!x.command"
              />
            </td>
            <td>{{ x.id }}</td>
            <td>{{ x.description }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <div class="bar">
      <button :disabled="!offset" @click="offset -= 100">Previous</button
      ><button
        :disabled="offset + 100 >= comparison.changes.length"
        @click="offset += 100"
      >
        Next
      </button>
    </div>
  </template>
</template>
