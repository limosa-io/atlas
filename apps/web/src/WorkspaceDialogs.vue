<script setup lang="ts">
import McpConnection from "./McpConnection.vue";
import { ref, toRefs, type UnwrapRef } from "vue";
import { uid } from "../../../packages/core/src/model.js";
import { plain, useEditor } from "./store";
import type { useWorkspace } from "./use-workspace";
const props = defineProps<{
  workspace: UnwrapRef<ReturnType<typeof useWorkspace>>;
  safely: (action: () => unknown) => Promise<void>;
}>();
const { email, projects, grants, consent, consentProjects } = toRefs(
  props.workspace,
);
const {
  signIn,
  openCloud,
  sendSignInLink,
  continueAuthorization,
  cancelAuthorization,
  authorizeSelected,
} = props.workspace;
const modal = defineModel<string>("modal", { required: true });
const notice = defineModel<string>("notice", { required: true });
const store = useEditor();
const section = ref("Projects");
const saving = ref(false);
async function upload() {
  saving.value = true;
  try {
    await store.saveCloud();
    if (store.cloud && modal.value === "cloud") modal.value = "";
  } finally {
    saving.value = false;
  }
}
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
    <p v-if="workspace.loadingCloud" role="status">Checking your account…</p>
    <div v-else-if="!store.session.email" class="cloud-panel">
      <h2>Sign in to Limosa Atlas</h2>
      <p>
        Save diagrams in the cloud to open them on other devices. Connect an
        assistant through MCP and choose which cloud projects it can access.
      </p>
      <p>
        You can keep editing locally without an account. Signing in won’t upload
        your work.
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
    <div v-else class="cloud-panel">
      <h2>Cloud &amp; account</h2>
      <div class="identity">
        <span
          >Signed in as <strong>{{ store.session.email }}</strong></span
        >
        <button :disabled="saving" @click="workspace.signOut">Sign out</button>
      </div>
      <div class="sections">
        <button
          v-for="name in ['Projects', 'MCP', 'Account']"
          :key="name"
          :aria-pressed="section === name"
          @click="section = name"
        >
          {{ name }}
        </button>
      </div>
      <template v-if="section === 'Projects'">
        <h3>{{ store.model.name }}</h3>
        <template v-if="!store.cloud">
          <p>
            This project is on this device. Save it to the cloud once and future
            edits will sync automatically.
          </p>
          <button class="primary" :disabled="saving" @click="upload">
            {{ saving ? "Saving…" : "Save to cloud" }}
          </button>
        </template>
        <template v-else>
          <p>Cloud revision {{ store.cloud.revision }} · {{ store.status }}</p>
          <details>
            <summary>Manage current project</summary>
            <button
              @click="
                store.replace({ ...plain(store.model), id: uid() });
                modal = '';
              "
            >
              Keep a local copy
            </button>
            <button class="danger" @click="modal = 'delete-cloud'">
              Delete cloud project…
            </button>
          </details>
        </template>
        <h3>Cloud projects</h3>
        <p v-if="!projects.length && !store.error">
          No projects saved in the cloud yet.
        </p>
        <button
          v-for="p in projects"
          :key="p.id"
          class="report-row"
          :disabled="saving || p.id === store.cloud?.id"
          @click="openCloud(p.id)"
        >
          {{ p.name }}
          <span>{{
            p.id === store.cloud?.id ? "Open" : "Revision " + p.revision
          }}</span>
        </button>
      </template>
      <template v-else-if="section === 'MCP'">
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
  </template>
  <template v-if="modal === 'delete-cloud'"
    ><h2>Delete cloud project?</h2>
    <p>
      The browser-local copy will remain. Connected assistants will lose access
      to this project.
    </p>
    <button
      class="danger"
      @click="
        safely(async () => {
          await store.api('/api/projects/' + store.cloud!.id, {
            method: 'DELETE',
            body: JSON.stringify({
              expectedRevision: store.cloud!.revision,
            }),
          });
          store.cloud = null;
          await store.persist();
          modal = '';
        })
      "
    >
      Delete cloud project
    </button></template
  >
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
.identity,
.sections {
  display: flex;
  align-items: center;
  gap: 12px;
  justify-content: space-between;
}
.identity button {
  flex-shrink: 0;
}
.sections {
  margin: 20px 0;
  border-bottom: 1px solid var(--border);
  gap: 0;
}
.sections button {
  flex: 1;
  border: 0;
  border-bottom: 2px solid transparent;
  border-radius: 0;
  min-height: 42px;
}
.sections button[aria-pressed="true"] {
  border-color: var(--accent);
  color: var(--active-ink);
  background: var(--notice);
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
