<script setup lang="ts">
import type {DocumentPart} from "../../../packages/core/src/document-tree.js";
import { computed, ref } from "vue";
import { uid } from "../../../packages/core/src/model";
import { append, children, setText } from "../../../packages/core/src/document-diagram";
import type { useDocument } from "./use-document";
const props = defineProps<{
  editor: ReturnType<typeof useDocument>;
}>();
const { change, xml, store } = props.editor;
defineEmits<{ back: [] }>();
const active = computed(() => store.bpmnPage);
const decision = computed(() => xml.value?.elements.get(active.value));
const table = computed(() => decision.value && children(decision.value, "decisionTable")[0]);
const literal = computed(() => decision.value && children(decision.value, "literalExpression")[0]);
const policy = ref(false);
const policies = ["Unique", "First", "Any", "Priority", "Collect", "Rule order", "Output order"];
const value = (e: Event) => (e.target as HTMLInputElement).value;
function editTable(edit: (t: DocumentPart) => void) {
  const id = active.value;
  void change((d) => edit(children(d.elements.get(id)!, "decisionTable")[0]));
}
function addRule(t: DocumentPart) {
  const rule = append(t, "rule", { id: uid() });
  for (const col of columns(t)) {
    const type = col.localName;
    setText(append(rule, type + "Entry", { id: uid() }), "text", type === "input" ? "-" : '""');
  }
}
function columns(t: DocumentPart) {
  return [...children(t, "input"), ...children(t, "output")];
}
function entries(r: DocumentPart) {
  return [...children(r, "inputEntry"), ...children(r, "outputEntry")];
}
function addColumn(type: string) {
  editTable((t) => {
    const col = append(t, type, { id: uid(), label: type });
    if (type === "input")
      setText(append(col, "inputExpression", { id: uid(), typeRef: "string" }), "text", "input");
    t.insertBefore(
      col,
      (type === "input" && children(t, "output")[0]) || children(t, "rule")[0] || null,
    );
    for (const r of children(t, "rule")) {
      const cell = append(r, type + "Entry", { id: uid() });
      setText(cell, "text", type === "input" ? "-" : '""');
      if (type === "input") r.insertBefore(cell, children(r, "outputEntry")[0] ?? null);
    }
  });
}
</script>
<template>
  <div class="logic">
    <header>
      <button @click="$emit('back')">View DRD</button>
      <template v-if="table">
        <button @click="policy = !policy">
          {{ policies.find((p) => p.toUpperCase() === (table?.getAttribute("hitPolicy") || "UNIQUE")) }}
        </button>
        <template v-if="policy"
          ><button
            v-for="p in policies"
            :key="p"
            @click="
              editTable((t) => t.setAttribute('hitPolicy', p.toUpperCase()));
              policy = false;
            "
          >
            {{ p }}
          </button></template
        >
        <button @click="editTable(addRule)">Add rule</button>
        <button @click="addColumn('input')">Add input</button>
        <button @click="addColumn('output')">Add output</button>
      </template>
    </header>
    <table v-if="table">
      <thead>
        <tr>
          <th v-for="(col, i) in columns(table)" :key="i">
            {{ col.localName }}
            <input
              aria-label="Column label"
              :value="col.getAttribute('label') || ''"
              @change="editTable((t) => columns(t)[i].setAttribute('label', value($event)))"
            />
            <input
              v-if="col.localName === 'input'"
              aria-label="Input expression"
              :value="children(col, 'inputExpression')[0]?.textContent"
              @change="
                editTable((t) =>
                  setText(children(columns(t)[i], 'inputExpression')[0], 'text', value($event)),
                )
              "
            />
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="(r, i) in children(table, 'rule')" :key="i">
          <td v-for="(cell, j) in entries(r)" :key="j">
            <input
              :aria-label="'Rule ' + (i + 1) + ' column ' + (j + 1)"
              :value="cell.textContent"
              @change="
                editTable((t) => setText(entries(children(t, 'rule')[i])[j], 'text', value($event)))
              "
            />
          </td>
          <td>
            <button @click="editTable((t) => children(t, 'rule')[i].remove())">Remove rule</button>
          </td>
        </tr>
      </tbody>
    </table>
    <label v-else-if="literal"
      >Literal expression<textarea
        rows="8"
        :value="literal.textContent"
        @change="
          change((d) =>
            setText(children(d.elements.get(active)!, 'literalExpression')[0], 'text', value($event)),
          )
        "
      />
    </label>
    <p v-else>Decision logic is preserved in XML only.</p>
  </div>
</template>
<style scoped>
header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px;
  flex-wrap: wrap;
}
.logic {
  display: flex;
  flex-direction: column;
  flex: 1;
  overflow: auto;
  min-height: 0;
  color-scheme: light;
  background: white;
  color: #1f2937;
}
table {
  margin: 12px;
  border-collapse: collapse;
}
th,
td {
  border: 1px solid #d5deea;
  padding: 6px;
}
th {
  background: #edf5fd;
}
input {
  min-width: 100px;
}
.logic :deep(button) {
  min-height: 0;
}
</style>
