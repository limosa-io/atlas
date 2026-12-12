<script setup lang="ts">
import DesignLibrary from "./DesignLibrary.vue";
import AtlasBrand from "../../../packages/brand/AtlasBrand.vue";
import {
  ArrowLeft,
  LayoutGrid,
  Plug,
  UserRound,
  LogOut,
} from "lucide-vue-next";
import McpConnection from "./McpConnection.vue";
import { ref, toRefs, type UnwrapRef } from "vue";
import { type Model } from "../../../packages/core/src/model.js";
import { useEditor } from "./store";
import type { useWorkspace } from "./use-workspace";
defineEmits<{ import: []; export: [model: Model] }>();
const props = defineProps<{
  workspace: UnwrapRef<ReturnType<typeof useWorkspace>>;
  safely: (action: () => unknown) => Promise<void>;
}>();
const { email, grants, consent, consentProjects } = toRefs(props.workspace);
const {
  signIn,
  sendSignInLink,
  continueAuthorization,
  cancelAuthorization,
  authorizeSelected,
} = props.workspace;
const modal = defineModel<string>("modal", { required: true });
const notice = defineModel<string>("notice", { required: true });
const store = useEditor();
const section = ref("Projects");
</script>
<template>
  <template v-if="modal === 'oauth-login'">
    <h2>Sign in to connect{{ consent ? " " + consent.clientName : "" }}</h2>
    <p>
      Choose an account to continue. You will review project access before
      connecting this assistant.
    </p>
    <p v-if="store.session.email">Signed in as {{ store.session.email }}</p>
    <button
      v-if="store.session.email"
      class="primary"
      :disabled="!consent || workspace.authorizing"
      @click="continueAuthorization"
    >
      Continue as {{ store.session.email }}
    </button>
    <div class="provider-buttons">
      <button
        :disabled="!consent || workspace.authorizing"
        @click="signIn('microsoft')"
      >
        Continue with Microsoft
      </button>
      <button
        :disabled="!consent || workspace.authorizing"
        @click="signIn('google')"
      >
        Continue with Google
      </button>
      <button
        :disabled="!consent || workspace.authorizing"
        @click="signIn('github')"
      >
        Continue with GitHub
      </button>
    </div>
    <form @submit.prevent="sendSignInLink">
      <label
        >Email address<input
          v-model="email"
          type="email"
          required
          autocomplete="email"
          :disabled="!consent || workspace.authorizing"
      /></label>
      <button type="submit" :disabled="!consent || workspace.authorizing">
        Email a sign-in link
      </button>
    </form>
    <p v-if="workspace.loginMessage" role="status">
      {{ workspace.loginMessage }}
    </p>
    <button
      class="authorization-cancel"
      :disabled="workspace.authorizing"
      @click="cancelAuthorization"
    >
      Cancel sign-in
    </button>
  </template>

  <template v-if="modal === 'cloud'">
    <p v-if="workspace.loadingCloud && !store.session.email" role="status">
      Checking your account…
    </p>
    <div v-else-if="!store.session.email" class="cloud-panel">
      <h2>Sign in to Limosa Atlas</h2>
      <p>
        Save diagrams in the cloud to open them on other devices. Connect an
        assistant through MCP and choose which cloud projects it can access.
      </p>
      <p>
        New designs and imports save to your account after sign-in. Existing
        local projects stay on this device until you upload them.
      </p>
      <div class="provider-buttons">
        <a
          class="button"
          href="/api/auth/microsoft"
          @click.prevent="signIn('microsoft')"
          >Continue with Microsoft</a
        ><a
          class="button"
          href="/api/auth/google"
          @click.prevent="signIn('google')"
          >Continue with Google</a
        ><a
          class="button"
          href="/api/auth/github"
          @click.prevent="signIn('github')"
          >Continue with GitHub</a
        >
      </div>
      <form @submit.prevent="sendSignInLink">
        <label
          >Email address<input
            v-model="email"
            type="email"
            required
            autocomplete="email" /></label
        ><button type="submit" class="primary">Email a sign-in link</button>
      </form>
      <p v-if="workspace.loginMessage" role="status">
        {{ workspace.loginMessage }}
      </p>

      <details>
        <summary>MCP server setup</summary>
        <McpConnection />
      </details>
    </div>
    <div v-else class="account-page">
      <div class="mast">
        <AtlasBrand />
        <nav aria-label="Workspace">
          <button
            v-for="(icon, name) in {
              Projects: LayoutGrid,
              MCP: Plug,
              Account: UserRound,
            }"
            :key="name"
            :aria-pressed="section === name"
            @click="section = name"
          >
            <component :is="icon" :size="17" />{{ name }}
          </button>
        </nav>
        <span>{{ store.session.email }}</span>
        <button class="quiet" @click="workspace.signOut">
          <LogOut :size="16" />Sign out
        </button>
      </div>
      <div class="page-content" :class="{ settings: section !== 'Projects' }">
        <button class="quiet back" @click="modal = ''">
          <ArrowLeft :size="16" />Back to editor
        </button>
        <p v-if="store.error" role="alert" class="danger">
          {{ store.error }}
          <button @click="workspace.cloudDialog">Retry</button>
        </p>
        <DesignLibrary
          v-if="section === 'Projects'"
          v-model:modal="modal"
          :workspace="workspace"
          :safely="safely"
          @import="$emit('import')"
          @export="$emit('export', $event)"
        />
        <template v-else-if="section === 'MCP'">
          <h2>MCP connections</h2>
          <McpConnection />
          <h3>Connected assistants</h3>
          <p v-if="!grants.length && !store.error">No assistants connected.</p>
          <div v-for="g in grants" :key="g.id" class="report-row">
            {{ g.name }} · {{ g.scope
            }}<button
              @click="
                safely(async () => {
                  await store.api('/api/grants/' + g.id, {
                    method: 'DELETE',
                  });
                  grants = grants.filter((x) => x.id !== g.id);
                })
              "
            >
              Revoke
            </button>
          </div>
        </template>
        <template v-else>
          <h2>Account</h2>
          <p>{{ store.session.email }}</p>
          <h3>Sign-in methods</h3>
          <p>Link another way to sign in to this account.</p>
          <div class="provider-buttons">
            <a
              href="/api/auth/google?link=true"
              @click.prevent="signIn('google', true)"
              >Link Google</a
            ><a
              href="/api/auth/microsoft?link=true"
              @click.prevent="signIn('microsoft', true)"
              >Link Microsoft</a
            ><a
              href="/api/auth/github?link=true"
              @click.prevent="signIn('github', true)"
              >Link GitHub</a
            >
          </div>

          <p>
            Signing out keeps the current model on this device and stops syncing
            it. To remove an assistant’s access, open MCP and choose Revoke.
          </p>
        </template>
      </div>
    </div>
  </template>
  <template v-if="modal === 'consent' && consent"
    ><h2>Authorize {{ consent.clientName }}</h2>
    <p>Requested access: {{ consent.scope }}</p>
    <p>Select the cloud projects this assistant can access.</p>
    <label class="check-label" v-for="p in consent.projects" :key="p.id"
      ><input type="checkbox" :value="p.id" v-model="consentProjects" />{{
        p.name
      }}</label
    >
    <p v-if="!consent.projects.length">
      No cloud projects are available. Cancel to save a project to the cloud
      first.
      <span v-if="consent.scope.split(' ').includes('projects:create')"
        >You can also authorize this assistant to create new projects.</span
      >
    </p>
    <div class="authorization-actions">
      <button
        class="primary"
        :disabled="workspace.authorizing"
        @click="authorizeSelected"
      >
        Authorize selected access
      </button>
      <button :disabled="workspace.authorizing" @click="modal = 'oauth-login'">
        Choose another account
      </button>
      <button :disabled="workspace.authorizing" @click="cancelAuthorization">
        Cancel connection
      </button>
    </div></template
  >
