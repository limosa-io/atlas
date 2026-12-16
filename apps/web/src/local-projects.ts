import { readProject } from "../../../packages/adapters/src/project.js";
import { openDB, type DBSchema } from "idb";
import type { Model } from "../../../packages/core/src/model.js";
import type { ProjectLocation } from "../../../packages/core/src/project.js";
export interface LocalSnapshot {
  model: Model;
  cloud: ProjectLocation | null;
  dirty: boolean;
  conflict: boolean;
  viewId: string;
  bpmnId?: string;
}
interface LocalDatabase extends DBSchema {
  projects: { key: string; value: LocalSnapshot };
  recovery: { key: string; value: LocalSnapshot };
}
export function localProjects() {
  let connection: ReturnType<typeof openDB<LocalDatabase>> | undefined;
  const db = () =>
    (connection ??= openDB<LocalDatabase>("archimate-ai", 2, {
      blocking() {
        void connection?.then((d) => d.close());
        connection = undefined;
      },
      upgrade(db, previous) {
        if (previous) return;
        db.createObjectStore("projects");
        db.createObjectStore("recovery");
      },
    }).catch((error) => {
      connection = undefined;
      throw error;
    }));
  return {
    async save(snapshot: LocalSnapshot) {
      const d = await db();
      const next = { ...snapshot, model: readProject(snapshot.model) };
      const tx = d.transaction(["projects", "recovery"], "readwrite");
      await Promise.all([
        tx.objectStore("projects").put(next, next.model.id),
        tx.objectStore("recovery").put(next, "active"),
        tx.done,
      ]);
    },
    async recover() {
      const saved = await (await db()).get("recovery", "active");
      if (saved?.model.projectVersion !== 3) return;
      return { ...saved, model: readProject(saved.model) };
    },
    async get(id: string) {
      const saved = await (await db()).get("projects", id);
      return saved && { ...saved, model: readProject(saved.model) };
    },
    async list() {
      return (await (await db()).getAll("projects"))
        .filter((p) => p.model.projectVersion === 3)
        .map((p) => ({
          id: p.model.id,
          name: p.model.name,
          cloud: p.cloud,
        }));
    },
    async close() {
      (await connection)?.close();
      connection = undefined;
    },
  };
}
