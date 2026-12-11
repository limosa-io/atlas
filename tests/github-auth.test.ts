import { afterEach, expect, it, vi } from "vitest";
import { buildApp } from "../apps/api/src/app.js";
import { configSchema } from "../apps/api/src/config.js";
import { hash } from "../apps/api/src/auth.js";

afterEach(() => vi.unstubAllGlobals());

it("GitHub binds state/PKCE, verifies email, resumes login, rejects replay and requires explicit linking", async () => {
  const { app, repo } = await buildApp(
    configSchema.parse({
      NODE_ENV: "test",
      DATABASE_PATH: ":memory:",
      GITHUB_CLIENT_ID: "client",
      GITHUB_CLIENT_SECRET: "secret",
    }),
  );
  let verified = true;
  let githubId = 123;
  let expectedChallenge = "";
  const fetchMock = vi.fn(async (url: any, options: any) => {
    if (String(url).endsWith("/access_token")) {
      expect(hash(options.body.get("code_verifier"))).toBe(expectedChallenge);
      expect(options.body.get("client_secret")).toBe("secret");
      expect(options.body.get("redirect_uri")).toBe(
        "http://localhost:5183/api/auth/github/callback",
      );
      return Response.json({ access_token: "github-token" });
    }
    expect(options.headers.Authorization).toBe("Bearer github-token");
    if (String(url).endsWith("/user"))
      return Response.json({ id: githubId, email: null });
    if (String(url).endsWith("/user/emails?per_page=100"))
      return Response.json([
        { email: "person@example.org", primary: true, verified },
      ]);
    throw Error("Unexpected request");
  });
  vi.stubGlobal("fetch", fetchMock);
  async function start(link = false) {
    const response = await app.inject({
      url: `/api/auth/github?format=json&returnTo=${encodeURIComponent("/?authorize=test")}${link ? "&link=true" : ""}`,
      headers: link ? { cookie: "session=owner-session" } : {},
    });
    expect(response.statusCode).toBe(200);
    const url = new URL(response.json().redirect);
    expect(url.origin).toBe("https://github.com");
    expect(url.searchParams.get("scope")).toBe("user:email");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expectedChallenge = url.searchParams.get("code_challenge")!;
    return url.searchParams.get("state")!;
  }
  async function callback(state: string, extraCookie = "") {
    return app.inject({
      url: `/api/auth/github/callback?code=code&state=${state}`,
      headers: { cookie: `login_state=${state}${extraCookie}` },
    });
  }
  try {
    const state = await start();
    const wrongCookie = await app.inject({
      url: `/api/auth/github/callback?code=code&state=${state}`,
      headers: { cookie: "login_state=wrong" },
    });
    expect(wrongCookie.statusCode).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
    const response = await callback(state);
    expect(response.headers.location).toBe("/?authorize=test");
    expect(response.cookies.some((c) => c.name === "session")).toBe(true);
    expect(
      repo.db
        .prepare("SELECT subject FROM providers WHERE provider='github'")
        .get(),
    ).toEqual({ subject: "https://github.com|123" });
    const calls = fetchMock.mock.calls.length;
    expect((await callback(state)).statusCode).not.toBe(302);
    expect(fetchMock.mock.calls.length).toBe(calls);
    // A changed login name/email profile does not change the stable numeric identity.
    expect((await callback(await start())).headers.location).toBe(
      "/?authorize=test",
    );
    githubId = 456;
    verified = false;
    expect((await callback(await start())).headers.location).toContain(
      "authError=",
    );
    verified = true;
    const collision = await callback(await start());
    expect(
      decodeURIComponent(collision.headers.location!.replaceAll("+", " ")),
    ).toContain("link this provider");
    const account = repo.db
      .prepare("SELECT id FROM accounts WHERE email=?")
      .get("person@example.org") as any;
    repo.db
      .prepare("INSERT INTO sessions VALUES(?,?,?,?)")
      .run(hash("owner-session"), account.id, "csrf", Date.now() + 60000);
    expect(
      (await callback(await start(true), "; session=owner-session")).headers
        .location,
    ).toBe("/?authorize=test");
    const cancelledState = await start();
    const denied = await app.inject({
      url: `/api/auth/github/callback?error=access_denied&state=${cancelledState}`,
      headers: { cookie: `login_state=${cancelledState}` },
    });
    expect(denied.headers.location).toContain("cancelled");
  } finally {
    await app.close();
  }
});
