import { afterEach, expect, it, vi } from "vitest";
import { configSchema } from "../apps/api/src/config.js";
import { buildApp } from "../apps/api/src/app.js";
import { hash } from "../apps/api/src/auth.js";

const settings = {
  NODE_ENV: "test",
  DATABASE_PATH: ":memory:",
  SCW_TEM_PROJECT_ID: "11111111-1111-4111-8111-111111111111",
  SCW_TEM_SECRET_KEY: "mail-secret",
  MAIL_FROM: "Limosa Atlas <no-reply@limosa.io>",
};
afterEach(() => vi.unstubAllGlobals());

it("validates complete Scaleway mail configuration", () => {
  expect(configSchema.safeParse({}).success).toBe(true);
  expect(configSchema.safeParse(settings).success).toBe(true);
  for (const invalid of [
    { ...settings, SCW_TEM_PROJECT_ID: undefined },
    { ...settings, SCW_TEM_SECRET_KEY: undefined },
    { ...settings, SCW_TEM_REGION: "../elsewhere" },
    { ...settings, MAIL_FROM: "bad sender" },
    { ...settings, MAIL_FROM: undefined },
  ])
    expect(configSchema.safeParse(invalid).success).toBe(false);
});

it.each(["success", "rejected", "timeout", "malformed", "disabled"])(
  "handles Scaleway mail %s without leaking credentials",
  async (outcome) => {
    const fetchMock = vi.fn(async () => {
      if (outcome === "timeout")
        throw Error("sensitive-provider-data mail-secret");
      if (outcome === "rejected")
        return new Response("sensitive-provider-data mail-secret", {
          status: 403,
        });
      return Response.json(
        outcome === "malformed"
          ? { emails: [] }
          : { emails: [{ id: "queued-id" }] },
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    const { app, repo } = await buildApp(
      configSchema.parse(
        outcome === "disabled"
          ? { NODE_ENV: "test", DATABASE_PATH: ":memory:" }
          : settings,
      ),
    );
    try {
      const response = await app.inject({
        method: "POST",
        url: "/api/auth/magic",
        headers: { origin: "http://localhost:5183" },
        payload: { email: "recipient@example.org" },
      });
      expect(response.statusCode).toBe(
        outcome === "success" ? 200 : outcome === "disabled" ? 503 : 502,
      );
      expect(response.body).not.toContain("mail-secret");
      expect(response.body).not.toContain("sensitive-provider-data");
      const count = repo.db
        .prepare("SELECT count(*) AS n FROM login_tokens")
        .get();
      expect(count).toEqual({ n: outcome === "success" ? 1 : 0 });
      expect(fetchMock).toHaveBeenCalledTimes(outcome === "disabled" ? 0 : 1);
      if (outcome === "success") {
        const [url, options] = (
          fetchMock.mock.calls as unknown as [string, RequestInit][]
        )[0];
        expect(url).toBe(
          "https://api.scaleway.com/transactional-email/v1alpha1/regions/fr-par/emails",
        );
        expect(options.method).toBe("POST");
        expect(options.headers).toEqual({
          "X-Auth-Token": "mail-secret",
          "Content-Type": "application/json",
        });
        expect(options.redirect).toBe("error");
        expect(options.signal).toBeInstanceOf(AbortSignal);
        const body = JSON.parse(options.body as string);
        expect(body.from).toEqual({
          email: "no-reply@limosa.io",
          name: "Limosa Atlas",
        });
        expect(body.to).toEqual([{ email: "recipient@example.org" }]);
        expect(body.project_id).toBe(settings.SCW_TEM_PROJECT_ID);
        const token = body.text.match(/token=([\w-]+)/)[1];
        const row = repo.db
          .prepare("SELECT expires FROM login_tokens WHERE hash=?")
          .get(hash(token)) as any;
        expect(body.send_before).toBe(new Date(row.expires).toISOString());
      }
    } finally {
      await app.close();
    }
  },
);

it("persists the monthly mail budget and rejects excess attempts before calling Scaleway", async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(Response.json({ emails: [{ id: "queued" }] }));
  vi.stubGlobal("fetch", fetchMock);
  const { app, repo } = await buildApp(
    configSchema.parse({ ...settings, MAIL_MONTHLY_LIMIT: 1 }),
  );
  try {
    const request = {
      method: "POST" as const,
      url: "/api/auth/magic",
      headers: { origin: "http://localhost:5183" },
      payload: { email: "recipient@example.org" },
    };
    expect((await app.inject(request)).statusCode).toBe(200);
    expect((await app.inject(request)).statusCode).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(repo.db.prepare("SELECT attempts FROM mail_usage").get()).toEqual({
      attempts: 1,
    });
  } finally {
    await app.close();
  }
});
