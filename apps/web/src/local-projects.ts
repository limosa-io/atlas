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
    (connection ??= openDB<LocalDatabase>("archimate-ai", 1, {
      upgrade(db) {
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
      await d.put("projects", snapshot, snapshot.model.id);
      await d.put("recovery", snapshot, "active");
    },
    async recover() {
      return (await db()).get("recovery", "active");
    },
    async get(id: string) {
      return (await db()).get("projects", id);
    },
    async list() {
      return (await (await db()).getAll("projects")).map((p) => ({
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
