import { beforeEach, afterEach, it, expect, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { sampleModel } from "../packages/core/src/sample.js";
import type { Model } from "../packages/core/src/model.js";
import type { LocalSnapshot } from "../apps/web/src/local-projects";
const mocks = vi.hoisted(() => ({
  route: vi.fn(),
  cancel: vi.fn(),
  save: vi.fn(),
  recover: vi.fn(),
  get: vi.fn(),
  close: vi.fn(),
}));
vi.mock("../apps/web/src/routing-client", () => ({
  routeInWorker: mocks.route,
  cancelRouting: mocks.cancel,
}));
vi.mock("../apps/web/src/local-projects", () => ({
  localProjects: () => ({
    save: mocks.save,
    recover: mocks.recover,
    get: mocks.get,
    close: mocks.close,
    list: async () => [],
  }),
}));
import { useEditor } from "../apps/web/src/store";
let store: ReturnType<typeof useEditor>;
beforeEach(() => {
  vi.useFakeTimers();
  vi.clearAllMocks();
  setActivePinia(createPinia());
  mocks.route.mockImplementation(async (model: Model) =>
    structuredClone(model),
  );
  mocks.save.mockResolvedValue(undefined);
  mocks.recover.mockResolvedValue(undefined);
  mocks.close.mockResolvedValue(undefined);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ email: null })),
  );
  store = useEditor();
});
afterEach(() => {
  store.$dispose();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("commits an edit and accepted routing as one undoable history operation", async () => {
  const original = JSON.parse(JSON.stringify(store.model)) as Model;
  mocks.route.mockImplementation(async (model: Model) => {
    const routed = structuredClone(model);
    routed.views[0].nodes[0].x += 40;
    return routed;
  });
  await store.apply([{ type: "renameModel", name: "Edited" }]);
  expect(store.model.name).toBe("Edited");
  expect(store.model.views[0].nodes[0].x).toBe(
    original.views[0].nodes[0].x + 40,
  );
  await store.undo();
  expect(store.model).toEqual(original);
  await store.redo();
  expect(store.model.name).toBe("Edited");
  await vi.advanceTimersByTimeAsync(250);
  expect(mocks.save.mock.calls.at(-1)?.[0].model.name).toBe("Edited");
});

it("keeps the previous model when routing fails", async () => {
  const original = JSON.parse(JSON.stringify(store.model));
  mocks.route.mockRejectedValueOnce(Error("routing failed"));
  await expect(
    store.apply([{ type: "renameModel", name: "Rejected" }]),
  ).rejects.toThrow("routing failed");
  expect(store.model).toEqual(original);
  expect(store.canUndo).toBe(false);
  expect(store.routingBusy).toBe(false);
});

it("discards routing results and queued edits when a different project opens", async () => {
  let complete!: (model: Model) => void;
  mocks.route.mockImplementationOnce(
    () =>
      new Promise<Model>((resolve) => {
        complete = resolve;
      }),
  );
  const pending = store.apply([{ type: "renameModel", name: "Old edit" }]);
  const rejected = expect(pending).rejects.toThrow("model changed");
  const queued = store.apply([
    { type: "renameModel", name: "Queued old edit" },
  ]);
  await Promise.resolve();
  const replacement = sampleModel();
  replacement.name = "Other project";
  store.replace(replacement);
  complete(replacement);
  await rejected;
  await queued;
  expect(store.model.name).toBe("Other project");
  expect(store.canUndo).toBe(false);
});

it("restores local dirty/conflict state and clears history when accepting a remote revision", async () => {
  const model = sampleModel();
  const snapshot: LocalSnapshot = {
    model,
    viewId: model.views[0].id,
    cloud: { id: "cloud", revision: 3 },
    dirty: true,
    conflict: true,
  };
  mocks.recover.mockResolvedValueOnce(snapshot);
  await store.init();
  expect(store.conflict).toBe(true);
  expect(store.dirty).toBe(true);
  expect(store.cloud?.revision).toBe(3);
  await store.apply([{ type: "renameModel", name: "Local change" }]);
  expect(store.canUndo).toBe(true);
  store.replace(model, { id: "cloud", revision: 4 });
  expect(store.canUndo).toBe(false);
  expect(store.conflict).toBe(false);
  expect(store.dirty).toBe(false);
});

it("does not replace a newly opened project with delayed recovery", async () => {
  let recover!: (snapshot: LocalSnapshot) => void;
  mocks.recover.mockImplementationOnce(
    () =>
      new Promise<LocalSnapshot>((resolve) => {
        recover = resolve;
      }),
  );
  const init = store.init();
  await Promise.resolve();
  const next = sampleModel();
  next.name = "Opened while loading";
  store.replace(next);
  const old = sampleModel();
  recover({
    model: old,
    viewId: old.views[0].id,
    cloud: null,
    dirty: false,
    conflict: false,
  });
  await init;
  expect(store.model.name).toBe("Opened while loading");
});

it("does not start polling when recovery resolves after store disposal", async () => {
  let recover!: (snapshot: undefined) => void;
  mocks.recover.mockImplementationOnce(
    () =>
      new Promise<undefined>((resolve) => {
        recover = resolve;
      }),
  );
  const init = store.init();
  await Promise.resolve();
  store.$dispose();
  recover(undefined);
  await init;
  await store.loadSession();
  expect(fetch).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});

it("uses the same edge selection for inspection and editing, and clears it on replacement", () => {
  const [first, second] = store.view.connections;
  const node = store.view.nodes[0];
  store.setSelection([node.id], [first.id]);
  store.selectEdge(second.id, true);
  store.selectEdge(second.id, true);
  expect(store.selectedEdges).toEqual([second.id, first.id]);
  expect(store.connection?.id).toBe(second.id);
  expect(store.relationship?.id).toBe(second.relationshipId);
  expect(store.selectedNode?.id).toBe(node.id);
  store.replace(sampleModel());
  expect(store.selected).toEqual([]);
  expect(store.selectedEdges).toEqual([]);
  expect(store.connection).toBeUndefined();
});

it("discards queued history actions when replacing the workspace", async () => {
  await store.apply([{ type: "renameModel", name: "Old workspace" }]);
  const undo = store.undo();
  store.replace(sampleModel());
  await undo;
  expect(store.dirty).toBe(false);
  expect(store.canRedo).toBe(false);
});

it("rejects malformed routed geometry without adding a history entry", async () => {
  mocks.route.mockImplementationOnce(async (model: Model) => {
    model.views[0].nodes[0].x = NaN;
    return model;
  });
  const original = store.model.name;
  await expect(
    store.apply([{ type: "renameModel", name: "Bad geometry" }]),
  ).rejects.toThrow();
  expect(store.model.name).toBe(original);
  expect(store.canUndo).toBe(false);
});

it("finishes startup routing before applying an early edit", async () => {
  let finish!: () => void;
  mocks.route.mockImplementationOnce(
    (model: Model) =>
      new Promise<Model>((resolve) => {
        finish = () => resolve(structuredClone(model));
      }),
  );
  const init = store.init();
  const edit = store.apply([{ type: "renameModel", name: "First edit" }]);
  await vi.advanceTimersByTimeAsync(0);
  expect(mocks.route).toHaveBeenCalledTimes(1);
  finish();
  await Promise.all([init, edit]);
  expect(store.model.name).toBe("First edit");
  expect(store.error).toBe("");
  expect(store.canUndo).toBe(true);
});

it("builds queued field edits against the previous accepted result", async () => {
  const change = (key: "width" | "height", value: number) =>
    store.apply((model) => {
      const view = model.views[0];
      return [
        {
          type: "putOccurrence",
          viewId: view.id,
          node: { ...view.nodes[0], [key]: value },
        },
      ];
    });
  await Promise.all([change("width", 600), change("height", 380)]);
  expect(store.view.nodes[0]).toMatchObject({ width: 600, height: 380 });
  await store.undo();
  expect(store.view.nodes[0]).toMatchObject({ width: 600, height: 84 });
});

it("creates signed-in projects in the cloud and flushes edits before switching", async () => {
  const request = vi.mocked(fetch);
  await store.startProject(sampleModel());
  expect(request).not.toHaveBeenCalled();
  store.session = { email: "editor@example.org" };
  request
    .mockResolvedValueOnce(Response.json({ id: "one", revision: 1 }))
    .mockResolvedValueOnce(Response.json({ id: "one", revision: 2 }))
    .mockResolvedValueOnce(Response.json({ id: "two", revision: 1 }));
  await store.startProject(sampleModel());
  await store.apply([{ type: "renameModel", name: "Edited" }]);
  await store.startProject({ ...sampleModel(), id: "next" });
  expect(
    request.mock.calls.map(([url, options]) => [url, options?.method]),
  ).toEqual([
    ["/api/projects", "POST"],
    ["/api/projects/one", "PUT"],
    ["/api/projects", "POST"],
  ]);
  expect(JSON.parse(String(request.mock.calls[1][1]?.body))).toMatchObject({
    expectedRevision: 1,
    model: { name: "Edited" },
  });
  expect(store.cloud?.id).toBe("two");
});

it("keeps a failed first cloud save available locally", async () => {
  store.session = { email: "editor@example.org" };
  vi.mocked(fetch).mockRejectedValueOnce(Error("Offline"));
  await store.startProject({ ...sampleModel(), name: "Local fallback" });
  await store.persist();
  expect(store.cloud).toBeNull();
  expect(store.error).toContain("Offline");
  expect(mocks.save.mock.calls.at(-1)?.[0].model.name).toBe("Local fallback");
});

it("follows live revisions, preserves selection and protects unsaved edits", async () => {
  const close = vi.fn();
  let send!: (revision: number, mcpMs?: number) => void;
  vi.stubGlobal(
    "EventSource",
    class {
      close = close;
      onmessage!: (event: { data: string }) => void;
      constructor(url: string) {
        expect(url).toBe("/api/projects/project/events");
        send = (revision, mcpMs = 0) =>
          this.onmessage({
            data: JSON.stringify({ revision, others: 0, mcpMs }),
          });
      }
    },
  );
  const remote = sampleModel();
  remote.name = "Updated remotely";
  const request = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ email: "owner@example.org" }))
    .mockResolvedValueOnce(
      Response.json({ model: remote, id: "project", revision: 2 }),
    )
    .mockResolvedValueOnce(
      Response.json({ model: remote, id: "project", revision: 3 }),
    );
  vi.stubGlobal("fetch", request);
  store.replace(sampleModel(), { id: "project", revision: 1 });
  store.setSelection(["node-0"]);
  await store.loadSession();
  send(1, 30000);
  expect(store.presence).toContain("MCP");
  expect(request).toHaveBeenCalledTimes(1);
  send(2, 30000);
  await vi.advanceTimersByTimeAsync(0);
  expect(store.model.name).toBe(remote.name);
  expect(store.selected).toEqual(["node-0"]);
  expect(store.dirty).toBe(false);
  await store.apply([{ type: "renameModel", name: "Mine" }]);
  send(3, 30000);
  await vi.advanceTimersByTimeAsync(2000);
  expect(store.model.name).toBe("Mine");
  expect(store.conflict).toBe(true);
  expect(request).toHaveBeenCalledTimes(3);
  await store.disconnectCloud();
  expect(close).toHaveBeenCalledOnce();
  expect(store.presence).toBe("");
});

