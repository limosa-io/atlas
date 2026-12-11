import { generateKeyPair, exportJWK, SignJWT } from "jose";
import Database from "better-sqlite3";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDatabase } from "../apps/api/src/db.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildApp } from "../apps/api/src/app.js";
import { configSchema } from "../apps/api/src/config.js";
import { hash } from "../apps/api/src/auth.js";
import { emptyModel } from "../packages/core/src/model.js";
import { loginReturnSchema } from "../apps/api/src/login-return.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

async function setup() {
  const ctx = await buildApp(
    configSchema.parse({
      DATABASE_PATH: ":memory:",
      NODE_ENV: "test",
      SCW_TEM_PROJECT_ID: "11111111-1111-4111-8111-111111111111",
      SCW_TEM_SECRET_KEY: "test-mail-secret",
      MAIL_FROM: "Limosa Atlas <no-reply@limosa.io>",
      GOOGLE_CLIENT_ID: "google-id",
      GOOGLE_CLIENT_SECRET: "google-secret",
    }),
  );
  ctx.repo.db
    .prepare("INSERT INTO accounts VALUES(?,?)")
    .run("owner", "owner@example.org");
  ctx.repo.db
    .prepare("INSERT INTO sessions VALUES(?,?,?,?)")
    .run(hash("session"), "owner", "csrf", Date.now() + 60000);
  const project = ctx.repo.create("owner", emptyModel());
  const registered = await ctx.app.inject({
    method: "POST",
    url: "/oauth/register",
    payload: {
      client_name: "Test assistant",
      redirect_uris: ["http://127.0.0.1:8123/callback"],
      grant_types: ["authorization_code", "refresh_token"],
      token_endpoint_auth_method: "none",
    },
  });
  expect(registered.statusCode).toBe(201);
  const client = registered.json();
  const verifier = "a".repeat(43);
  const request = {
    client_id: client.client_id,
    redirect_uri: client.redirect_uris[0],
    response_type: "code",
    code_challenge: hash(verifier),
    code_challenge_method: "S256",
    scope: "projects:read projects:write",
    state: "test-state",
    resource: "http://localhost:5183/mcp",
  };
  const headers = {
    origin: "http://localhost:5183",
    cookie: "session=session",
    "x-csrf-token": "csrf",
  };
  const returnTo = "/?authorize=" + encodeURIComponent(JSON.stringify(request));
  async function access() {
    const consent = await ctx.app.inject({
      method: "POST",
      url: "/api/oauth/consent",
      headers,
      payload: { request, projects: [project.id] },
    });
    const code = new URL(consent.json().redirect).searchParams.get("code")!;
    const response = await ctx.app.inject({
      method: "POST",
      url: "/oauth/token",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        client_id: client.client_id,
        redirect_uri: request.redirect_uri,
        code_verifier: verifier,
        resource: request.resource,
      }).toString(),
    });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    return response.json();
  }
  return { ...ctx, client, project, request, headers, returnTo, access };
}

