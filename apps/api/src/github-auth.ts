import { z } from "zod";

// GitHub OAuth apps return access tokens, not OIDC ID tokens. Read identity
// only from fixed authenticated API endpoints and never persist the token.
export async function githubIdentity(accessToken: unknown) {
  if (typeof accessToken !== "string" || !accessToken)
    throw Error("GitHub could not complete sign-in.");
  async function get(path: string) {
    const response = await fetch(`https://api.github.com${path}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/vnd.github+json",
        "User-Agent": "Limosa-Atlas",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      signal: AbortSignal.timeout(10000),
      redirect: "error",
    });
    if (!response.ok) throw Error("GitHub identity could not be verified.");
    return response.json();
  }
  const user = z
    .object({ id: z.number().int().positive().safe() })
    .parse(await get("/user"));
  const emails = z
    .array(
      z.object({
        email: z.string().email(),
        primary: z.boolean(),
        verified: z.boolean(),
      }),
    )
    .parse(await get("/user/emails?per_page=100"));
  const primary = emails.find((email) => email.primary && email.verified);
  if (!primary) throw Error("Verify your primary GitHub email first.");
  return { subject: `https://github.com|${user.id}`, email: primary.email };
}