it("serializes BPMN edits and history with project changes without routing ArchiMate views", async () => {
  const { newProcess } = await import("../packages/adapters/src/bpmn.js");
  const { currentData, readContent } =
    await import("../packages/adapters/src/structured.js");
  const process = newProcess("Review orders");
  const original = JSON.stringify(store.model.views);
  await store.apply([{ type: "putReference", reference: process }]);
  store.openBpmn(process.id);
  const edit = store.apply(async (model) => {
    const r = model.references![0];
    await Promise.resolve();
    return [
      {
        type: "putReference",
        reference: {
          ...r,
          content: readContent(
            btoa(atob(r.data).replace("Review orders", "Review changes")),
            "bpmn",
          ),
        },
      },
    ];
  });
  const undo = store.undo();
  await Promise.all([edit, undo]);
  expect(currentData(store.bpmn!)).toBe(process.data);
  await store.redo();
  expect(atob(currentData(store.bpmn!))).toContain("Review changes");
  expect(store.bpmn?.data).toBe(process.data);
  expect(mocks.route).not.toHaveBeenCalled();
  expect(JSON.stringify(store.model.views)).toBe(original);
  await vi.advanceTimersByTimeAsync(250);
  expect(mocks.save.mock.calls.at(-1)?.[0].bpmnId).toBe(process.id);
  await store.undo();
  await store.undo();
  expect(store.bpmn).toBeUndefined();
  await store.redo();
  expect(store.bpmn?.id).toBe(process.id);
});

it("changes the view theme without routing and supports undo and redo", async () => {
  await store.apply([
    { type: "setDiagramTheme", viewId: store.view.id, theme: "presentation" },
  ]);
  expect(store.view.diagramTheme).toBe("presentation");
  expect(mocks.route).not.toHaveBeenCalled();
  await store.undo();
  expect(store.view.diagramTheme).toBeUndefined();
  await store.redo();
  expect(store.view.diagramTheme).toBe("presentation");
});
