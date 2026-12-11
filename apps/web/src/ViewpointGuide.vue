<script setup lang="ts">
import { computed, ref } from "vue";
import {
  viewpoints,
  starterPattern,
} from "../../../packages/core/src/viewpoints.js";
import {
  humanize,
  type Model,
  type View,
} from "../../../packages/core/src/model.js";
import type { Command } from "../../../packages/core/src/commands.js";
import { relationshipDescriptions } from "../../../packages/core/src/relationships.js";
const props = defineProps<{ model: Model; view: View }>();
const emit = defineEmits<{ change: [commands: Command[]] }>();
const selected = computed(() =>
  viewpoints.find((p) => p.name === props.view.viewpoint),
);
const error = ref("");
function insert() {
  try {
    error.value = "";
    emit(
      "change",
      starterPattern(
        JSON.parse(JSON.stringify(props.model)),
        JSON.parse(JSON.stringify(props.view)),
        props.view.viewpoint,
      ),
    );
  } catch (e) {
    error.value = (e as Error).message;
  }
}
</script>
<template>
  <div class="viewpoint-guide">
    <template v-if="selected">
      <p>
        <strong>For {{ selected.audience.toLowerCase() }}</strong>
      </p>
      <p>{{ selected.purpose }}</p>
      <details>
        <summary>Concepts and relationships</summary>
        <p>{{ selected.types.map(humanize).join(", ") }}</p>
        <dl>
          <template v-for="r in selected.relationships" :key="r"
            ><dt>{{ r }}</dt>
            <dd>{{ relationshipDescriptions[r] }}</dd></template
          >
        </dl>
      </details>
      <p class="muted">
        Starting pattern:
        {{ selected.pattern.types.map(humanize).join(" → ") }}.
      </p>
      <button type="button" @click="insert">Insert starting pattern</button>
      <p class="muted">
        Adds new concepts below existing content. One undo removes the pattern.
      </p>
    </template>
    <p v-else>
      Choose a named profile for guidance, or keep your custom viewpoint.
    </p>
    <p class="muted">
      Editor guidance; these profiles are not exhaustive standard viewpoint
      definitions. Guidance never removes model content.
    </p>
    <p v-if="error" role="alert">{{ error }}</p>
  </div>
</template>
