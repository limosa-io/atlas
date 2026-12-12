import { ref, type Ref } from "vue";
import type { ProjectSnapshot } from "../../../packages/core/src/project.js";
import type { Session } from "./cloud-sync";
import type { useEditor } from "./store";
interface ProjectSummary {
  id: string;
  name: string;
  revision: number;
  updated: number;
}
interface GrantSummary {
  id: string;
  name: string;
  scope: string;
}
interface Consent {
  clientName: string;
  scope: string;
  projects: ProjectSummary[];
  request: Record<string, string>;
}
export function useWorkspace(
  store: ReturnType<typeof useEditor>,
  modal: Ref<string>,
  safely: (action: () => unknown) => Promise<void>,
) {
  const location = window.location;
  let navigationEpoch = 0;
  const email = ref("");
  const loginMessage = ref("");
  const authorizing = ref(false);
  const authorizationRequest = ref<Record<string, string>>();
  const loginReturnTo = () =>
    authorizationRequest.value
      ? "/?authorize=" +
        encodeURIComponent(JSON.stringify(authorizationRequest.value))
      : "/?cloud=1";
  const projects = ref<ProjectSummary[]>([]),
    grants = ref<GrantSummary[]>([]);
  const consent = ref<Consent>(),
    consentProjects = ref<string[]>([]);
  async function signIn(provider: string, link = false) {
    const epoch = ++navigationEpoch;
    await safely(async () => {
      const result = await store.api<{ redirect: string }>(
        `/api/auth/${provider}?format=json${link ? "&link=true" : ""}&returnTo=${encodeURIComponent(loginReturnTo())}`,
      );
      if (epoch === navigationEpoch) location.assign(result.redirect);
    });
  }
  const loadingCloud = ref(false);
  async function cloudDialog() {
    if (loadingCloud.value) return;
    modal.value = "cloud";
    loginMessage.value = "";
    projects.value = [];
    grants.value = [];
    loadingCloud.value = true;
    try {
      await safely(async () => {
        store.session = await store.api<Session>("/api/session");
        if (!store.session.email) return;
        if (store.cloud && store.dirty && !store.conflict)
          await store.saveCloud();
        const [list, access] = await Promise.allSettled([
          store.api<{ projects: ProjectSummary[] }>("/api/projects"),
          store.api<GrantSummary[]>("/api/grants"),
        ]);
        if (list.status === "fulfilled") projects.value = list.value.projects;
        if (access.status === "fulfilled") grants.value = access.value;
        if (list.status === "rejected" || access.status === "rejected")
          throw Error(
            "Some cloud data could not load. Reopen Cloud & account to retry.",
          );
      });
    } finally {
      loadingCloud.value = false;
    }
  }
  async function signOut() {
    await safely(async () => {
      if (store.cloud && store.dirty && !store.conflict)
        await store.saveCloud();
      await store.api("/api/logout", { method: "POST" });
      store.session = { email: null };
      await store.disconnectCloud();
      projects.value = [];
      grants.value = [];
      email.value = "";
      modal.value = "";
    });
  }
  async function openCloud(id: string) {
    await safely(async () => {
      if (id !== store.cloud?.id) await store.beforeSwitch();
      const p = await store.api<ProjectSnapshot>(`/api/projects/${id}`);
      store.replace(p.model, { id: p.id, revision: p.revision });
      modal.value = "";
    });
  }

  async function sendSignInLink() {
    await safely(async () => {
      loginMessage.value = (
        await store.api<{ message: string }>("/api/auth/magic", {
          method: "POST",
          body: JSON.stringify({
            email: email.value,
            returnTo: loginReturnTo(),
          }),
        })
      ).message;
    });
  }
  async function fetchConsent() {
    const request = authorizationRequest.value!;
    store.session = await store.api<Session>("/api/session");
    consent.value = {
      ...(await store.api<Omit<Consent, "request">>(
        "/api/oauth/consent?" + new URLSearchParams(request),
      )),
      request,
    };
  }
  async function loadConsent(query: string) {
    modal.value = "oauth-login";
    consent.value = undefined;
    consentProjects.value = [];
    await safely(async () => {
      authorizationRequest.value = JSON.parse(query);
      await fetchConsent();
      const authError = new URLSearchParams(location.search).get("authError");
      if (authError) store.error = authError;
    });
  }
  async function continueAuthorization() {
    const epoch = ++navigationEpoch;
    await safely(async () => {
      await fetchConsent();
      if (epoch !== navigationEpoch) return;
      consentProjects.value = [];
      if (store.session.email) modal.value = "consent";
      else modal.value = "oauth-login";
    });
  }
  async function cancelAuthorization() {
    if (authorizing.value) return;
    navigationEpoch++;
    if (!consent.value) {
      modal.value = "";
      authorizationRequest.value = undefined;
      window.history.replaceState(null, "", "/");
      return;
    }
    authorizing.value = true;
    await safely(async () => {
      const result = await store.api<{ redirect: string }>("/api/oauth/deny", {
        method: "POST",
        body: JSON.stringify({ request: consent.value!.request }),
      });
      location.assign(result.redirect);
    });
    authorizing.value = false;
  }
  async function authorizeSelected() {
    if (authorizing.value || !consent.value) return;
    authorizing.value = true;
    await safely(async () => {
      const result = await store.api<{ redirect: string }>(
        "/api/oauth/consent",
        {
          method: "POST",
          body: JSON.stringify({
            request: consent.value!.request,
            projects: consentProjects.value,
          }),
        },
      );
      location.assign(result.redirect);
    });
    authorizing.value = false;
  }

  return {
    email,
    loginMessage,
    authorizing,
    sendSignInLink,
    continueAuthorization,
    cancelAuthorization,
    authorizeSelected,
    projects,
    grants,
    consent,
    consentProjects,
    signIn,
    cloudDialog,
    loadingCloud,
    signOut,
    openCloud,
    loadConsent,
  };
}
