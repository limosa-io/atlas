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
const { signIn, openCloud } = props.workspace;
const modal = defineModel<string>("modal", { required: true });
const notice = defineModel<string>("notice", { required: true });
const location = window.location;
const store = useEditor();
</script>
<template>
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
        >
      </div>
      <form
        @submit.prevent="
          safely(async () => {
            notice = (
              await store.api<{ message: string }>('/api/auth/magic', {
                method: 'POST',
                body: JSON.stringify({ email }),
              })
            ).message;
            modal = '';
          })
        "
      >
        <label
          >Email address<input
            v-model="email"
            type="email"
            required
            autocomplete="email" /></label
        ><button type="submit" class="primary">Email a sign-in link</button>
      </form></template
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
    ><button
      class="primary"
      @click="
        safely(async () => {
          const r = await store.api<{ redirect: string }>(
            '/api/oauth/consent',
            {
              method: 'POST',
              body: JSON.stringify({
                request: consent!.request,
                projects: consentProjects,
              }),
            },
          );
          location.assign(r.redirect);
        })
      "
    >
      Authorize selected access
    </button></template
  >
</template>
