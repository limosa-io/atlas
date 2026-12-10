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
  store.$dispose();
  recover(undefined);
  await init;
  expect(fetch).not.toHaveBeenCalled();
  expect(vi.getTimerCount()).toBe(0);
});
