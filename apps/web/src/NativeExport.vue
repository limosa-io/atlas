<script setup lang="ts">
import { ref, shallowRef, watch } from "vue";
import type { Model } from "../../../packages/core/src/model.js";
import type {
  NativeReview,
  NativeOptions,
} from "../../../packages/adapters/src/native-writer.js";
import { work } from "./processing-client";
import { nativeSource, retainedPackage } from "./native-source";
import { download } from "./local-files";
const props = defineProps<{ model: Model }>();
const emit = defineEmits<{ saved: [] }>();
const imported = props.model.source?.format === "bizzdesign";
const mode = ref<NativeOptions["mode"]>(imported ? "update" : "create"),
  embedded = ref(false),
  template = shallowRef<File>();
const original = shallowRef<{ data: Blob; extension: string }>();
const result = shallowRef<NativeReview>(),
  error = ref(""),
  ack = ref(false),
  busy = ref(false);
watch(
  [mode, embedded, template, () => props.model],
  async (_, __, cleanup) => {
    let current = true;
    cleanup(() => (current = false));
    result.value = undefined;
    original.value = undefined;
    error.value = "";
    ack.value = false;
    try {
      if (
        mode.value === "original" &&
        props.model.source?.localKey &&
        !props.model.source.xml
      ) {
        const data = await retainedPackage(props.model.source.localKey);
        const header = await data.slice(0, 4096).text();
        if (current)
          original.value = {
            data,
            extension: /includeMetaModels=["']true/.test(header)
              ? ".xmam"
              : ".xma",
          };
        return;
      }
      const file = mode.value === "create" ? template.value : undefined;
      if (file && file.size > 128 * 1024 * 1024)
        throw Error("Choose a template up to 128 MB.");
      const options = {
        mode: mode.value,
        embedded: embedded.value,
        template: await file?.text(),
      };
      const model =
        options.mode === "create" && (!options.embedded || file)
          ? props.model
          : await nativeSource(props.model);
      if (!current) return;
      const r = await work({ type: "nativeExport", model, options });
      if (current) result.value = r;
    } catch (e) {
      if (current) error.value = (e as Error).message;
    }
  },
  { immediate: true },
);
async function save() {
  const r = result.value;
  if (!r || busy.value || (r.warnings.length && !ack.value)) return;
  busy.value = true;
  try {
    download(
      new Uint8Array(r.bytes),
      "application/xml",
      props.model.name + "-" + mode.value + r.extension,
    );
    emit("saved");
  } catch (e) {
    error.value = (e as Error).message;
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <label
    >Package action<select v-model="mode" :disabled="busy">
      <option value="update" v-if="imported">Update imported package</option>
      <option value="create">Create new package</option>
      <option value="original" v-if="imported">Original package</option>
    </select></label
  >
  <template v-if="mode === 'create'">
    <label
      >Metamodels<select v-model="embedded" :disabled="busy">
        <option :value="false">External (.xma)</option>
        <option :value="true">Embedded (.xmam)</option>
      </select></label
    >
    <label
      >Use Enterprise Studio template<input
        type="file"
        accept=".xma,.xmam,.xml"
        @change="template = ($event.target as HTMLInputElement).files?.[0]"
    /></label>
    <p v-if="embedded || template">
      The package replaces the template model collection. Other storage units
      and embedded definitions are retained. Only share content you may
      redistribute.
    </p>
  </template>
  <p v-if="error" role="alert">{{ error }}</p>
  <template v-if="original">
    <p>
      Exact source bytes, including all models and resources. Atlas edits are
      excluded.
    </p>
    <button
      class="primary"
      @click="
        download(
          original.data,
          'application/xml',
          model.name + '-original' + original.extension,
        );
        emit('saved');
      "
    >
      Save package {{ original.extension }}
    </button>
  </template>
  <template v-else-if="result">
    <strong>{{ result.profile }} · {{ result.extension }}</strong>
    <p v-if="mode === 'original'">
      Exact source bytes, including all models and resources. Atlas edits are
      excluded.
    </p>
    <template v-else>
      <p>
        {{ result.models.join(", ") }} · {{ result.diagrams }} selected
        diagrams.
        {{ result.extension === ".xmam" ? "Embedded" : "External" }} metamodels.
      </p>
      <p>
        {{ result.created }} created · {{ result.changed }} changed ·
        {{ result.removed }} removed · {{ result.preserved }} preserved records
      </p>
      <p v-for="warning in result.warnings">{{ warning }}</p>
      <label class="check-label" v-if="result.warnings.length"
        ><input type="checkbox" v-model="ack" />I accept the listed conversion
        risks and omissions.</label
      >
    </template>
    <button
      class="primary"
      :disabled="busy || (!!result.warnings.length && !ack)"
      @click="save"
    >
      Save package {{ result.extension }}
    </button>
  </template>
  <p v-else-if="!error" role="status">
    Checking the package and its references…
  </p>
</template>
