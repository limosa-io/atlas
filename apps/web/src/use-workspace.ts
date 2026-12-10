import { ref, type Ref } from "vue";
import type { ProjectSnapshot } from "../../../packages/core/src/project.js";
import type { Session } from "./cloud-sync";
import type { useEditor } from "./store";
interface ProjectSummary {
  id: string;
  name: string;
  revision: number;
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
  const email = ref("");
  const projects = ref<ProjectSummary[]>([]),
    grants = ref<GrantSummary[]>([]);
  const consent = ref<Consent>(),
    consentProjects = ref<string[]>([]);
  async function signIn(provider: string, link = false) {
    await safely(async () => {
      const result = await store.api<{ redirect: string }>(
        `/api/auth/${provider}?format=json${link ? "&link=true" : ""}`,
      );
      location.assign(result.redirect);
    });
  }
  async function cloudDialog() {
    await safely(async () => {
      store.session = await store.api<Session>("/api/session");
      if (store.session.email) {
        projects.value = (
          await store.api<{ projects: ProjectSummary[] }>("/api/projects")
        ).projects;
        grants.value = await store.api<GrantSummary[]>("/api/grants");
      }
      modal.value = "cloud";
    });
  }
  async function openCloud(id: string) {
    await safely(async () => {
      if (store.dirty) await store.persist();
      const p = await store.api<ProjectSnapshot>(`/api/projects/${id}`);
      store.replace(p.model, { id: p.id, revision: p.revision });
      modal.value = "";
    });
  }

  async function loadConsent(query: string) {
    await safely(async () => {
      const request: Record<string, string> = JSON.parse(query);
      consent.value = {
        ...(await store.api<Omit<Consent, "request">>(
          "/api/oauth/consent?" + new URLSearchParams(request),
        )),
        request,
      };
      modal.value = "consent";
    });
  }
  return {
    email,
    projects,
    grants,
    consent,
    consentProjects,
    signIn,
    cloudDialog,
    openCloud,
    loadConsent,
  };
}
