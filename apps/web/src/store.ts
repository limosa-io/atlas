import { readProject } from "../../../packages/adapters/src/project.js";
import { defineStore } from "pinia";
import { computed, onScopeDispose, ref, watch } from "vue";
import {
  History,
  applyCommands,
  type Command,
} from "../../../packages/core/src/commands.js";
import { modelSchema, type Model } from "../../../packages/core/src/model.js";
import { sampleModel } from "../../../packages/core/src/sample.js";
import type { ProjectLocation } from "../../../packages/core/src/project.js";
import { cloudSync, type Session } from "./cloud-sync";
import { localProjects } from "./local-projects";
import { disposeProcessing } from "./processing-client";
import { cancelRouting, routeInWorker } from "./routing-client";
import { plain } from "./snapshot";
export { work } from "./processing-client";
export { plain } from "./snapshot";
export const useEditor = defineStore("editor", () => {
  const history = new History(sampleModel());
  const model = ref<Model>(history.model);
  const viewId = ref(model.value.views[0]?.id ?? "");
  const bpmnId = ref<string>();
  const bpmn = computed(() =>
    model.value.references?.find(
      (r) => ["dmn", "bpmn"].includes(r.format) && r.id === bpmnId.value,
    ),
  );
  const bpmnPage = ref("");
  function openBpmn(id?: string, page = "") {
    bpmnPage.value = page;
    bpmnId.value = id;
    setSelection();
    void persist();
  }
  const selected = ref<string[]>([]);
  const status = ref("Loading local recovery…");
  const error = ref("");
  const dirty = ref(false);
  const routingBusy = ref(false);
  const cloud = ref<ProjectLocation | null>(null);
  const conflict = ref(false);
  const session = ref<Session>({ email: null });
  const historyTick = ref(0);
  const blankView: Model["views"][number] = {
    id: "",
    labels: { en: "No diagram" },
    documentation: {},
    viewpoint: "",
    nodes: [],
    connections: [],
  };
  const view = computed(
    () =>
      model.value.views.find((v) => v.id === viewId.value) ??
      model.value.views[0] ??
      blankView,
  );
  const selectedEdges = ref<string[]>([]);
  function setSelection(nodes: string[] = [], edges: string[] = []) {
    selected.value = nodes;
    selectedEdges.value = edges;
  }
  function selectEdge(id: string, extend = false) {
    // The first edge is the one shown in the inspector.
    setSelection(
      extend ? selected.value : [],
      extend
        ? [id, ...selectedEdges.value.filter((edge) => edge !== id)]
        : [id],
    );
  }
  watch(
    () => view.value.id,
    () => setSelection(),
    { flush: "sync" },
  );
  const selectedNode = computed(() =>
    view.value.nodes.find((n) => n.id === selected.value[0]),
  );
  const selectedElement = computed(() =>
    model.value.elements.find((e) => e.id === selectedNode.value?.elementId),
  );
  const connection = computed(() =>
    view.value.connections.find((c) => c.id === selectedEdges.value[0]),
  );
  const relationship = computed(() =>
    model.value.relationships.find(
      (r) => r.id === connection.value?.relationshipId,
    ),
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
      bpmnId: bpmnId.value,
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
    if (strict && failed)
      throw new Error(
        "Save failed. Export your current model before switching projects.",
      );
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
      editing: () => pendingEdits > 0,
      replace(next, location) {
        const nodes = selected.value;
        const edges = selectedEdges.value;
        const previous = view.value.id;
        replace(next, location, bpmnId.value);
        if (previous === view.value.id) {
          setSelection(
            nodes.filter((id) =>
              view.value.nodes.some((node) => node.id === id),
            ),
            edges.filter((id) =>
              view.value.connections.some((edge) => edge.id === id),
            ),
          );
        }
      },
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
  let pendingEdits = 0;
  function enqueue(edit: () => void | Promise<void>) {
    const epoch = editEpoch;
    pendingEdits++;
    const run = editQueue
      .then(() => {
        if (epoch !== editEpoch) return;
        return edit();
      })
      .finally(() => {
        pendingEdits--;
      });
    editQueue = run.catch(() => {});
    return run;
  }
  function apply(
    commands: Command[] | ((model: Model) => Command[] | Promise<Command[]>),
  ) {
    const snapshot =
      typeof commands === "function" ? commands : plain(commands);
    return enqueue(async () => {
      try {
        const revision = generation;
        const batch =
          typeof snapshot === "function"
            ? await snapshot(history.model)
            : snapshot;
        if (revision !== generation) return;
        const draft = applyCommands(history.model, batch);
        // Document and theme edits cannot affect ArchiMate geometry.
        if (
          batch.every(
            (c) =>
              c.type === "setDiagramTheme" ||
              c.type === "setCatalog" ||
              c.type === "putReference" ||
              c.type === "removeReference",
          )
        ) {
          model.value = history.commit(modelSchema.parse(draft));
          status.value = "Changes applied";
          changed();
          return;
        }
        status.value = "Routing connections…";
        routingBusy.value = true;
        const routed = await routeInWorker(draft);
        if (revision !== generation)
          throw Error("The model changed while routing. Retry the edit.");
        // A geometry change and its accepted paths are one history operation.
        model.value = history.commit(modelSchema.parse(routed));
        status.value = "Changes applied";
        changed();
      } catch (e) {
        error.value = (e as Error).message;
        throw e;
      } finally {
        routingBusy.value = false;
      }
    });
  }
  function cancelPendingRouting() {
    editEpoch++;
    generation++;
    cancelRouting();
    routingBusy.value = false;
    status.value = "Routing cancelled; previous model retained.";
  }
  let restoringView = false;
  watch(
    viewId,
    () => {
      if (restoringView) return;
      if (routingBusy.value) cancelPendingRouting();
      if (!disposed) void persist();
    },
    { flush: "sync" },
  );
  function navigateHistory(direction: "undo" | "redo") {
    return enqueue(() => {
      model.value = history[direction]();
      changed();
    });
  }
  function replace(
    m: Model,
    location: ProjectLocation | null = null,
    processId?: string,
  ) {
    const incoming = plain(readProject(m));
    editEpoch++;
    cancelRouting();
    void persist();
    generation++;
    workspaceEpoch++;
    sync.cancelScheduled();
    clearTimeout(saveTimer);
    bpmnPage.value = "";
    bpmnId.value = processId;
    history.reset(incoming, location?.revision);
    model.value = history.model;
    cloud.value = location;
    dirty.value = false;
    conflict.value = false;
    setSelection();
    if (!model.value.views.some((v) => v.id === viewId.value))
      viewId.value = model.value.views[0]?.id ?? "";
    historyTick.value++;
    void persist();
  }
  async function beforeSwitch() {
    await editQueue;
    if (cloud.value && dirty.value && session.value.email) {
      await saveCloud();
      if (dirty.value)
        throw Error(
          error.value || "Cloud changes are pending. Try again after saving.",
        );
    }
    await persist(true);
  }
  async function startProject(next: Model) {
    await beforeSwitch();
    replace(next);
    // Keep import busy until recovery points at the new project. Large
    // snapshots can still be queued when the canvas first becomes visible.
    await persistence;
    if (session.value.email) await saveCloud();
  }
  function disconnectCloud() {
    workspaceEpoch++;
    sync.cancelScheduled();
    cloud.value = null;
    conflict.value = false;
    return persist();
  }
  async function recover() {
    const initialGeneration = generation;
    try {
      const saved = await local.recover();
      if (generation !== initialGeneration) return;
      if (saved) {
        history.reset(plain(readProject(saved.model)), saved.cloud?.revision);
        model.value = history.model;
        cloud.value = saved.cloud;
        dirty.value = !!saved.dirty;
        conflict.value = !!saved.conflict;
        bpmnId.value = saved.bpmnId;
        restoringView = true;
        try {
          viewId.value = saved.viewId ?? model.value.views[0]?.id ?? "";
        } finally {
          restoringView = false;
        }
        historyTick.value++;
      } else {
        const initial = await routeInWorker(history.model);
        if (generation !== initialGeneration) return;
        history.reset(initial);
        model.value = history.model;
      }
      status.value = "Saved on this device";
    } catch {
      if (generation === initialGeneration)
        error.value =
          "Local recovery is unavailable. Export your work before closing this tab.";
    }
  }
  async function loadSession() {
    if (disposed) return;
    try {
      const currentSession = await api<typeof session.value>("/api/session");
      if (!disposed) session.value = currentSession;
    } catch {}
    if (!disposed) sync.start();
  }
  const listLocal = local.list;
  async function openLocal(id: string) {
    await beforeSwitch();
    const p = await local.get(id);
    if (!p) throw Error("Local project is missing.");
    replace(p.model, p.cloud, p.bpmnId);
    dirty.value = !!p.dirty;
    conflict.value = !!p.conflict;
    await persist();
  }
  return {
    presence: sync.presence,
    startProject,
    beforeSwitch,
    disconnectCloud,
    routingBusy,
    cancelPendingRouting,
    listLocal,
    openLocal,
    model,
    viewId,
    bpmnId,
    bpmnPage,
    bpmn,
    openBpmn,
    view,
    selected,
    selectedEdges,
    selectedNode,
    selectedElement,
    connection,
    relationship,
    setSelection,
    selectEdge,
    status,
    error,
    dirty,
    cloud,
    conflict,
    session,
    canUndo,
    canRedo,
    apply,
    undo: () => navigateHistory("undo"),
    redo: () => navigateHistory("redo"),
    replace,
    persist,
    init: () => enqueue(recover),
    loadSession,
    api,
    saveCloud,
    refreshRemote,
  };
});
