import { describe, it, expect, vi, afterEach } from "vitest";
import { ref } from "vue";
import { sampleModel } from "../packages/core/src/sample.js";
import { projectDiagram } from "../packages/diagram/src/projection.js";
import { exportFile, importFile } from "../packages/adapters/src/index.js";
import { processOperation } from "../packages/processing/src/index.js";
import {
  createWorkerClient,
  type WorkerTransport,
} from "../apps/web/src/worker-client";
import { cloudSync } from "../apps/web/src/cloud-sync";
import { openDatabase, repository } from "../apps/api/src/db.js";
import { projectService } from "../apps/api/src/projects.js";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("projects saved geometry, labels and connector anchors without mutating the model", () => {
  const model = sampleModel(),
    view = model.views[0];
  const original = structuredClone(model);
  const projection = projectDiagram(model, view);
  expect(projection.nodes).toHaveLength(view.nodes.length);
  expect(projection.edges).toHaveLength(view.connections.length);
  expect(projection.nodes[0].data.label).toBe(
    model.elements.find((e) => e.id === view.nodes[0].elementId)?.labels.en,
  );
  expect(model).toEqual(original);
  const source = view.connections[0];
  view.connections.push({
    id: "annotation",
    kind: "annotation",
    label: "Note",
    source: source.id,
    target: view.nodes[0].id,
    bendpoints: [],
    style: {},
  });
  const anchored = projectDiagram(model, view);
  expect(anchored.anchors.map((n) => n.id)).toContain(`anchor-${source.id}`);
  expect(anchored.edges.find((e) => e.id === "annotation")?.source).toBe(
    `anchor-${source.id}`,
  );
});

it("projects collapsed nodes and explicitly controlled nesting visibility", () => {
  const model = sampleModel(),
    view = model.views[0];
  const parent = view.nodes[0],
    child = view.nodes[1];
  child.parentId = parent.id;
  parent.collapsed = true;
  const result = projectDiagram(model, view);
  expect(result.nodes.some((n) => n.id === child.id)).toBe(false);
  expect(
    result.edges.some((e) => e.source === child.id || e.target === child.id),
  ).toBe(false);
  expect(result.children.get(parent.id)).toContain(child);
  parent.collapsed = false;
  child.nestingRelationshipId = view.connections[0].relationshipId;
  expect(
    projectDiagram(model, view).edges.some(
      (e) => e.id === view.connections[0].id,
    ),
  ).toBe(false);
  expect(
    projectDiagram(model, view, true).edges.some(
      (e) => e.id === view.connections[0].id,
    ),
  ).toBe(true);
});

it("shares conversion results while preserving runtime validation messages and exact source", async () => {
  const model = sampleModel();
  const xml = exportFile(model, "exchange").xml;
  const node = await processOperation({ type: "import", input: xml });
  const browser = await processOperation(
    { type: "import", input: new TextEncoder().encode(xml) },
    {
      importValidation: {
        success: "Exchange XML passed the pinned XSD validation.",
        failurePrefix: "Exchange XSD validation: ",
      },
    },
  );
  expect(browser.model.elements).toEqual(node.model.elements);
  expect(browser.issues.at(-1)).toBe(
    "Exchange XML passed the pinned XSD validation.",
  );
  expect(exportFile(node.model, "exchange").xml).toBe(xml);
  expect(
    (await processOperation({ type: "export", model, format: "archi" })).xml,
  ).toBe(exportFile(model, "archi").xml);
  expect(importFile(xml).summary).toEqual(node.summary);
});

class FakeWorker implements WorkerTransport {
  onmessage: WorkerTransport["onmessage"] = null;
  onerror: WorkerTransport["onerror"] = null;
  messages: Array<{ id: number }> = [];
  terminated = false;
  postMessage(message: unknown) {
    this.messages.push(message as { id: number });
  }
  terminate() {
    this.terminated = true;
  }
  reply(index: number, result: unknown) {
    this.onmessage?.({
      data: { id: this.messages[index].id, result },
    } as MessageEvent);
  }
}

describe("worker lifecycle", () => {
  it("correlates concurrent replies and clears all timers", async () => {
    vi.useFakeTimers();
    const worker = new FakeWorker(),
      client = createWorkerClient(() => worker);
    const first = client.request({ type: "first" }, 100, "timeout");
    const second = client.request({ type: "second" }, 100, "timeout");
    worker.reply(1, "two");
    worker.reply(0, "one");
    expect(await first).toBe("one");
    expect(await second).toBe("two");
    expect(vi.getTimerCount()).toBe(0);
    client.dispose();
    expect(worker.terminated).toBe(true);
  });
  it("rejects timed out routing and ignores a terminated worker's late reply", async () => {
    vi.useFakeTimers();
    const workers: FakeWorker[] = [];
    const client = createWorkerClient(() => {
      const w = new FakeWorker();
      workers.push(w);
      return w;
    });
    const timedOut = client.request({}, 10, "routing timeout", true);
    const rejection = expect(timedOut).rejects.toThrow("routing timeout");
    await vi.advanceTimersByTimeAsync(10);
    await rejection;
    const next = client.request({}, 100, "timeout");
    workers[0].reply(0, "stale");
    workers[1].reply(0, "current");
    expect(await next).toBe("current");
    expect(workers[0].terminated).toBe(true);
    client.dispose();
  });
  it("rejects pending requests on crashes and explicit cancellation", async () => {
    const worker = new FakeWorker(),
      client = createWorkerClient(() => worker);
    const failed = client.request({}, 100, "timeout");
    const rejection = expect(failed).rejects.toThrow("crashed");
    worker.onerror?.({ message: "crashed" } as ErrorEvent);
    await rejection;
    const cancelled = client.request({}, 100, "timeout");
    const cancellation = expect(cancelled).rejects.toThrow("cancelled");
    client.cancel();
    await cancellation;
  });
});

