import { readFileSync } from "node:fs";
import { parse } from "dotenv";
import { configSchema } from "../apps/api/src/config.js";

// Validate the file itself, without ambient credentials or printing its values.
try {
  const env = parse(readFileSync(process.argv[2] ?? ".env.production"));
  const result = configSchema.safeParse(env);
  if (!result.success) {
    throw Error(
      `Invalid settings: ${[...new Set(result.error.issues.map((i) => i.path.join(".")))].join(", ")}`,
    );
  }
  const cfg = result.data;
  const origin = new URL(cfg.PUBLIC_URL);
  if (
    env.NODE_ENV !== "production" ||
    origin.origin !== cfg.PUBLIC_URL ||
    origin.protocol !== "https:"
  )
    throw Error(
      "Set NODE_ENV=production and PUBLIC_URL to an HTTPS origin without a trailing slash.",
    );
  if (
    !env.SESSION_SECRET ||
    /^(local-development|REPLACE_)/.test(cfg.SESSION_SECRET)
  )
    throw Error("Set SESSION_SECRET to at least 32 random characters.");
  for (const provider of ["GOOGLE", "MICROSOFT", "GITHUB"] as const) {
    if (!!cfg[`${provider}_CLIENT_ID`] !== !!cfg[`${provider}_CLIENT_SECRET`])
      throw Error(
        `Set both ${provider}_CLIENT_ID and ${provider}_CLIENT_SECRET, or omit both.`,
      );
  }
  if (env.SMTP_URL)
    throw Error(
      "Configure Scaleway SCW_TEM_PROJECT_ID and SCW_TEM_SECRET_KEY; SMTP_URL is no longer supported.",
    );
  console.log(
    "Production environment structure valid. Provider credentials and email delivery are not tested.",
  );
} catch (error) {
  // File/URL parser errors may contain credentials; only emit our controlled messages.
  const message = (error as Error).message;
  console.error(
    /^(Invalid settings:|Set |GitHub sign-in|Configure )/.test(message)
      ? message
      : "Unable to validate production environment. Check the file and URL syntax.",
  );
  process.exitCode = 1;
}
