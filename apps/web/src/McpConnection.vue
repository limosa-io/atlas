<script setup lang="ts">
import { ref } from "vue";
import { Copy } from "lucide-vue-next";

const url = new URL("/mcp", window.location.origin).href;
const field = ref<HTMLInputElement>();
const feedback = ref("");
async function copyUrl() {
  try {
    await navigator.clipboard.writeText(url);
    feedback.value = "Server URL copied.";
  } catch {
    field.value?.focus();
    field.value?.select();
    feedback.value = "Copy the selected URL manually.";
  }
}
</script>

<template>
  <section
    id="mcp-connection"
    class="mcp-connection"
    aria-label="Connect an assistant with MCP"
  >
    <div class="mcp-description">
      <strong>Connect an assistant with MCP</strong>
      <p>
        Add this server URL to your assistant using Streamable HTTP and OAuth.
        Sign in and choose which cloud projects it can access. Local files stay
        on this device.
      </p>
    </div>
    <div class="mcp-address">
      <label for="mcp-server-url">MCP server URL</label>
      <div class="mcp-copy-row">
        <input
          id="mcp-server-url"
          ref="field"
          :value="url"
          readonly
          @focus="($event.target as HTMLInputElement).select()"
        />
        <button @click="copyUrl"><Copy :size="16" />Copy URL</button>
      </div>
      <span v-if="feedback" role="status">{{ feedback }}</span>
    </div>
  </section>
</template>

<style scoped>
.mcp-connection {
  margin: 18px 0;
}
.mcp-description p {
  line-height: 1.5;
}
.mcp-copy-row {
  display: flex;
  gap: 8px;
}
.mcp-copy-row input {
  flex: 1;
  min-width: 0;
  font-family: ui-monospace, monospace;
  font-size: 12px;
}
.mcp-copy-row button {
  flex-shrink: 0;
}
.mcp-address [role="status"] {
  display: block;
  margin-top: 4px;
  font-size: 12px;
}
.mcp-copy-row button,
.mcp-copy-row input {
  min-height: 44px;
}
</style>
