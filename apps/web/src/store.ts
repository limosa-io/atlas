import { defineStore } from "pinia";
import { computed, onScopeDispose, ref, watch } from "vue";
import {
  History,
  applyCommands,
  type Command,
} from "../../../packages/core/src/commands.js";
import { modelSchema, type Model } from "../../../packages/core/src/model.js";
import { sampleModel } from "../../../packages/core/src/sample.js";
import { cloudSync } from "./cloud-sync";
import { localProjects } from "./local-projects";
import { disposeProcessing } from "./processing-client";
import { cancelRouting, routeInWorker } from "./routing-client";
import { plain } from "./snapshot";
export { work } from "./processing-client";
export { plain } from "./snapshot";
export const useEditor = defineStore("editor", () => {
  const history = new History(sampleModel());
  const model = ref<Model>(history.model);
  const viewId = ref(model.value.views[0].id);
  const selected = ref<string[]>([]);
  const status = ref("Loading local recovery…");
  const error = ref("");
  const dirty = ref(false);
  const routingBusy = ref(false);
  const cloud = ref<{ id: string; revision: number } | null>(null);
  const conflict = ref(false);
  const session = ref<{ email: string | null; csrf?: string }>({ email: null });
  const historyTick = ref(0);
  const view = computed(
    () =>
      model.value.views.find((v) => v.id === viewId.value) ??
      model.value.views[0],
  );
  const canUndo = computed(() => {
    historyTick.value;
    return history.canUndo;
  });
  const canRedo = computed(() => {
    historyTick.value;
    return history.canRedo;
  });
  let saveTimer: ReturnType<typeof setTimeout>;
  const local = localProjects();
  let workspaceEpoch = 0;
  let disposed = false;
  let generation = 0;
  let persistence = Promise.resolve();
  async function persist(strict = false) {
    let failed = false;
    const snapshot = plain({
      model: model.value,
      cloud: cloud.value,
      dirty: dirty.value,
      conflict: conflict.value,
      viewId: viewId.value,
    });
    persistence = persistence.then(async () => {
      try {
        await local.save(snapshot);
        if (!error.value)
          status.value = cloud.value
            ? dirty.value
              ? "Saved locally · cloud changes pending"
              : "Saved to cloud"
            : "Saved on this device";
      } catch {
        failed = true;
        error.value =
          "Local recovery could not be saved. Export a file before closing this tab.";
        status.value = "Local save failed";
      }
    });
    await persistence;
    if (strict && failed) throw new Error("Save failed. Export your current model before opening an example.");
  }
  function changed() {
    generation++;
    dirty.value = true;
    historyTick.value++;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => void persist(), 250);
    sync.schedule();
  }
  const sync = cloudSync(
    { model, cloud, dirty, conflict, session, error, status },
    {
      generation: () => generation,
      workspaceEpoch: () => workspaceEpoch,
      persist,
      replace,
    },
  );
  const { api, saveCloud, refreshRemote } = sync;
  onScopeDispose(() => {
    disposed = true;
    generation++;
    workspaceEpoch++;
    editEpoch++;
    clearTimeout(saveTimer);
    sync.dispose();
    cancelRouting();
    disposeProcessing();
    void persistence.finally(() => local.close());
  });
  let editQueue = Promise.resolve();
  let editEpoch = 0;
  function apply(commands: Command[]) {
    const snapshot = plain(commands);
    const epoch = editEpoch;
    const run = editQueue.then(() => {
      if (epoch !== editEpoch) return;
      return performApply(snapshot);
    });
    editQueue = run.catch(() => {});
    return run;
  }
  async function performApply(commands: Command[]) {
    try {
      const revision = generation;
      const draft = applyCommands(plain(model.value), plain(commands));
      status.value = "Routing connections…";
      routingBusy.value = true;
      const routed = await routeInWorker(draft);
      if (revision !== generation)
        throw Error("The model changed while routing. Retry the edit.");
      // A geometry change and its accepted paths are one history operation.
      model.value = history.apply([
        ...plain(commands),
        ...routed.views.map((view) => ({ type: "putView" as const, view })),
      ]);
      status.value = "Changes applied";
      changed();
    } catch (e) {
      error.value = (e as Error).message;
      throw e;
    } finally {
      routingBusy.value = false;
    }
  }
  function cancelPendingRouting() {
    editEpoch++;
    generation++;
    cancelRouting();
    routingBusy.value = false;
    status.value = "Routing cancelled; previous model retained.";
  }
  watch(viewId, () => {
    if (routingBusy.value) cancelPendingRouting();
  });
  function undo() {
    editQueue = editQueue.then(() => {
      model.value = history.undo();
      changed();
    });
    return editQueue;
  }
  function redo() {
    editQueue = editQueue.then(() => {
      model.value = history.redo();
      changed();
    });
    return editQueue;
  }
  function replace(
    m: Model,
    location: { id: string; revision: number } | null = null,
  ) {
    editEpoch++;
    cancelRouting();
    void persist();
    generation++;
    workspaceEpoch++;
    sync.cancelScheduled();
    clearTimeout(saveTimer);
    history.reset(plain(modelSchema.parse(m)), location?.revision);
    model.value = history.model;
    cloud.value = location;
    dirty.value = false;
    conflict.value = false;
    selected.value = [];
    if (!model.value.views.some((v) => v.id === viewId.value))
      viewId.value = model.value.views[0].id;
    historyTick.value++;
    void persist();
  }
  async function init() {
    const initialGeneration = generation;
    try {
      const saved = await local.recover();
      if (disposed) return;
      if (saved && generation === initialGeneration) {
        history.reset(
          plain(modelSchema.parse(saved.model)),
          saved.cloud?.revision,
        );
        model.value = history.model;
        cloud.value = saved.cloud;
        dirty.value = !!saved.dirty;
        conflict.value = !!saved.conflict;
        viewId.value = saved.viewId ?? model.value.views[0].id;
        historyTick.value++;
      }
      if (!saved) {
        const initial = await routeInWorker(plain(model.value));
        if (generation === initialGeneration) {
          history.reset(initial);
          model.value = history.model;
        }
      }
      status.value = "Saved on this device";
    } catch {
      if (generation === initialGeneration)
        error.value =
          "Local recovery is unavailable. Export your work before closing this tab.";
    }
    if (disposed) return;
    try {
      const currentSession = await api<typeof session.value>("/api/session");
      if (!disposed) session.value = currentSession;
    } catch {}
    if (!disposed) sync.start();
  }
  const listLocal = local.list;
  async function openLocal(id: string) {
    await persist();
    const p = await local.get(id);
    if (!p) throw Error("Local project is missing.");
    replace(p.model, p.cloud);
    dirty.value = !!p.dirty;
    conflict.value = !!p.conflict;
    await persist();
  }
  return {
    routingBusy,
    cancelPendingRouting,
    listLocal,
    openLocal,
    model,
    viewId,
    view,
    selected,
    status,
    error,
    dirty,
    cloud,
    conflict,
    session,
    canUndo,
    canRedo,
    apply,
    undo,
    redo,
    replace,
    persist,
    init,
    api,
    saveCloud,
    refreshRemote,
  };
});
