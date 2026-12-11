import { z } from "zod";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { Repository } from "./db.js";
import type { Config } from "./config.js";
import { hash, token } from "./auth.js";
const scopes = ["projects:read", "projects:write", "projects:create"];
const oauthError = (error: string, message: string) =>
  Object.assign(Error(message), { statusCode: 400, oauthError: error });
export function registerOAuth(
  app: FastifyInstance,
  repo: Repository,
  cfg: Config,
  requireSession: (req: FastifyRequest) => { account_id: string; csrf: string },
) {
  const db = repo.db;
  const resourceMetadata = async () => ({
    resource: `${cfg.PUBLIC_URL}/mcp`,
    authorization_servers: [cfg.PUBLIC_URL],
    bearer_methods_supported: ["header"],
    scopes_supported: ["projects:read", "projects:write", "projects:create"],
  });
  app.get("/.well-known/oauth-protected-resource", resourceMetadata);
  app.get("/.well-known/oauth-protected-resource/mcp", resourceMetadata);
  app.get("/.well-known/oauth-authorization-server", async () => ({
    issuer: cfg.PUBLIC_URL,
    authorization_endpoint: `${cfg.PUBLIC_URL}/oauth/authorize`,
    token_endpoint: `${cfg.PUBLIC_URL}/oauth/token`,
    registration_endpoint: `${cfg.PUBLIC_URL}/oauth/register`,
    revocation_endpoint: `${cfg.PUBLIC_URL}/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: ["projects:read", "projects:write", "projects:create"],
  }));
  app.post(
    "/oauth/register",
    { config: { rateLimit: { max: 10, timeWindow: "1 hour" } } },
    async (req, reply) => {
      const parsed = z
        .object({
          client_name: z.string().min(1).max(200).default("MCP client"),
          token_endpoint_auth_method: z.literal("none").default("none"),
          grant_types: z
            .array(z.enum(["authorization_code", "refresh_token"]))
            .min(1)
            .max(2)
            .refine(
              (types) =>
                types.includes("authorization_code") &&
                new Set(types).size === types.length,
            )
            .default(["authorization_code"]),
          response_types: z
            .array(z.literal("code"))
            .length(1)
            .default(["code"]),
          scope: z.string().optional(),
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
        .safeParse(req.body);
      if (!parsed.success)
        throw oauthError(
          parsed.error.issues.some((i) => i.path[0] === "redirect_uris")
            ? "invalid_redirect_uri"
            : "invalid_client_metadata",
          "Register a public authorization-code client with valid HTTPS or loopback redirect URIs, S256 PKCE and token_endpoint_auth_method none.",
        );
      const b = parsed.data;
      if (
        b.scope &&
        b.scope.split(" ").some((scope) => !scopes.includes(scope))
      )
        throw oauthError(
          "invalid_client_metadata",
          "Unsupported registration scope.",
        );
      const id = token();
      db.prepare("INSERT INTO oauth_clients VALUES(?,?,?)").run(
        id,
        b.client_name,
        JSON.stringify(b.redirect_uris),
      );
      db.prepare("INSERT INTO oauth_client_metadata VALUES(?,?)").run(
        id,
        JSON.stringify(b.grant_types),
      );
      reply
        .code(201)
        .header("Cache-Control", "no-store")
        .header("Pragma", "no-cache");
      return {
        client_id: id,
        client_id_issued_at: Math.floor(Date.now() / 1000),
        client_name: b.client_name,
        redirect_uris: b.redirect_uris,
        token_endpoint_auth_method: "none",
        grant_types: b.grant_types,
        response_types: ["code"],
        scope: scopes.join(" "),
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
    const parsed = querySchema.safeParse(input);
    if (!parsed.success)
      throw oauthError(
        "invalid_request",
        "Authorization requires a registered client, exact redirect URI, state, response_type code and S256 PKCE challenge.",
      );
    const q = parsed.data;
    const c = db
      .prepare("SELECT * FROM oauth_clients WHERE id=?")
      .get(q.client_id) as any;
    if (!c || !JSON.parse(c.redirects).includes(q.redirect_uri))
      throw oauthError(
        "invalid_request",
        "OAuth client or redirect is not registered.",
      );
    if (q.resource && q.resource !== `${cfg.PUBLIC_URL}/mcp`)
      throw oauthError("invalid_target", "Unknown resource.");
    if (
      q.scope
        .split(" ")
        .some(
          (s) =>
            !["projects:read", "projects:write", "projects:create"].includes(s),
        )
    )
      throw oauthError("invalid_scope", "Unsupported scope.");
    return { q, c };
  }
  app.get("/oauth/authorize", async (req, reply) => {
    const { q } = check(req.query);
    reply.header("Cache-Control", "no-store");
    return reply.redirect(
      "/?authorize=" + encodeURIComponent(JSON.stringify(q)),
    );
  });
  app.get("/api/oauth/consent", async (req) => {
    const { q, c } = check(req.query);
    let account: string | undefined;
    try {
      account = requireSession(req).account_id;
    } catch (error) {
      if ((error as any).statusCode !== 401) throw error;
    }
    return {
      clientName: c.name,
      scope: q.scope,
      projects: account ? repo.list(account) : [],
    };
  });
  app.post("/api/oauth/deny", async (req) => {
    const { q } = check(
      z.object({ request: z.unknown() }).parse(req.body).request,
    );
    const url = new URL(q.redirect_uri);
    url.searchParams.delete("code");
    url.searchParams.set("error", "access_denied");
    url.searchParams.set(
      "error_description",
      "The user cancelled authorization.",
    );
    url.searchParams.set("state", q.state);
    return { redirect: url.toString() };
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
    url.searchParams.delete("error");
    url.searchParams.delete("error_description");
    url.searchParams.set("code", code);
    url.searchParams.set("state", q.state);
    return { redirect: url.toString() };
  });
  app.post("/oauth/token", async (req, reply) => {
    reply.header("Cache-Control", "no-store").header("Pragma", "no-cache");
    if ((req.body as any)?.grant_type === "refresh_token") {
      const parsed = z
        .object({
          grant_type: z.literal("refresh_token"),
          client_id: z.string(),
          refresh_token: z.string(),
          resource: z.string().optional(),
          scope: z.string().optional(),
        })
        .safeParse(req.body);
      if (!parsed.success)
        throw oauthError(
          "invalid_request",
          "A client_id and refresh_token are required.",
        );
      const b = parsed.data;
      if (b.resource && b.resource !== `${cfg.PUBLIC_URL}/mcp`)
        throw oauthError("invalid_target", "Unknown resource.");
      const outcome = db.transaction(() => {
        const row = db
          .prepare(
            "SELECT t.*,g.client_id,g.scope,g.revoked FROM oauth_refresh_tokens t JOIN oauth_grants g ON g.id=t.grant_id WHERE t.hash=?",
          )
          .get(hash(b.refresh_token)) as any;
        if (
          !row ||
          row.client_id !== b.client_id ||
          row.revoked ||
          row.expires <= Date.now()
        )
          return { error: "invalid_grant" };
        if (row.used) {
          db.prepare("UPDATE oauth_grants SET revoked=1 WHERE id=?").run(
            row.grant_id,
          );
          return { error: "invalid_grant" };
        }
        if (b.scope && b.scope !== row.scope) return { error: "invalid_scope" };
        const access = token(),
          refresh = token();
        db.prepare("UPDATE oauth_refresh_tokens SET used=1 WHERE hash=?").run(
          hash(b.refresh_token),
        );
        db.prepare("INSERT INTO oauth_refresh_tokens VALUES(?,?,?,0)").run(
          hash(refresh),
          row.grant_id,
          row.expires,
        );
        db.prepare("INSERT INTO oauth_tokens VALUES(?,?,?)").run(
          hash(access),
          row.grant_id,
          Date.now() + 3600000,
        );
        return {
          access_token: access,
          refresh_token: refresh,
          token_type: "Bearer",
          expires_in: 3600,
          scope: row.scope,
        };
      })();
      if (outcome.error)
        throw oauthError(
          outcome.error,
          "The refresh token is expired, revoked or already used, or the scope differs. Start authorization again.",
        );
      return outcome;
    }
    const parsed = z
      .object({
        grant_type: z.literal("authorization_code"),
        client_id: z.string(),
        code: z.string(),
        code_verifier: z.string().regex(/^[A-Za-z0-9._~-]{43,128}$/),
        redirect_uri: z.string(),
        resource: z.string().optional(),
      })
      .safeParse(req.body);
    reply.header("Cache-Control", "no-store").header("Pragma", "no-cache");
    if (!parsed.success)
      throw oauthError(
        (req.body as any)?.grant_type !== "authorization_code"
          ? "unsupported_grant_type"
          : "invalid_request",
        "Use authorization_code with a valid code, client_id, redirect_uri and PKCE verifier.",
      );
    const b = parsed.data;
    if (b.resource && b.resource !== `${cfg.PUBLIC_URL}/mcp`)
      throw oauthError("invalid_target", "Unknown resource.");
    const raw = token();
    let grantedScope = "";
    let refreshToken: string | undefined;
    db.transaction(() => {
      const row = db
        .prepare(
          "SELECT c.*,g.client_id,g.revoked,g.scope FROM oauth_codes c JOIN oauth_grants g ON g.id=c.grant_id WHERE c.hash=? AND c.expires>?",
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
        throw oauthError(
          "invalid_grant",
          "Invalid or expired authorization code.",
        );
      grantedScope = row.scope;
      const metadata = db
        .prepare(
          "SELECT grant_types FROM oauth_client_metadata WHERE client_id=?",
        )
        .get(b.client_id) as { grant_types: string } | undefined;
      if (
        metadata &&
        JSON.parse(metadata.grant_types).includes("refresh_token")
      ) {
        refreshToken = token();
        db.prepare("INSERT INTO oauth_refresh_tokens VALUES(?,?,?,0)").run(
          hash(refreshToken),
          row.grant_id,
          Date.now() + 30 * 86400000,
        );
      }
      db.prepare("DELETE FROM oauth_codes WHERE hash=?").run(hash(b.code));
      db.prepare("INSERT INTO oauth_tokens VALUES(?,?,?)").run(
        hash(raw),
        row.grant_id,
        Date.now() + 3600000,
      );
    })();
    reply.header("Cache-Control", "no-store");
    return {
      access_token: raw,
      ...(refreshToken ? { refresh_token: refreshToken } : {}),
      token_type: "Bearer",
      expires_in: 3600,
      scope: grantedScope,
    };
  });
  app.post("/oauth/revoke", async (req) => {
    const b = z
      .object({ token: z.string(), client_id: z.string() })
      .parse(req.body);
    db.prepare(
      "UPDATE oauth_grants SET revoked=1 WHERE client_id=? AND id IN (SELECT grant_id FROM oauth_tokens WHERE hash=? UNION SELECT grant_id FROM oauth_refresh_tokens WHERE hash=?)",
    ).run(b.client_id, hash(b.token), hash(b.token));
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
