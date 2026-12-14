import { applyCommands } from "../packages/core/src/commands.js";
import { describe, it, expect, afterEach } from "vitest";
import { openDatabase, repository } from "../apps/api/src/db.js";
import { buildApp } from "../apps/api/src/app.js";
import { configSchema, loadConfig } from "../apps/api/src/config.js";
import { hash } from "../apps/api/src/auth.js";
import { sampleModel } from "../packages/core/src/sample.js";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
describe("SQLite repository", () => {
  it("isolates owners, atomically rejects stale writes and logs remote mutations", () => {
    const db = openDatabase(":memory:"),
      r = repository(db);
    db.prepare("INSERT INTO accounts VALUES(?,?)").run("a", "a@example.org");
    db.prepare("INSERT INTO accounts VALUES(?,?)").run("b", "b@example.org");
    const p = r.create("a", sampleModel());
    expect(() => r.get("b", p.id)).toThrow("not found");
    const next = r.save(
      "a",
      p.id,
      1,
      applyCommands(p.model, [{ type: "renameModel", name: "Remote" }]),
      {
        actor: "test-grant",
        payload: [{ type: "renameModel", name: "Remote" }],
      },
    );
    expect(next.revision).toBe(2);
    expect(() => r.save("a", p.id, 1, sampleModel())).toThrow("newer revision");
    expect(r.get("a", p.id).model.name).toBe("Remote");
    expect(db.prepare("SELECT * FROM mutations").all()).toHaveLength(1);
    expect(() =>
      r.save(
        "a",
        p.id,
        2,
        applyCommands(next.model, [
          { type: "deleteView", id: next.model.views[0].id },
        ]),
        { actor: "test" },
      ),
    ).toThrow();
    expect(r.get("a", p.id).revision).toBe(2);
    db.close();
  });
  it("persists after restart and restores a consistent online backup", async () => {
    const dir = mkdtempSync(join(tmpdir(), "archimate-db-"));
    const path = join(dir, "db.sqlite");
    let db = openDatabase(path);
    db.prepare("INSERT INTO accounts VALUES(?,?)").run("a", "a@example.org");
    const p = repository(db).create("a", sampleModel());
    await db.backup(join(dir, "backup.sqlite"));
    db.close();
    db = openDatabase(path);
    expect(repository(db).get("a", p.id).revision).toBe(1);
    db.close();
    execFileSync(process.execPath, [
      "--import",
      "tsx",
      "scripts/restore.ts",
      join(dir, "backup.sqlite"),
      join(dir, "restored.sqlite"),
    ]);
    const restored = openDatabase(join(dir, "restored.sqlite"));
    expect(restored.pragma("integrity_check", { simple: true })).toBe("ok");
    expect(repository(restored).get("a", p.id).model.elements).toHaveLength(9);
    restored.close();
    rmSync(dir, { recursive: true });
  });
});
describe("HTTP boundaries", () => {
  it("rejects anonymous cloud access, cross origin writes and browser sessions on MCP", async () => {
    const { app, repo } = await buildApp(
      configSchema.parse({ DATABASE_PATH: ":memory:", NODE_ENV: "test" }),
    );
    try {
      expect((await app.inject("/api/projects")).statusCode).toBe(401);
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/projects",
            payload: { model: sampleModel() },
            headers: { origin: "https://evil.example" },
          })
        ).statusCode,
      ).toBe(403);
      expect(
        (await app.inject({ method: "POST", url: "/mcp", payload: {} }))
          .statusCode,
      ).toBe(401);
      expect(
        (await app.inject({ method: "GET", url: "/api/auth/google" }))
          .statusCode,
      ).toBe(503);
      repo.db
        .prepare("INSERT INTO accounts VALUES(?,?)")
        .run("a", "a@example.org");
      repo.db
        .prepare("INSERT INTO sessions VALUES(?,?,?,?)")
        .run(hash("session"), "a", "csrf", Date.now() + 10000);
      const headers = {
        cookie: "session=session",
        origin: "http://localhost:5183",
        "x-csrf-token": "csrf",
      };
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/projects",
            headers,
            payload: { model: sampleModel() },
          })
        ).statusCode,
      ).toBe(201);
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/projects",
            headers: { ...headers, "x-csrf-token": "wrong" },
            payload: { model: sampleModel() },
          })
        ).statusCode,
      ).toBe(403);
    } finally {
      await app.close();
    }
  });
  it("consumes magic links once and rejects expired tokens", async () => {
    const { app, repo } = await buildApp(
      configSchema.parse({ DATABASE_PATH: ":memory:", NODE_ENV: "test" }),
    );
    try {
      for (const [raw, expiry] of [
        ["valid", Date.now() + 10000],
        ["expired", 0],
      ] as const)
        repo.db
          .prepare("INSERT INTO login_tokens VALUES(?,?,?,?,?)")
          .run(hash(raw), "a@example.org", null, "{}", expiry);
      const consume = (raw: string) =>
        app.inject({
          method: "POST",
          url: "/api/auth/magic/consume",
          headers: { origin: "http://localhost:5183" },
          payload: { token: raw },
        });
      expect((await consume("valid")).statusCode).toBe(302);
      expect((await consume("valid")).statusCode).toBe(400);
      expect((await consume("expired")).statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });
  it("requires PKCE and consent and revokes MCP authorization", async () => {
    const { app, repo } = await buildApp(
      configSchema.parse({ DATABASE_PATH: ":memory:", NODE_ENV: "test" }),
    );
    try {
      repo.db
        .prepare("INSERT INTO accounts VALUES(?,?)")
        .run("a", "a@example.org");
      repo.db
        .prepare("INSERT INTO sessions VALUES(?,?,?,?)")
        .run(hash("session"), "a", "csrf", Date.now() + 10000);
      const project = repo.create("a", sampleModel());
      const client = (
        await app.inject({
          method: "POST",
          url: "/oauth/register",
          payload: {
            client_name: "Test",
            redirect_uris: ["http://localhost:8080/callback"],
          },
        })
      ).json();
      const verifier = "a".repeat(43);
      const request = {
        client_id: client.client_id,
        redirect_uri: "http://localhost:8080/callback",
        response_type: "code",
        code_challenge: hash(verifier),
        code_challenge_method: "S256",
        scope: "projects:read projects:write",
        state: "test",
      };
      const consent = await app.inject({
        method: "POST",
        url: "/api/oauth/consent",
        headers: {
          cookie: "session=session",
          origin: "http://localhost:5183",
          "x-csrf-token": "csrf",
        },
        payload: { request, projects: [project.id] },
      });
      expect(consent.statusCode).toBe(200);
      const code = new URL(consent.json().redirect).searchParams.get("code");
      const payload = {
        grant_type: "authorization_code",
        client_id: client.client_id,
        code,
        redirect_uri: request.redirect_uri,
        code_verifier: verifier,
      };
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/oauth/token",
            payload: { ...payload, code_verifier: "b".repeat(43) },
          })
        ).statusCode,
      ).toBe(400);
      const access = (
        await app.inject({ method: "POST", url: "/oauth/token", payload })
      ).json().access_token;
      expect(access).toBeTruthy();
      expect(
        (await app.inject({ method: "POST", url: "/oauth/token", payload }))
          .statusCode,
      ).toBe(400);
      const headers = {
        authorization: `Bearer ${access}`,
        accept: "application/json, text/event-stream",
      };
      const response = await app.inject({
        method: "POST",
        url: "/mcp",
        headers,
        payload: {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: {
            name: "read_project",
            arguments: { projectId: project.id },
          },
        },
      });
      expect(response.statusCode).toBe(200);
      expect(response.body).toContain("Customer service architecture");
      await app.inject({
        method: "POST",
        url: "/oauth/revoke",
        payload: { client_id: client.client_id, token: access },
      });
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/mcp",
            headers,
            payload: {},
          })
        ).statusCode,
      ).toBe(401);
    } finally {
      await app.close();
    }
  });
});
describe("configuration", () => {
  it("rejects insecure production defaults and preserves injected variables", () => {
    // Explicit insecure values keep this test independent of operator env files.
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        PUBLIC_URL: "http://localhost:5183",
        SESSION_SECRET: "local-development-only-secret-change-before-deploy",
      }),
    ).toThrow("Production requires");
    expect(loadConfig({ NODE_ENV: "test", PORT: "4455" }).PORT).toBe(4455);
  });
});
it("runs expensive model work in isolated worker threads", async () => {
  const { processModel } = await import("../apps/api/src/processing.js");
  expect(
    (await processModel({ type: "analyze", model: sampleModel() })).elements,
  ).toBe(9);
  const output = await processModel({
    type: "export",
    model: sampleModel(),
    format: "exchange",
  });
  expect(output.xml).toContain("Customer service architecture");
});
it("selects production env exclusively and lets injected values win", async () => {
  const { config } = await import("dotenv");
  const dir = mkdtempSync(join(tmpdir(), "archimate-env-"));
  writeFileSync(
    join(dir, ".env"),
    "PORT=7777\nGOOGLE_CLIENT_SECRET=must-not-load\n",
  );
  writeFileSync(
    join(dir, ".env.production"),
    "PORT=8888\nPUBLIC_URL=https://example.org\nSESSION_SECRET=production-test-secret-with-enough-characters\n",
  );
  const original = process.cwd();
  try {
    process.chdir(dir);
    const selected = loadConfig({ NODE_ENV: "production", PORT: "9999" });
    expect(selected.PORT).toBe(9999);
    expect(selected.GOOGLE_CLIENT_SECRET).toBeUndefined();
  } finally {
    process.chdir(original);
    rmSync(dir, { recursive: true });
  }
});
it("handles SQLite write contention without partial updates", () => {
  const dir = mkdtempSync(join(tmpdir(), "archimate-contention-"));
  const path = join(dir, "db.sqlite");
  const first = openDatabase(path),
    second = openDatabase(path);
  try {
    first.prepare("INSERT INTO accounts VALUES(?,?)").run("a", "a@example.org");
    const p = repository(first).create("a", sampleModel());
    second.pragma("busy_timeout=10");
    first.exec("BEGIN IMMEDIATE");
    expect(() =>
      repository(second).save("a", p.id, 1, sampleModel()),
    ).toThrow();
    expect(repository(second).get("a", p.id).revision).toBe(1);
    first.exec("ROLLBACK");
    expect(repository(second).save("a", p.id, 1, sampleModel()).revision).toBe(
      2,
    );
    expect(second.pragma("foreign_keys", { simple: true })).toBe(1);
    expect(second.pragma("journal_mode", { simple: true })).toBe("wal");
  } finally {
    first.close();
    second.close();
    rmSync(dir, { recursive: true });
  }
});
it("MCP mutations enforce project scope, atomic validation and expected revision", async () => {
  const { app, repo } = await buildApp(
    configSchema.parse({ DATABASE_PATH: ":memory:", NODE_ENV: "test" }),
  );
  try {
    repo.db
      .prepare("INSERT INTO accounts VALUES(?,?)")
      .run("owner", "owner@example.org");
    const project = repo.create("owner", sampleModel());
    const privateProject = repo.create("owner", sampleModel());
    repo.db
      .prepare("INSERT INTO oauth_clients VALUES(?,?,?)")
      .run("client", "Client", "[]");
    repo.db
      .prepare("INSERT INTO oauth_grants VALUES(?,?,?,?,?,0)")
      .run(
        "grant",
        "owner",
        "client",
        JSON.stringify([project.id]),
        "projects:read projects:write",
      );
    repo.db
      .prepare("INSERT INTO oauth_tokens VALUES(?,?,?)")
      .run(hash("mcp-token"), "grant", Date.now() + 10000);
    const call = async (name: string, args: any) => {
      const response = await app.inject({
        method: "POST",
        url: "/mcp",
        headers: {
          authorization: "Bearer mcp-token",
          accept: "application/json, text/event-stream",
        },
        payload: {
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: args },
        },
      });
      const body = response.body.startsWith("event:")
        ? JSON.parse(
            response.body
              .split("\n")
              .find((line) => line.startsWith("data:"))!
              .slice(5),
          )
        : response.json();
      return body.result;
    };
    expect(
      (await call("read_project", { projectId: privateProject.id })).isError,
    ).toBe(true);
    const success = await call("apply_commands", {
      projectId: project.id,
      expectedRevision: 1,
      commands: [{ type: "renameModel", name: "MCP updated" }],
    });
    expect(success.structuredContent.revision).toBe(2);
    const stale = await call("apply_commands", {
      projectId: project.id,
      expectedRevision: 1,
      commands: [{ type: "renameModel", name: "Stale" }],
    });
    expect(stale.structuredContent.error.code).toBe("revision-conflict");
    const invalid = await call("apply_commands", {
      projectId: project.id,
      expectedRevision: 2,
      commands: [
        { type: "renameModel", name: "Atomic failure" },
        { type: "deleteView", id: project.model.views[0].id },
      ],
    });
    expect(invalid.isError).toBe(true);
    expect(repo.get("owner", project.id).model.name).toBe("MCP updated");
    expect(repo.get("owner", project.id).revision).toBe(2);
  } finally {
    await app.close();
  }
});

