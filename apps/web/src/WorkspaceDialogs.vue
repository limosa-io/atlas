<script setup lang="ts">
import { toRefs, type UnwrapRef } from "vue";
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

  <template v-if="modal === 'cloud'"
    ><h2>
      {{ store.session.email ? "Cloud projects" : "Sign in for cloud storage" }}
    </h2>
    <template v-if="!store.session.email"
      ><p>
        Keep editing local files without an account. Sign in to save projects
        online and connect an MCP assistant.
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
      <button @click="modal = ''">Cancel sign-in</button></template
    ><template v-else
      ><p>Signed in as {{ store.session.email }}</p>
      <button
        class="primary"
        @click="
          store.saveCloud();
          modal = '';
        "
      >
        Save current model to cloud</button
      ><button
        v-for="p in projects"
        :key="p.id"
        class="report-row"
        @click="openCloud(p.id)"
      >
        {{ p.name }} <span>Revision {{ p.revision }}</span>
      </button>
      <h3>Connected assistants</h3>
      <p v-if="!grants.length">No active MCP grants.</p>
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
      <h3>Account</h3>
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
      <button
        @click="
          safely(async () => {
            await store.api('/api/logout', { method: 'POST' });
            store.session = { email: null };
            store.cloud = null;
            await store.persist();
            modal = '';
          })
        "
      >
        Sign out</button
      ><template v-if="store.cloud"
        ><button
          @click="
            store.replace({ ...plain(store.model), id: uid() });
            modal = '';
          "
        >
          Keep a local copy</button
        ><button class="danger" @click="modal = 'delete-cloud'">
          Delete cloud project…
        </button></template
      ></template
    ></template
  >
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
