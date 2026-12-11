import { z } from "zod";
import type { Config } from "./config.js";

export function mailSender(value: string) {
  const match = /^([^<>\r\n]+)\s*<([^<>\r\n]+)>$/.exec(value);
  return {
    email: z
      .string()
      .email()
      .parse(match ? match[2].trim() : value.trim()),
    ...(match ? { name: match[1].trim() } : {}),
  };
}

export function mailConfigured(cfg: Config) {
  return !!(cfg.SCW_TEM_SECRET_KEY && cfg.SCW_TEM_PROJECT_ID);
}

export async function sendMail(
  cfg: Config,
  message: { to: string; subject: string; text: string; expires: number },
) {
  if (!mailConfigured(cfg))
    throw Object.assign(
      Error("Email sign-in is not configured. Local editing is available."),
      { statusCode: 503 },
    );
  // Fixed HTTPS endpoint, no redirects and no automatic retry: a timed-out POST
  // may already have queued mail. Never expose response bodies or credentials.
  try {
    const response = await fetch(
      `https://api.scaleway.com/transactional-email/v1alpha1/regions/${cfg.SCW_TEM_REGION}/emails`,
      {
        method: "POST",
        headers: {
          "X-Auth-Token": cfg.SCW_TEM_SECRET_KEY!,
          "Content-Type": "application/json",
        },
        redirect: "error",
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({
          project_id: cfg.SCW_TEM_PROJECT_ID,
          from: mailSender(cfg.MAIL_FROM),
          to: [{ email: message.to }],
          subject: message.subject,
          text: message.text,
          send_before: new Date(message.expires).toISOString(),
        }),
      },
    );
    if (!response.ok) throw Error("Scaleway rejected the request.");
    const result = z
      .object({ emails: z.array(z.object({ id: z.string().min(1) })).min(1) })
      .safeParse(await response.json());
    if (!result.success) throw Error("Missing mail acknowledgement.");
  } catch {
    throw Object.assign(
      Error("Email delivery is temporarily unavailable. Try again shortly."),
      { statusCode: 502 },
    );
  }
}