describe("MCP authorization", () => {
  it("discovers endpoints, registers public clients and returns standard metadata errors", async () => {
    const { app } = await setup();
    try {
      const metadata = (
        await app.inject("/.well-known/oauth-authorization-server")
      ).json();
      expect(metadata.registration_endpoint).toContain("/oauth/register");
      expect(metadata.grant_types_supported).toContain("refresh_token");
      expect(
        (await app.inject("/.well-known/oauth-protected-resource/mcp")).json()
          .resource,
      ).toBe("http://localhost:5183/mcp");
      const post = (payload: any) =>
        app.inject({ method: "POST", url: "/oauth/register", payload });
      const minimal = await post({
        redirect_uris: ["https://client.example/callback"],
      });
      expect(minimal.statusCode).toBe(201);
      expect(minimal.json()).toMatchObject({
        client_name: "MCP client",
        token_endpoint_auth_method: "none",
      });
      for (const uri of [
        "http://client.example/callback",
        "https://client.example/#fragment",
        "https://user:pass@client.example/callback",
        "javascript:alert(1)",
      ]) {
        expect((await post({ redirect_uris: [uri] })).json().error).toBe(
          "invalid_redirect_uri",
        );
      }
      expect(
        (
          await post({
            redirect_uris: ["https://client.example/callback"],
            token_endpoint_auth_method: "client_secret_basic",
          })
        ).json().error,
      ).toBe("invalid_client_metadata");
      expect(
        (
          await post({
            redirect_uris: ["https://client.example/callback"],
            grant_types: ["password"],
          })
        ).json().error,
      ).toBe("invalid_client_metadata");
    } finally {
      await app.close();
    }
  });
  it("shows valid client details without login, never exposes projects and cancels without issuing a grant", async () => {
    const { app, repo, request, headers, returnTo } = await setup();
    try {
      for (const h of [{}, headers]) {
        const start = await app.inject({
          url: "/oauth/authorize?" + new URLSearchParams(request),
          headers: h,
        });
        expect(start.headers.location).toBe(returnTo);
      }
      const info = await app.inject(
        "/api/oauth/consent?" + new URLSearchParams(request),
      );
      expect(info.statusCode).toBe(200);
      expect(info.json()).toMatchObject({
        clientName: "Test assistant",
        projects: [],
      });
      const deny = await app.inject({
        method: "POST",
        url: "/api/oauth/deny",
        headers: { origin: headers.origin },
        payload: { request },
      });
      const callback = new URL(deny.json().redirect);
      expect(callback.searchParams.get("error")).toBe("access_denied");
      expect(callback.searchParams.get("state")).toBe(request.state);
      expect(
        repo.db.prepare("SELECT count(*) AS n FROM oauth_grants").get(),
      ).toEqual({ n: 0 });
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/oauth/deny",
            headers: { origin: headers.origin },
            payload: {
              request: { ...request, redirect_uri: "https://evil.example/" },
            },
          })
        ).statusCode,
      ).toBe(400);
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/oauth/consent",
            headers: { origin: headers.origin },
            payload: { request, projects: [] },
          })
        ).statusCode,
      ).toBe(401);
    } finally {
      await app.close();
    }
  });
  it("rotates refresh tokens, rejects wrong clients/resources/scopes and revokes a replayed grant", async () => {
    const { app, repo, client, access } = await setup();
    try {
      const initial = await access();
      expect(initial.refresh_token).toBeTruthy();
      const refresh = (extra = {}) =>
        app.inject({
          method: "POST",
          url: "/oauth/token",
          payload: {
            grant_type: "refresh_token",
            client_id: client.client_id,
            refresh_token: initial.refresh_token,
            ...extra,
          },
        });
      expect((await refresh({ client_id: "wrong" })).json().error).toBe(
        "invalid_grant",
      );
      expect(
        (await refresh({ resource: "https://evil.example" })).json().error,
      ).toBe("invalid_target");
      expect((await refresh({ scope: "projects:create" })).json().error).toBe(
        "invalid_scope",
      );
      const renewed = (await refresh()).json();
      expect(renewed.refresh_token).toBeTruthy();
      expect(renewed.refresh_token).not.toBe(initial.refresh_token);
      expect((await refresh()).json().error).toBe("invalid_grant");
      expect(repo.db.prepare("SELECT revoked FROM oauth_grants").get()).toEqual(
        { revoked: 1 },
      );
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/mcp",
            headers: { authorization: `Bearer ${renewed.access_token}` },
            payload: {},
          })
        ).statusCode,
      ).toBe(401);
    } finally {
      await app.close();
    }
  });
  it("revokes refresh tokens and rejects expiry without extending the grant lifetime", async () => {
    const { app, repo, client, access } = await setup();
    try {
      const first = await access();
      await app.inject({
        method: "POST",
        url: "/oauth/revoke",
        payload: { client_id: client.client_id, token: first.refresh_token },
      });
      const refresh = (token: string) =>
        app.inject({
          method: "POST",
          url: "/oauth/token",
          payload: {
            grant_type: "refresh_token",
            client_id: client.client_id,
            refresh_token: token,
          },
        });
      expect((await refresh(first.refresh_token)).json().error).toBe(
        "invalid_grant",
      );
      const second = await access();
      repo.db
        .prepare("UPDATE oauth_refresh_tokens SET expires=0 WHERE hash=?")
        .run(hash(second.refresh_token));
      expect((await refresh(second.refresh_token)).json().error).toBe(
        "invalid_grant",
      );
    } finally {
      await app.close();
    }
  });
  it("preserves pending authorization through an emailed sign-in link, including an existing session", async () => {
    const { app, headers, returnTo } = await setup();
    try {
      const mailFetch = vi
        .fn()
        .mockResolvedValue(Response.json({ emails: [{ id: "queued" }] }));
      vi.stubGlobal("fetch", mailFetch);
      const sent = await app.inject({
        method: "POST",
        url: "/api/auth/magic",
        headers,
        payload: { email: "owner@example.org", returnTo },
      });
      expect(sent.statusCode).toBe(200);
      const raw = JSON.parse(mailFetch.mock.calls[0][1].body).text.match(
        /token=([\w-]+)/,
      )[1];
      const confirmation = await app.inject({
        url: "/api/auth/magic?token=" + raw,
        headers,
      });
      expect(confirmation.body).toContain('name="csrf" value="csrf"');
      const consume = await app.inject({
        method: "POST",
        url: "/api/auth/magic/consume",
        headers: {
          origin: headers.origin,
          cookie: headers.cookie,
          "content-type": "application/x-www-form-urlencoded",
        },
        payload: new URLSearchParams({ token: raw, csrf: "csrf" }).toString(),
      });
      expect(consume.statusCode).toBe(302);
      expect(consume.headers.location).toBe(returnTo);
      expect(consume.headers["set-cookie"]).toBeTruthy();
      expect(
        (
          await app.inject({
            method: "POST",
            url: "/api/auth/magic",
            headers,
            payload: { email: "owner@example.org", returnTo: "//evil.example" },
          })
        ).statusCode,
      ).toBe(400);
    } finally {
      await app.close();
    }
  });
  it("returns provider cancellation to the login screen and checks provider state", async () => {
    const { app, repo, returnTo } = await setup();
    try {
      vi.stubGlobal(
        "fetch",
        vi.fn().mockResolvedValue({
          json: async () => ({
            authorization_endpoint: "https://provider.example/authorize",
          }),
        }),
      );
      const start = await app.inject(
        "/api/auth/google?format=json&returnTo=" + encodeURIComponent(returnTo),
      );
      const state = new URL(start.json().redirect).searchParams.get("state")!;
      expect(
        JSON.parse(
          (
            repo.db
              .prepare("SELECT payload FROM login_tokens WHERE hash=?")
              .get(hash(state)) as any
          ).payload,
        ).returnTo,
      ).toBe(returnTo);
      const denied = await app.inject({
        url: "/api/auth/google/callback?error=access_denied&state=" + state,
        headers: { cookie: `login_state=${state}` },
      });
      expect(denied.statusCode).toBe(302);
      const target = new URL(denied.headers.location!, "http://localhost:5183");
      expect(target.searchParams.get("authorize")).toBe(
        new URL(returnTo, "http://localhost:5183").searchParams.get(
          "authorize",
        ),
      );
      expect(target.searchParams.get("authError")).toContain("cancelled");
      expect(
        (
          await app.inject({
            url: "/api/auth/google/callback?error=access_denied&state=" + state,
          })
        ).statusCode,
      ).toBe(400);
    } finally {
      await app.close();
    }
  });
  it("resumes authorization after a verified provider sign-in", async () => {
    const { app, repo, returnTo } = await setup();
    try {
      const { publicKey, privateKey } = await generateKeyPair("RS256");
      const jwk = {
        ...(await exportJWK(publicKey)),
        kid: "provider-key",
        alg: "RS256",
        use: "sig",
      };
      let idToken = "";
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: any) => {
          const address = String(url);
          const body = address.includes("openid-configuration")
            ? {
                issuer: "https://provider.example",
                authorization_endpoint: "https://provider.example/authorize",
                token_endpoint: "https://provider.example/token",
                jwks_uri: "https://provider.example/jwks",
              }
            : address.endsWith("/jwks")
              ? { keys: [jwk] }
              : { id_token: idToken };
          return new Response(JSON.stringify(body), {
            headers: { "content-type": "application/json" },
          });
        }),
      );
      const start = await app.inject(
        "/api/auth/google?format=json&returnTo=" + encodeURIComponent(returnTo),
      );
      const state = new URL(start.json().redirect).searchParams.get("state")!;
      const data = JSON.parse(
        (
          repo.db
            .prepare("SELECT payload FROM login_tokens WHERE hash=?")
            .get(hash(state)) as any
        ).payload,
      );
      idToken = await new SignJWT({
        nonce: data.nonce,
        email: "provider@example.org",
        email_verified: true,
      })
        .setProtectedHeader({ alg: "RS256", kid: "provider-key" })
        .setIssuer("https://provider.example")
        .setAudience("google-id")
        .setSubject("provider-user")
        .setExpirationTime("5m")
        .sign(privateKey);
      const callback = await app.inject({
        url: "/api/auth/google/callback?code=provider-code&state=" + state,
        headers: { cookie: `login_state=${state}` },
      });
      expect(callback.statusCode).toBe(302);
      expect(callback.headers.location).toBe(returnTo);
      expect(callback.headers["set-cookie"]).toBeTruthy();
      const retry = await app.inject(
        "/api/auth/google?format=json&returnTo=" + encodeURIComponent(returnTo),
      );
      const retryState = new URL(retry.json().redirect).searchParams.get(
        "state",
      )!;
      // The old signed token has the wrong nonce for this new attempt.
      const failed = await app.inject({
        url: "/api/auth/google/callback?code=bad-code&state=" + retryState,
        headers: { cookie: `login_state=${retryState}` },
      });
      expect(failed.statusCode).toBe(302);
      expect(
        new URL(
          failed.headers.location!,
          "http://localhost:5183",
        ).searchParams.get("authError"),
      ).toContain("could not be completed");

      expect(
        repo.db
          .prepare("SELECT email FROM accounts WHERE email=?")
          .get("provider@example.org"),
      ).toBeTruthy();
    } finally {
      await app.close();
    }
  });
  it("upgrades a version-one database without replacing existing clients", () => {
    const dir = mkdtempSync(join(tmpdir(), "atlas-oauth-migration-"));
    const path = join(dir, "database.sqlite");
    try {
      const old = new Database(path);
      old.exec(readFileSync("migrations/0001.sql", "utf8"));
      old.exec(
        "CREATE TABLE schema_migrations(version INTEGER PRIMARY KEY); INSERT INTO schema_migrations VALUES(1)",
      );
      old
        .prepare("INSERT INTO oauth_clients VALUES(?,?,?)")
        .run("old-client", "Existing client", "[]");
      old.close();
      const db = openDatabase(path);
      expect(
        db
          .prepare("SELECT name FROM oauth_clients WHERE id='old-client'")
          .get(),
      ).toEqual({ name: "Existing client" });
      expect(
        db
          .prepare("SELECT version FROM schema_migrations ORDER BY version")
          .all(),
      ).toEqual([{ version: 1 }, { version: 2 }, { version: 3 }]);
      db.close();
      openDatabase(path).close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
  it("allows only editor-local sign-in return locations", () => {
    for (const bad of [
      "https://evil.example/",
      "//evil.example/",
      "/\\evil.example",
      "/api/projects",
      "/#redirect",
      "/\nevil",
    ])
      expect(loginReturnSchema.safeParse(bad).success).toBe(false);
    expect(loginReturnSchema.parse("/?authorize=test")).toBe(
      "/?authorize=test",
    );
  });
});
