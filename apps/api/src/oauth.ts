import { z } from "zod";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Repository } from "./db.js";
import type { Config } from "./config.js";
import { hash, token } from "./auth.js";
export function registerOAuth(
  app: FastifyInstance,
  repo: Repository,
  cfg: Config,
  requireSession: (req: FastifyRequest) => { account_id: string; csrf: string },
) {
  const db = repo.db;
  app.get("/.well-known/oauth-protected-resource", async () => ({
    resource: `${cfg.PUBLIC_URL}/mcp`,
    authorization_servers: [cfg.PUBLIC_URL],
    scopes_supported: ["projects:read", "projects:write", "projects:create"],
  }));
  app.get("/.well-known/oauth-authorization-server", async () => ({
    issuer: cfg.PUBLIC_URL,
    authorization_endpoint: `${cfg.PUBLIC_URL}/oauth/authorize`,
    token_endpoint: `${cfg.PUBLIC_URL}/oauth/token`,
    registration_endpoint: `${cfg.PUBLIC_URL}/oauth/register`,
    revocation_endpoint: `${cfg.PUBLIC_URL}/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["projects:read", "projects:write", "projects:create"],
  }));
  app.post(
    "/oauth/register",
    { config: { rateLimit: { max: 10, timeWindow: "1 hour" } } },
    async (req) => {
      const b = z
        .object({
          client_name: z.string().min(1).max(200),
          redirect_uris: z
            .array(
              z
                .string()
                .url()
                .refine((s) => {
                  const u = new URL(s);
                  return (
                    !u.hash &&
                    !u.username &&
                    !u.password &&
                    (u.protocol === "https:" ||
                      (u.protocol === "http:" &&
                        ["127.0.0.1", "localhost", "[::1]"].includes(
                          u.hostname,
                        )))
                  );
                }),
            )
            .min(1)
            .max(10),
        })
        .parse(req.body);
      const id = token();
      db.prepare("INSERT INTO oauth_clients VALUES(?,?,?)").run(
        id,
        b.client_name,
        JSON.stringify(b.redirect_uris),
      );
      return {
        client_id: id,
        client_name: b.client_name,
        redirect_uris: b.redirect_uris,
        token_endpoint_auth_method: "none",
        grant_types: ["authorization_code"],
        response_types: ["code"],
      };
    },
  );
  const querySchema = z.object({
    client_id: z.string(),
    redirect_uri: z.string().url(),
    response_type: z.literal("code"),
    code_challenge: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
    code_challenge_method: z.literal("S256"),
    scope: z.string().default("projects:read"),
    state: z.string().max(2000),
    resource: z.string().optional(),
  });
  function check(input: unknown) {
    const q = querySchema.parse(input);
    const c = db
      .prepare("SELECT * FROM oauth_clients WHERE id=?")
      .get(q.client_id) as any;
    if (!c || !JSON.parse(c.redirects).includes(q.redirect_uri))
      throw Object.assign(
        Error("OAuth client or redirect is not registered."),
        { statusCode: 400 },
      );
    if (q.resource && q.resource !== `${cfg.PUBLIC_URL}/mcp`)
      throw Object.assign(Error("Unknown resource."), { statusCode: 400 });
    if (
      q.scope
        .split(" ")
        .some(
          (s) =>
            !["projects:read", "projects:write", "projects:create"].includes(s),
        )
    )
      throw Object.assign(Error("Unsupported scope."), { statusCode: 400 });
    return { q, c };
  }
  app.get("/oauth/authorize", async (req, reply) => {
    check(req.query);
    return reply.redirect(
      "/?authorize=" + encodeURIComponent(JSON.stringify(req.query)),
    );
  });
  app.get("/api/oauth/consent", async (req) => {
    requireSession(req);
    const { q, c } = check(req.query);
    return {
      clientName: c.name,
      scope: q.scope,
      projects: repo.list(requireSession(req).account_id),
    };
  });
  app.post("/api/oauth/consent", async (req) => {
    const s = requireSession(req);
    const b = z
      .object({ request: z.unknown(), projects: z.array(z.string()).max(1000) })
      .parse(req.body);
    const { q } = check(b.request);
    b.projects.forEach((id) => repo.get(s.account_id, id));
    const grant = token(),
      code = token();
    db.transaction(() => {
      db.prepare("INSERT INTO oauth_grants VALUES(?,?,?,?,?,0)").run(
        grant,
        s.account_id,
        q.client_id,
        JSON.stringify(b.projects),
        q.scope,
      );
      db.prepare("INSERT INTO oauth_codes VALUES(?,?,?,?,?)").run(
        hash(code),
        grant,
        q.code_challenge,
        q.redirect_uri,
        Date.now() + 5 * 60000,
      );
    })();
    const url = new URL(q.redirect_uri);
    url.searchParams.set("code", code);
    url.searchParams.set("state", q.state);
    return { redirect: url.toString() };
  });
  app.post("/oauth/token", async (req, reply) => {
    const b = z
      .object({
        grant_type: z.literal("authorization_code"),
        client_id: z.string(),
        code: z.string(),
        code_verifier: z.string().min(43).max(128),
        redirect_uri: z.string(),
        resource: z.string().optional(),
      })
      .parse(req.body);
    const raw = token();
    db.transaction(() => {
      const row = db
        .prepare(
          "SELECT c.*,g.client_id,g.revoked FROM oauth_codes c JOIN oauth_grants g ON g.id=c.grant_id WHERE c.hash=? AND c.expires>?",
        )
        .get(hash(b.code), Date.now()) as any;
      if (
        !row ||
        row.revoked ||
        row.client_id !== b.client_id ||
        row.challenge !== hash(b.code_verifier) ||
        row.redirect !== b.redirect_uri ||
        (b.resource && b.resource !== `${cfg.PUBLIC_URL}/mcp`)
      )
        throw Object.assign(Error("Invalid or expired authorization code."), {
          statusCode: 400,
        });
      db.prepare("DELETE FROM oauth_codes WHERE hash=?").run(hash(b.code));
      db.prepare("INSERT INTO oauth_tokens VALUES(?,?,?)").run(
        hash(raw),
        row.grant_id,
        Date.now() + 3600000,
      );
    })();
    reply.header("Cache-Control", "no-store");
    return { access_token: raw, token_type: "Bearer", expires_in: 3600 };
  });
  app.post("/oauth/revoke", async (req) => {
    const b = z
      .object({ token: z.string(), client_id: z.string() })
      .parse(req.body);
    db.prepare(
      "UPDATE oauth_grants SET revoked=1 WHERE client_id=? AND id IN (SELECT grant_id FROM oauth_tokens WHERE hash=?)",
    ).run(b.client_id, hash(b.token));
    return {};
  });
  app.get("/api/grants", async (req) =>
    db
      .prepare(
        "SELECT g.id,c.name,g.scope,g.projects FROM oauth_grants g JOIN oauth_clients c ON c.id=g.client_id WHERE g.account_id=? AND g.revoked=0",
      )
      .all(requireSession(req).account_id),
  );
  app.delete("/api/grants/:id", async (req) => {
    db.prepare(
      "UPDATE oauth_grants SET revoked=1 WHERE id=? AND account_id=?",
    ).run((req.params as any).id, requireSession(req).account_id);
    return { ok: true };
  });
  return (req: FastifyRequest) => {
    const raw = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    const row = raw
      ? (db
          .prepare(
            "SELECT g.* FROM oauth_tokens t JOIN oauth_grants g ON g.id=t.grant_id WHERE t.hash=? AND t.expires>? AND g.revoked=0",
          )
          .get(hash(raw), Date.now()) as any)
      : undefined;
    if (!row)
      throw Object.assign(Error("A valid MCP bearer token is required."), {
        statusCode: 401,
      });
    return {
      id: row.id,
      owner: row.account_id,
      projects: JSON.parse(row.projects) as string[],
      scopes: row.scope.split(" ") as string[],
    };
  };
}
export type Grant = {
  id: string;
  owner: string;
  projects: string[];
  scopes: string[];
};