it("streams committed revisions only to current project owners with active sessions", async () => {
  const { app, repo } = await buildApp(
    configSchema.parse({ DATABASE_PATH: ":memory:", NODE_ENV: "test" }),
  );
  try {
    for (const id of ["owner", "other"]) {
      repo.db
        .prepare("INSERT INTO accounts VALUES(?,?)")
        .run(id, id + "@example.org");
      repo.db
        .prepare("INSERT INTO sessions VALUES(?,?,?,?)")
        .run(hash(id), id, "csrf", Date.now() + 60000);
    }
    const p = repo.create("owner", sampleModel());
    const url = "/api/projects/" + p.id + "/events";
    expect((await app.inject(url)).statusCode).toBe(401);
    expect(
      (await app.inject({ url, cookies: { session: "other" } })).statusCode,
    ).toBe(404);
    const res = await app.inject({
      url,
      cookies: { session: "owner" },
      payloadAsStream: true,
    });
    expect(res.headers["content-type"]).toMatch(/text\/event-stream/);
    const events = res.stream()[Symbol.asyncIterator]();
    async function read() {
      const { value } = await events.next();
      return JSON.parse(value.toString().slice(6));
    }
    expect(await read()).toEqual({ revision: 1, others: 0, mcpMs: 0 });
    expect(() => repo.save("owner", p.id, 2, p.model)).toThrow(
      "newer revision",
    );
    repo.save("owner", p.id, 1, p.model, { actor: "grant" });
    const update = await read();
    expect(update.revision).toBe(2);
    expect(update.mcpMs).toBeGreaterThan(0);
    repo.db.prepare("DELETE FROM sessions").run();
    repo.save("owner", p.id, 2, p.model);
    expect((await events.next()).done).toBe(true);
  } finally {
    await app.close();
  }
});
