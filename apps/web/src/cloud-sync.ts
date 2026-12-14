import type { Ref } from "vue";
import type { Model } from "../../../packages/core/src/model.js";
import type {
  ProjectLocation,
  ProjectSnapshot,
} from "../../../packages/core/src/project.js";
import { apiClient, ApiError } from "./api-client";
import { projectEvents } from "./project-events";
import { plain } from "./snapshot";
export interface Session {
  email: string | null;
  csrf?: string;
}
interface CloudState {
  model: Ref<Model>;
  cloud: Ref<ProjectLocation | null>;
  dirty: Ref<boolean>;
  conflict: Ref<boolean>;
  session: Ref<Session>;
  error: Ref<string>;
  status: Ref<string>;
}
export function cloudSync(
  state: CloudState,
  hooks: {
    generation: () => number;
    workspaceEpoch: () => number;
    editing?: () => boolean;
    persist: () => Promise<void>;
    replace: (model: Model, location: ProjectLocation) => void;
  },
) {
  const { model, cloud, dirty, conflict, session, error, status } = state;
  const { generation, workspaceEpoch, persist, replace } = hooks;
  const request = apiClient(() => session.value.csrf);
  async function api<T = unknown>(
    path: string,
    options?: RequestInit,
  ): Promise<T> {
    const epoch = workspaceEpoch();
    try {
      return await request<T>(path, options);
    } catch (error) {
      if (
        epoch === workspaceEpoch() &&
        error instanceof ApiError &&
        error.status === 409 &&
        path === `/api/projects/${cloud.value?.id}`
      ) {
        conflict.value = true;
        void persist();
      }
      throw error;
    }
  }
  let saving: Promise<void> | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const events = projectEvents(cloud, session, refreshRemote, conflict);
  async function saveCloud(asCopy = false) {
    while (saving) {
      const epoch = workspaceEpoch();
      await saving;
      if (
        epoch !== workspaceEpoch() ||
        (!dirty.value && !asCopy && cloud.value)
      )
        return;
    }
    cancelScheduled();
    saving = writeCloud(asCopy).finally(() => {
      saving = undefined;
    });
    await saving;
  }
  async function writeCloud(asCopy: boolean) {
    const epoch = workspaceEpoch();
    try {
      if (!session.value.email) throw Error("Sign in before saving to cloud.");
      if (conflict.value && !asCopy)
        throw Error(
          "A newer cloud revision exists. Reload it or save your work as a copy.",
        );

      status.value = "Saving to cloud…";
      const current = generation();
      const originalId = model.value.id;
      const target = asCopy ? null : cloud.value;
      const p = await api<ProjectSnapshot>(
        target ? `/api/projects/${target.id}` : "/api/projects",
        {
          method: target ? "PUT" : "POST",
          body: JSON.stringify({
            model: plain(model.value),
            expectedRevision: target?.revision,
          }),
        },
      );
      if (epoch !== workspaceEpoch() || originalId !== model.value.id) return;
      cloud.value = { id: p.id, revision: p.revision };
      conflict.value = false;
      if (generation() === current) dirty.value = false;
      status.value = dirty.value
        ? "Saved locally · cloud changes pending"
        : "Saved to cloud";
      await persist();
      if (epoch === workspaceEpoch() && dirty.value) schedule();
    } catch (e) {
      if (epoch !== workspaceEpoch()) return;
      error.value = (e as Error).message;
      status.value = "Cloud save failed";
    }
  }
  function paused() {
    return (
      saving ||
      conflict.value ||
      hooks.editing?.() ||
      (typeof document !== "undefined" &&
        document.activeElement?.matches(
          "input, textarea, [contenteditable=true]",
        ))
    );
  }
  async function refreshRemote() {
    if (!cloud.value || !session.value.email || paused()) return;
    try {
      const id = cloud.value.id;
      const epoch = workspaceEpoch();
      const p = await api<ProjectSnapshot>(`/api/projects/${id}`);
      if (
        epoch !== workspaceEpoch() ||
        !session.value.email ||
        paused() ||
        cloud.value?.id !== id
      )
        return;
      if (p.revision > cloud.value.revision) {
        if (dirty.value) {
          cancelScheduled();
          conflict.value = true;
          error.value =
            "Another client changed this project. Reload the cloud revision or save your changes as a copy.";
          await persist();
        } else replace(p.model, { id: p.id, revision: p.revision });
      }
    } catch {}
  }

  function cancelScheduled() {
    clearTimeout(timer);
  }
  function schedule() {
    cancelScheduled();
    if (session.value.email && cloud.value && !conflict.value)
      timer = setTimeout(() => void saveCloud(), 1200);
  }
  function dispose() {
    cancelScheduled();
    events.dispose();
  }
  return {
    api,
    saveCloud,
    refreshRemote,
    schedule,
    cancelScheduled,
    start: events.start,
    presence: events.presence,
    dispose,
  };
}
