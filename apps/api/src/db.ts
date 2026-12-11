import Database from "better-sqlite3";
import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { modelSchema, type Model } from "../../../packages/core/src/model.js";
import type { ProjectSnapshot } from "../../../packages/core/src/project.js";
import * as schema from "./schema.js";
export interface MutationMetadata {
  actor: string;
  payload?: unknown;
}
export class RepositoryError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function openDatabase(path: string) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new Database(path);
  db.pragma("foreign_keys = ON");
  db.pragma("journal_mode = WAL");
  db.pragma("busy_timeout = 5000");
  db.exec(
    "CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY)",
  );
  for (const version of [1, 2, 3]) {
    if (
      !db
        .prepare("SELECT version FROM schema_migrations WHERE version=?")
        .get(version)
    )
      db.transaction(() => {
        db.exec(
          readFileSync(
            resolve(`migrations/${String(version).padStart(4, "0")}.sql`),
            "utf8",
          ),
        );
        db.prepare("INSERT INTO schema_migrations VALUES(?)").run(version);
      })();
  }
  return db;
}
export function repository(db: Database.Database) {
  const orm = drizzle(db, { schema });
  const get = (owner: string, id: string): ProjectSnapshot => {
    const row = db
      .prepare("SELECT * FROM projects WHERE id=? AND owner_id=?")
      .get(id, owner) as
      (Omit<ProjectSnapshot, "model"> & { model: string }) | undefined;
    if (!row) throw new RepositoryError(404, "not-found", "Project not found.");
    return { ...row, model: JSON.parse(row.model) };
  };
  const saveAssets = (projectId: string, model: Model) => {
    db.prepare("DELETE FROM assets WHERE project_id=?").run(projectId);
    const insert = db.prepare("INSERT INTO assets VALUES(?,?,?)");
    for (const [name, data] of Object.entries(model.source?.assets ?? {}))
      insert.run(projectId, name, Buffer.from(data, "base64"));
  };
  const create = (owner: string, input: unknown) => {
    const model = modelSchema.parse(input),
      id = randomUUID(),
      now = Date.now();
    db.transaction(() => {
      db.prepare("INSERT INTO projects VALUES(?,?,?,?,?,?)").run(
        id,
        owner,
        model.name,
        1,
        JSON.stringify(model),
        now,
      );
      saveAssets(id, model);
      db.prepare("INSERT INTO versions VALUES(?,?,?,?)").run(
        id,
        1,
        JSON.stringify(model),
        now,
      );
    })();
    return get(owner, id);
  };
  const save = (
    owner: string,
    id: string,
    revision: number,
    input: unknown,
    mutation: MutationMetadata = { actor: "browser" },
  ) =>
    db.transaction(() => {
      const current = get(owner, id);
      if (current.revision !== revision)
        throw new RepositoryError(
          409,
          "revision-conflict",
          "A newer revision exists. Reload it or save your work as a copy.",
        );
      const model = modelSchema.parse(input),
        json = JSON.stringify(model),
        now = Date.now();
      const result = db
        .prepare(
          "UPDATE projects SET name=?,model=?,revision=revision+1,updated=? WHERE id=? AND owner_id=? AND revision=?",
        )
        .run(model.name, json, now, id, owner, revision);
      if (!result.changes)
        throw new RepositoryError(
          409,
          "revision-conflict",
          "Project changed during the save.",
        );
      saveAssets(id, model);
      db.prepare("INSERT INTO versions VALUES(?,?,?,?)").run(
        id,
        revision + 1,
        json,
        now,
      );
      if (mutation.actor !== "browser")
        db.prepare("INSERT INTO mutations VALUES(?,?,?,?,?,?)").run(
          randomUUID(),
          id,
          revision + 1,
          mutation.actor,
          JSON.stringify(mutation.payload ?? { import: true }),
          now,
        );
      return get(owner, id);
    })();
  return {
    db,
    orm,
    get,
    create,
    save,
    list: (owner: string) =>
      orm
        .select({
          id: schema.projects.id,
          name: schema.projects.name,
          revision: schema.projects.revision,
          updated: schema.projects.updated,
        })
        .from(schema.projects)
        .where(eq(schema.projects.ownerId, owner))
        .orderBy(desc(schema.projects.updated))
        .all(),
    delete: (owner: string, id: string, revision: number) => {
      get(owner, id);
      if (
        !db
          .prepare(
            "DELETE FROM projects WHERE id=? AND owner_id=? AND revision=?",
          )
          .run(id, owner, revision).changes
      )
        throw new RepositoryError(
          409,
          "revision-conflict",
          "Project changed before deletion.",
        );
    },
  };
}
export type Repository = ReturnType<typeof repository>;
