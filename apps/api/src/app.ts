import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import staticFiles from "@fastify/static";
import { hostHeaderValidation } from "@modelcontextprotocol/fastify";
import Fastify from "fastify";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { modelSchema } from "../../../packages/core/src/model.js";
import { registerAuth } from "./auth.js";
import type { Config } from "./config.js";
import { openDatabase, repository } from "./db.js";
import { liveProjects } from "./live-projects.js";
import { registerMcp } from "./mcp.js";
import { registerOAuth } from "./oauth.js";
import { projectService } from "./projects.js";
export async function buildApp(cfg: Config) {
  const app = Fastify({
    trustProxy: cfg.TRUST_PROXY_HOPS === 1 ? (_address, hop) => hop < 1 : false,
    bodyLimit: cfg.BODY_LIMIT,
    disableRequestLogging: cfg.NODE_ENV === "production",
    logger: {
      redact: [
        "req.headers.authorization",
        "req.headers.cookie",
        "req.body",
        "res.headers.set-cookie",
      ],
      serializers: {
        req: (req) => ({ method: req.method, url: req.url?.split("?")[0] }),
      },
    },
  });
  app.addHook(
    "onRequest",
    hostHeaderValidation([
      new URL(cfg.PUBLIC_URL).hostname,
      "localhost",
      "127.0.0.1",
    ]),
  );
  const live = liveProjects();
  const repo = repository(openDatabase(cfg.DATABASE_PATH), live.activity);
  const projects = projectService(repo);
  await app.register(cookie, { secret: cfg.SESSION_SECRET });
  await app.register(rateLimit, { max: 120, timeWindow: "1 minute" });
  app.setErrorHandler((error, req, reply) => {
    const status =
      error instanceof z.ZodError ? 400 : ((error as any).statusCode ?? 500);
    if (status >= 500)
      req.log.error({ message: (error as Error).message }, "Request failed");
    if ((error as any).oauthError)
      return reply
        .code(status)
        .header("Cache-Control", "no-store")
        .send({
          error: (error as any).oauthError,
          error_description: (error as Error).message,
          message: (error as Error).message,
        });
    reply.code(status).send({
      error: (error as any).code ?? "request-failed",
      message:
        status === 500
          ? "The request failed. Try again or check server configuration."
          : (error as Error).message,
    });
  });
  const auth = registerAuth(app, repo, cfg);
  const authorize = registerOAuth(app, repo, cfg, auth.requireSession);
  live.register(app, repo, auth.session);
  registerMcp(app, repo, authorize, cfg.PUBLIC_URL, live.activity);
  app.addHook("onSend", async (req, reply, payload) => {
    if (/^\/(?:oauth\/|api\/(?:auth\/|oauth\/|session|grants))/.test(req.url))
      reply.header("Cache-Control", "no-store");
    reply
      .header("X-Content-Type-Options", "nosniff")
      .header("Referrer-Policy", "no-referrer")
      .header(
        "Content-Security-Policy",
        "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; frame-ancestors 'self'; base-uri 'self'; form-action 'self'",
      );
    return payload;
  });
  app.get("/api/health", async () => ({ ok: true }));
  app.get("/api/projects", async (req) => ({
    projects: repo.list(auth.requireSession(req).account_id),
  }));
  app.post("/api/projects", async (req, reply) =>
    reply
      .code(201)
      .send(
        projects.create(
          auth.requireSession(req).account_id,
          modelSchema.parse((req.body as any)?.model),
        ),
      ),
  );
  app.get("/api/projects/:id", async (req) =>
    repo.get(auth.requireSession(req).account_id, (req.params as any).id),
  );
  app.put("/api/projects/:id", async (req) => {
    const b = z
      .object({
        expectedRevision: z.number().int().positive(),
        model: modelSchema,
      })
      .parse(req.body);
    return projects.replace(
      auth.requireSession(req).account_id,
      (req.params as any).id,
      b.expectedRevision,
      b.model,
    );
  });
  app.delete("/api/projects/:id", async (req) => {
    const b = z
      .object({ expectedRevision: z.number().int().positive() })
      .parse(req.body);
    repo.delete(
      auth.requireSession(req).account_id,
      (req.params as any).id,
      b.expectedRevision,
    );
    return { ok: true };
  });
  if (existsSync("dist/web")) {
    await app.register(staticFiles, { root: resolve("dist/web") });
    app.setNotFoundHandler((req, reply) =>
      req.url.startsWith("/api/")
        ? reply.code(404).send({ error: "not-found" })
        : reply.sendFile("index.html"),
    );
  }
  app.addHook("onClose", async () => repo.db.close());
  return { app, repo };
}
