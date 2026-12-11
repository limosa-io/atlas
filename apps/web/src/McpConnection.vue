<script setup lang="ts">
import { ref } from "vue";
import { Copy, X } from "lucide-vue-next";
const open = defineModel<boolean>({ required: true });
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
function dismiss() {
  open.value = false;
  try {
    localStorage.setItem("atlas:mcp-notice-dismissed", "true");
  } catch {
    /* Still dismiss when storage is unavailable. */
  }
  document.getElementById("mcp-server-button")?.focus();
}
</script>

<template>
  <section
    v-if="open"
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
    <button
      class="quiet icon-button mcp-dismiss"
      aria-label="Dismiss MCP message"
      @click="dismiss"
    >
      <X :size="18" />
    </button>
  </section>
</template>

<style scoped>
.mcp-connection {
  display: flex;
  align-items: center;
  gap: 24px;
  padding: 12px 20px;
  background: var(--notice);
  color: var(--ink);
  border-bottom: 1px solid var(--border);
}
.mcp-description {
  flex: 1;
  min-width: 0;
}
.mcp-description p {
  margin: 4px 0 0;
  font-size: 12px;
  line-height: 1.5;
  max-width: 72ch;
}
.mcp-address {
  flex: 0 1 440px;
  min-width: 0;
}
.mcp-address label {
  margin: 0 0 4px;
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
.mcp-dismiss {
  flex-shrink: 0;
  align-self: flex-start;
}
@media (max-width: 900px) {
  .mcp-connection {
    position: relative;
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
    padding: 12px 16px;
  }
  .mcp-description {
    padding-right: 36px;
  }
  .mcp-address {
    flex: auto;
  }
  .mcp-dismiss {
    position: absolute;
    top: 4px;
    right: 4px;
    min-height: 44px;
    min-width: 44px;
  }
  .mcp-copy-row button,
  .mcp-copy-row input {
    min-height: 44px;
  }
}
</style>
