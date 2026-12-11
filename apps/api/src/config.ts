import { config as dotenv } from "dotenv";
import { z } from "zod";
import { mailSender } from "./mail.js";
export const processingLimitsSchema = z.object({
  MODEL_WORKERS: z.coerce.number().int().min(1).max(2).default(2),
  MODEL_QUEUE_LIMIT: z.coerce.number().int().min(0).max(20).default(2),
});
export const configSchema = z
  .object({
    ...processingLimitsSchema.shape,
    NODE_ENV: z
      .enum(["development", "test", "production"])
      .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(3001),
    PUBLIC_URL: z.string().url().default("http://localhost:5183"),
    DATABASE_PATH: z.string().default("data/archimate.sqlite"),
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(1).default(0),
    SESSION_SECRET: z
      .string()
      .min(32)
      .default("local-development-only-secret-change-before-deploy"),
    GITHUB_CLIENT_ID: z.string().optional(),
    GITHUB_CLIENT_SECRET: z.string().optional(),
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    MICROSOFT_CLIENT_ID: z.string().optional(),
    MICROSOFT_CLIENT_SECRET: z.string().optional(),
    MICROSOFT_TENANT: z
      .string()
      .regex(/^[a-zA-Z0-9.-]+$/)
      .default("common"),
    SCW_TEM_SECRET_KEY: z.string().min(1).optional(),
    SCW_TEM_PROJECT_ID: z.string().uuid().optional(),
    MAIL_MONTHLY_LIMIT: z.coerce.number().int().min(0).default(300),
    SCW_TEM_REGION: z.enum(["fr-par"]).default("fr-par"),
    MAIL_FROM: z.string().default("Limosa Atlas <no-reply@example.com>"),
    BODY_LIMIT: z.coerce.number().positive().max(50000000).default(25000000),
  })
  .superRefine((cfg, ctx) => {
    if (!!cfg.SCW_TEM_SECRET_KEY !== !!cfg.SCW_TEM_PROJECT_ID)
      ctx.addIssue({
        code: "custom",
        path: ["SCW_TEM_PROJECT_ID"],
        message: "Set both SCW_TEM_PROJECT_ID and SCW_TEM_SECRET_KEY.",
      });
    if (cfg.SCW_TEM_SECRET_KEY || cfg.SCW_TEM_PROJECT_ID) {
      try {
        if (mailSender(cfg.MAIL_FROM).email.endsWith("@example.com"))
          throw Error();
      } catch {
        ctx.addIssue({
          code: "custom",
          path: ["MAIL_FROM"],
          message: "Set a valid sender on your verified Scaleway domain.",
        });
      }
    }
  });
export type Config = z.infer<typeof configSchema>;
export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const production = env.NODE_ENV === "production";
  dotenv({
    path: production ? ".env.production" : ".env",
    processEnv: env,
    override: false,
    quiet: true,
  });
  const config = configSchema.parse(env);
  if (
    config.NODE_ENV === "production" &&
    (!config.PUBLIC_URL.startsWith("https://") ||
      /^(local-development|REPLACE_)/.test(config.SESSION_SECRET))
  )
    throw Error(
      "Production requires an HTTPS public URL and a unique SESSION_SECRET of at least 32 characters.",
    );
  return config;
}