function cloudFixture() {
  const state = {
    model: ref(sampleModel()),
    cloud: ref<{ id: string; revision: number } | null>({
      id: "cloud",
      revision: 1,
    }),
    dirty: ref(true),
    conflict: ref(false),
    session: ref({ email: "test@example.org" }),
    error: ref(""),
    status: ref(""),
  };
  let generation = 0,
    epoch = 0;
  const persist = vi.fn(async () => {}),
    replace = vi.fn();
  const sync = cloudSync(state, {
    generation: () => generation,
    workspaceEpoch: () => epoch,
    persist,
    replace,
  });
  return {
    state,
    sync,
    persist,
    replace,
    edit: () => generation++,
    switchProject: () => epoch++,
  };
}

it("ignores a cloud save response after switching workspaces, even for the same model ID", async () => {
  const fixture = cloudFixture();
  let respond!: (r: Response) => void;
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          respond = resolve;
        }),
    ),
  );
  const save = fixture.sync.saveCloud();
  fixture.switchProject();
  fixture.state.cloud.value = null;
  respond(Response.json({ id: "old", revision: 2 }));
  await save;
  expect(fixture.state.cloud.value).toBeNull();
  expect(fixture.state.dirty.value).toBe(true);
  fixture.sync.dispose();
});

it("preserves edits made during a cloud save and stops autosave on revision conflict", async () => {
  vi.useFakeTimers();
  const fixture = cloudFixture();
  let respond!: (r: Response) => void;
  const fetch = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        respond = resolve;
      }),
  );
  vi.stubGlobal("fetch", fetch);
  const save = fixture.sync.saveCloud();
  fixture.edit();
  respond(Response.json({ id: "cloud", revision: 2 }));
  await save;
  expect(fixture.state.dirty.value).toBe(true);
  expect(fixture.state.cloud.value?.revision).toBe(2);
  const conflict = fixture.sync.saveCloud();
  respond(Response.json({ message: "conflict" }, { status: 409 }));
  await conflict;
  expect(fixture.state.conflict.value).toBe(true);
  fixture.sync.schedule();
  await vi.advanceTimersByTimeAsync(2000);
  expect(fetch).toHaveBeenCalledTimes(2);
  const copy = fixture.sync.saveCloud(true);
  expect(fetch.mock.calls.at(-1)).toEqual([
    "/api/projects",
    expect.objectContaining({ method: "POST" }),
  ]);
  respond(Response.json({ id: "copy", revision: 1 }));
  await copy;
  expect(fixture.state.conflict.value).toBe(false);
  fixture.sync.dispose();
});

it("rejects a project changed while commands were being routed without partial versions or audits", async () => {
  const db = openDatabase(":memory:"),
    repo = repository(db);
  try {
    db.prepare("INSERT INTO accounts VALUES(?,?)").run("a", "a@example.org");
    const initial = repo.create("a", sampleModel());
    let complete!: (model: typeof initial.model) => void;
    const process = () =>
      new Promise<typeof initial.model>((resolve) => {
        complete = resolve;
      });
    const service = projectService(repo, process);
    const pending = service.apply(
      "a",
      initial.id,
      1,
      [{ type: "renameModel", name: "Late edit" }],
      "grant",
    );
    repo.save("a", initial.id, 1, { ...initial.model, name: "Winner" });
    complete({ ...initial.model, name: "Late edit" });
    await expect(pending).rejects.toMatchObject({ code: "revision-conflict" });
    expect(repo.get("a", initial.id).model.name).toBe("Winner");
    expect(db.prepare("SELECT * FROM versions").all()).toHaveLength(2);
    expect(db.prepare("SELECT * FROM mutations").all()).toHaveLength(0);
  } finally {
    db.close();
  }
});

it("routing reuses its warm worker and replaces it only when a pending route is cancelled", async () => {
  const workers: FakeWorker[] = [];
  vi.stubGlobal(
    "Worker",
    class extends FakeWorker {
      constructor() {
        super();
        workers.push(this);
      }
    },
  );
  const { routeInWorker, cancelRouting } =
    await import("../apps/web/src/routing-client");
  const model = sampleModel();
  try {
    const first = routeInWorker(model);
    workers[0].reply(0, model);
    await first;
    const second = routeInWorker(model);
    workers[0].reply(1, model);
    await second;
    expect(workers).toHaveLength(1);
    expect(workers[0].terminated).toBe(false);
    const cancelled = routeInWorker(model);
    const rejection = expect(cancelled).rejects.toThrow("Routing cancelled");
    const replacement = routeInWorker(model);
    await rejection;
    workers[0].reply(2, { ...model, name: "Stale" });
    workers[1].reply(0, model);
    expect((await replacement).name).toBe(model.name);
    expect(workers[0].terminated).toBe(true);
  } finally {
    cancelRouting();
  }
});

it("lists only the owner's project summaries, newest first", () => {
  const db = openDatabase(":memory:");
  try {
    const repo = repository(db);
    db.exec(
      "INSERT INTO accounts VALUES ('a','a@example.org'), ('b','b@example.org')",
    );
    const first = repo.create("a", sampleModel());
    const second = repo.create("a", sampleModel());
    repo.create("b", sampleModel());
    db.prepare("UPDATE projects SET updated=1 WHERE id=?").run(first.id);
    expect(repo.list("a")).toEqual([
      {
        id: second.id,
        name: second.name,
        revision: 1,
        updated: second.updated,
      },
      { id: first.id, name: first.name, revision: 1, updated: 1 },
    ]);
  } finally {
    db.close();
  }
});