</template>

<style scoped>
.authorization-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 16px;
}
.authorization-cancel {
  margin-top: 12px;
}
</style>

<style scoped>
.cloud-panel {
  overflow-wrap: anywhere;
  line-height: 1.5;
  font-size: 13px;
}
summary {
  cursor: pointer;
  color: var(--active-ink);
  font-weight: 600;
  padding: 12px 0;
}
details {
  margin-top: 16px;
  border-top: 1px solid var(--border);
}
.cloud-panel .provider-buttons {
  display: grid;
  gap: 8px;
}
.cloud-panel .provider-buttons a {
  justify-content: center;
  min-height: 40px;
}
.cloud-panel form button {
  width: 100%;
}
</style>
<style>
.modal-overlay.fullscreen {
  padding: 0;
  background: var(--background);
}
.fullscreen .dialog {
  max-width: none;
  max-height: none;
  height: 100%;
  padding: 0;
  background: var(--background);
  border-radius: 0;
  animation: none;
}
</style>
<style scoped>
.account-page {
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.mast,
nav {
  display: flex;
  align-items: center;
}
.mast {
  padding: 0 max(4vw, 16px);
  min-height: 74px;
  gap: 18px;
  background: var(--panel);
  border-bottom: 1px solid var(--border);
}
.mast span {
  margin-left: auto;
  color: var(--muted);
  font-size: 13px;
}
.mast button {
  flex-shrink: 0;
}
nav {
  gap: 4px;
  margin-left: 24px;
}
nav button {
  background: transparent;
  border-color: transparent;
  font-weight: 550;
}
nav button[aria-pressed="true"] {
  background: var(--active);
  color: var(--active-ink);
}
.page-content {
  max-width: 1344px;
  padding: 24px 4vw 56px;
  margin: auto;
}
.back {
  color: var(--muted);
  margin-left: -10px;
}
.page-content p.danger {
  color: var(--danger);
}
.settings {
  max-width: 820px;
}
.settings h2 {
  margin: 24px 0;
}
.settings h3 {
  margin-top: 32px;
  font-size: 18px;
}
.settings .provider-buttons a {
  color: var(--accent);
}
@media (max-width: 850px) {
  .mast {
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 14px;
  }
  nav {
    order: 4;
    flex-basis: 100%;
    margin: 0;
  }
  nav button {
    flex: 1;
    padding: 6px;
  }
  .page-content {
    padding-top: 12px;
  }
}
</style>
