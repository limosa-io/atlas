import { config as dotenv } from "dotenv";
import { z } from "zod";
export const configSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  PUBLIC_URL: z.string().url().default("http://localhost:5183"),
  DATABASE_PATH: z.string().default("data/archimate.sqlite"),
  SESSION_SECRET: z
    .string()
    .min(32)
    .default("local-development-only-secret-change-before-deploy"),
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_CLIENT_ID: z.string().optional(),
  MICROSOFT_CLIENT_SECRET: z.string().optional(),
  MICROSOFT_TENANT: z
    .string()
    .regex(/^[a-zA-Z0-9.-]+$/)
    .default("common"),
  SMTP_URL: z.string().optional(),
  MAIL_FROM: z.string().default("Limosa Atlas <no-reply@example.com>"),
  BODY_LIMIT: z.coerce.number().positive().max(50000000).default(25000000),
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
