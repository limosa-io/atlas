import { githubIdentity } from "./github-auth.js";
import type { FastifyInstance, FastifyRequest, FastifyReply } from "fastify";
import { randomBytes, createHash, randomUUID } from "node:crypto";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { mailConfigured, sendMail } from "./mail.js";
import { z } from "zod";
import type { Config } from "./config.js";
import type { Repository } from "./db.js";
import { loginReturn, loginReturnSchema } from "./login-return.js";
export const token = () => randomBytes(32).toString("base64url");
export const hash = (s: string) =>
  createHash("sha256").update(s).digest("base64url");
export function registerAuth(
  app: FastifyInstance,
  repo: Repository,
  cfg: Config,
) {
  const db = repo.db;
  const cookie = {
    httpOnly: true,
    secure: cfg.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
  };
  const session = (req: FastifyRequest) =>
    db
      .prepare(
        "SELECT s.*,a.email FROM sessions s JOIN accounts a ON a.id=s.account_id WHERE hash=? AND expires>?",
      )
      .get(hash(req.cookies.session ?? ""), Date.now()) as
      { account_id: string; csrf: string; email: string } | undefined;
  const requireSession = (req: FastifyRequest) => {
    const s = session(req);
    if (!s)
      throw Object.assign(Error("Sign in to use cloud storage."), {
        statusCode: 401,
      });
    return s;
  };
  const makeSession = (reply: FastifyReply, account: string) => {
    const raw = token();
    db.prepare("INSERT INTO sessions VALUES(?,?,?,?)").run(
      hash(raw),
      account,
      token(),
      Date.now() + 7 * 86400000,
    );
    reply.setCookie("session", raw, { ...cookie, maxAge: 7 * 86400 });
  };
  const accountByEmail = (email: string) => {
    let a = db
      .prepare("SELECT id FROM accounts WHERE email=?")
      .get(email) as any;
    if (!a) {
      a = { id: randomUUID() };
      db.prepare("INSERT INTO accounts VALUES(?,?)").run(a.id, email);
    }
    return a.id as string;
  };
  app.addHook("onRequest", async (req) => {
    if (
      req.url.startsWith("/api/") &&
      !["GET", "HEAD", "OPTIONS"].includes(req.method)
    ) {
      if (req.headers.origin !== new URL(cfg.PUBLIC_URL).origin)
        throw Object.assign(Error("Request origin is not allowed."), {
          statusCode: 403,
        });
    }
  });
  app.addHook("preValidation", async (req) => {
    if (
      !req.url.startsWith("/api/") ||
      ["GET", "HEAD", "OPTIONS"].includes(req.method)
    )
      return;
    const s = session(req);
    const csrf =
      req.headers["x-csrf-token"] ??
      (req.url === "/api/auth/magic/consume"
        ? (req.body as any)?.csrf
        : undefined);
    if (s && csrf !== s.csrf)
      throw Object.assign(
        Error("Your session changed. Reload and try again."),
        { statusCode: 403 },
      );
  });
  app.get("/api/session", async (req) => {
    const s = session(req);
    return s ? { email: s.email, csrf: s.csrf } : { email: null };
  });
  app.post("/api/logout", async (req, reply) => {
    db.prepare("DELETE FROM sessions WHERE hash=?").run(
      hash(req.cookies.session ?? ""),
    );
    reply.clearCookie("session", cookie);
    return { ok: true };
  });
  app.post(
    "/api/auth/magic",
    { config: { rateLimit: { max: 5, timeWindow: "15 minutes" } } },
    async (req) => {
      const { email, returnTo } = z
        .object({
          email: z.string().email().max(320),
          returnTo: loginReturnSchema,
        })
        .parse(req.body);
      if (!mailConfigured(cfg))
        throw Object.assign(
          Error("Email sign-in is not configured. Local editing is available."),
          { statusCode: 503 },
        );
      // Reserve before sending. Failed/ambiguous attempts also consume budget so
      // retries cannot exceed the operator's monthly spending limit.
      const month = new Date().toISOString().slice(0, 7);
      const reserved =
        cfg.MAIL_MONTHLY_LIMIT > 0 &&
        db
          .prepare(
            "INSERT INTO mail_usage(month,attempts) VALUES(?,1) ON CONFLICT(month) DO UPDATE SET attempts=attempts+1 WHERE attempts < ? RETURNING attempts",
          )
          .get(month, cfg.MAIL_MONTHLY_LIMIT);
      if (!reserved)
        throw Object.assign(
          Error(
            "Email sign-in is temporarily unavailable. Choose another sign-in method.",
          ),
          { statusCode: 503 },
        );
      const raw = token();
      const expires = Date.now() + 15 * 60000;
      db.prepare("INSERT INTO login_tokens VALUES(?,?,?,?,?)").run(
        hash(raw),
        email.toLowerCase(),
        null,
        JSON.stringify({ returnTo }),
        expires,
      );
      try {
        await sendMail(cfg, {
          expires,
          to: email,
          subject: "Sign in to Limosa Atlas",
          text: `Open this link to sign in. It expires in 15 minutes and works once.\n${cfg.PUBLIC_URL}/api/auth/magic?token=${raw}`,
        });
      } catch (error) {
        db.prepare("DELETE FROM login_tokens WHERE hash=?").run(hash(raw));
        throw error;
      }
      return {
        message:
          "If delivery is available, a sign-in link will arrive shortly.",
      };
    },
  );
  // A GET displays a confirmation form so email link scanners cannot consume the token.
  app.get("/api/auth/magic", async (req, reply) => {
    const raw = z
      .object({ token: z.string().regex(/^[A-Za-z0-9_-]+$/) })
      .parse(req.query).token;
    const csrf = session(req)?.csrf ?? "";
    // CSRF tokens are generated base64url strings; escape for existing/test sessions too.
    const escapedCsrf = csrf.replace(
      /[&<>"']/g,
      (c) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[c]!,
    );
    reply
      .header("Cache-Control", "no-store")
      .type("text/html")
      .send(
        `<html lang="en"><title>Sign in</title><body><h1>Sign in to Limosa Atlas</h1><form action="/api/auth/magic/consume" method="post"><input type="hidden" name="token" value="${raw}"><input type="hidden" name="csrf" value="${escapedCsrf}"><button>Confirm sign-in</button></form></body></html>`,
      );
  });
  app.addContentTypeParser(
    "application/x-www-form-urlencoded",
    { parseAs: "string" },
    (_req, body, done) =>
      done(null, Object.fromEntries(new URLSearchParams(String(body)))),
  );
  app.post("/api/auth/magic/consume", async (req, reply) => {
    const raw = z.object({ token: z.string() }).parse(req.body).token;
    const login = db.transaction(() => {
      const row = db
        .prepare(
          "SELECT * FROM login_tokens WHERE hash=? AND email IS NOT NULL AND expires>?",
        )
        .get(hash(raw), Date.now()) as any;
      if (!row)
        throw Object.assign(
          Error("This link expired or was used. Request a new link."),
          { statusCode: 400 },
        );
      db.prepare("DELETE FROM login_tokens WHERE hash=?").run(hash(raw));
      return {
        account: accountByEmail(row.email),
        returnTo: loginReturn(row.payload),
      };
    })();
    makeSession(reply, login.account);
    return reply.redirect(login.returnTo);
  });
  const providerConfig = (provider: string) => {
    if (provider === "github")
      return {
        id: cfg.GITHUB_CLIENT_ID,
        secret: cfg.GITHUB_CLIENT_SECRET,
        discovery: null,
      };
    if (provider === "google")
      return {
        id: cfg.GOOGLE_CLIENT_ID,
        secret: cfg.GOOGLE_CLIENT_SECRET,
        discovery:
          "https://accounts.google.com/.well-known/openid-configuration",
      };
    if (provider === "microsoft")
      return {
        id: cfg.MICROSOFT_CLIENT_ID,
        secret: cfg.MICROSOFT_CLIENT_SECRET,
        discovery: `https://login.microsoftonline.com/${cfg.MICROSOFT_TENANT}/v2.0/.well-known/openid-configuration`,
      };
    throw Object.assign(Error("Unknown sign-in provider."), {
      statusCode: 404,
    });
  };
  const providerMetadata = async (discovery: string | null) =>
    discovery
      ? ((await fetch(discovery, { signal: AbortSignal.timeout(10000) }).then(
          (r) => r.json(),
        )) as any)
      : {
          authorization_endpoint: "https://github.com/login/oauth/authorize",
          token_endpoint: "https://github.com/login/oauth/access_token",
        };
  app.get("/api/auth/:provider", async (req, reply) => {
    const { provider } = req.params as any;
    const returnTo = loginReturnSchema.parse((req.query as any).returnTo);
    const p = providerConfig(provider);
    if (!p.id || !p.secret)
      throw Object.assign(
        Error(
          `${provider} sign-in is not configured. Local editing is available.`,
        ),
        { statusCode: 503 },
      );
    const meta = await providerMetadata(p.discovery);
    const state = token(),
      verifier = token(),
      nonce = token();
    const linking =
      (req.query as any).link === "true"
        ? requireSession(req).account_id
        : null;
    db.prepare("INSERT INTO login_tokens VALUES(?,?,?,?,?)").run(
      hash(state),
      null,
      linking,
      JSON.stringify({ provider, verifier, nonce, returnTo }),
      Date.now() + 600000,
    );
    reply.setCookie("login_state", state, { ...cookie, maxAge: 600 });
    const url = new URL(meta.authorization_endpoint);
    for (const [k, v] of Object.entries({
      client_id: p.id,
      response_type: "code",
      redirect_uri: `${cfg.PUBLIC_URL}/api/auth/${provider}/callback`,
      scope: provider === "github" ? "user:email" : "openid email profile",
      prompt: "select_account",
      state,
      nonce,
      code_challenge: hash(verifier),
      code_challenge_method: "S256",
    }))
      url.searchParams.set(k, v);
    return (req.query as Record<string, string>).format === "json"
      ? { redirect: url.toString() }
      : reply.redirect(url.toString());
  });
  app.get("/api/auth/:provider/callback", async (req, reply) => {
    const { provider } = req.params as any;
    const q = z
      .object({
        code: z.string().optional(),
        error: z.string().optional(),
        state: z.string(),
      })
      .refine(
        (q) => !!q.code !== !!q.error,
        "The provider must return either a code or an error.",
      )
      .parse(req.query);
    if (q.state !== req.cookies.login_state)
      throw Object.assign(Error("Sign-in state does not match. Start again."), {
        statusCode: 400,
      });
    const row = db
      .prepare(
        "DELETE FROM login_tokens WHERE hash=? AND expires>? RETURNING *",
      )
      .get(hash(q.state), Date.now()) as any;
    if (!row) throw Error("Sign-in request expired.");
    if (row.account_id && requireSession(req).account_id !== row.account_id)
      throw Error("Sign in to the account that started provider linking.");
    const data = JSON.parse(row.payload);
    if (data.provider !== provider) throw Error("Provider mismatch.");
    if (q.error) {
      reply.clearCookie("login_state", cookie);
      const target = new URL(loginReturn(row.payload), cfg.PUBLIC_URL);
      target.searchParams.set(
        "authError",
        q.error === "access_denied"
          ? "Sign-in was cancelled. You can try again or cancel this connection."
          : "The provider could not complete sign-in. Try again or choose another sign-in method.",
      );
      return reply.redirect(target.pathname + target.search);
    }
    try {
      const p = providerConfig(provider),
        meta = await providerMetadata(p.discovery);
      const response = await fetch(meta.token_endpoint, {
        signal: AbortSignal.timeout(10000),
        method: "POST",
        headers: { Accept: "application/json" },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code: q.code!,
          client_id: p.id!,
          client_secret: p.secret!,
          redirect_uri: `${cfg.PUBLIC_URL}/api/auth/${provider}/callback`,
          code_verifier: data.verifier,
        }),
      });
      if (!response.ok) throw Error("Provider could not complete sign-in.");
      const result = (await response.json()) as any;
      let email: string, subject: string;
      if (provider === "github") {
        ({ email, subject } = await githubIdentity(result.access_token));
      } else {
        const { payload } = await jwtVerify(
          result.id_token,
          createRemoteJWKSet(new URL(meta.jwks_uri)),
          { audience: p.id },
        );
        const expectedIssuer = meta.issuer.replace(
          "{tenantid}",
          String(payload.tid ?? ""),
        );
        if (
          payload.iss !== expectedIssuer ||
          payload.nonce !== data.nonce ||
          !payload.sub
        )
          throw Error("Provider identity could not be verified.");
        email = String(payload.email ?? payload.preferred_username ?? "");
        if (!z.string().email().safeParse(email).success)
          throw Error("Provider did not return an email address.");
        if (provider === "google" && payload.email_verified !== true)
          throw Error("Verify your provider email first.");
        subject = `${payload.iss}|${payload.sub}`;
      }
      const account = db.transaction(() => {
        const existing = db
          .prepare(
            "SELECT account_id FROM providers WHERE provider=? AND subject=?",
          )
          .get(provider, subject) as any;
        if (existing) {
          if (row.account_id && row.account_id !== existing.account_id)
            throw Error("This provider is linked to another account.");
          return existing.account_id;
        }
        if (
          !row.account_id &&
          db
            .prepare("SELECT id FROM accounts WHERE email=?")
            .get(email.toLowerCase())
        )
          throw Error(
            "Sign in to your existing account and link this provider from account settings.",
          );
        const id = row.account_id ?? accountByEmail(email.toLowerCase());
        db.prepare("INSERT INTO providers VALUES(?,?,?)").run(
          provider,
          subject,
          id,
        );
        return id;
      })();
      makeSession(reply, account);
      reply.clearCookie("login_state", cookie);
      return reply.redirect(loginReturn(row.payload));
    } catch (error) {
      req.log.warn(
        { message: (error as Error).message },
        "Provider sign-in failed",
      );
      reply.clearCookie("login_state", cookie);
      const target = new URL(loginReturn(row.payload), cfg.PUBLIC_URL);
      target.searchParams.set(
        "authError",
        (error as Error).message ===
          "Sign in to your existing account and link this provider from account settings."
          ? (error as Error).message
          : "Sign-in could not be completed. Try another method or cancel this connection.",
      );
      return reply.redirect(target.pathname + target.search);
    }
  });
  return { session, requireSession };
}
