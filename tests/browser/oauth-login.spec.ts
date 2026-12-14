import { openProjectMenu, projectAction } from "./project-menu";
import { test as base, expect } from "@playwright/test";
import { buildApp } from "../../apps/api/src/app.js";
import { configSchema } from "../../apps/api/src/config.js";
import { hash } from "../../apps/api/src/auth.js";
import { sampleModel } from "../../packages/core/src/sample.js";
import { emptyModel } from "../../packages/core/src/model.js";

type Context = Awaited<ReturnType<typeof buildApp>> & {
  request: Record<string, string>;
  projectId: string;
  verifier: string;
};
const test = base.extend<{ oauth: Context }>({
  oauth: async ({ page }, use) => {
    const ctx = await buildApp(
      configSchema.parse({ DATABASE_PATH: ":memory:", NODE_ENV: "test" }),
    );
    ctx.repo.db
      .prepare("INSERT INTO accounts VALUES(?,?)")
      .run("owner", "owner@example.org");
    ctx.repo.db
      .prepare("INSERT INTO sessions VALUES(?,?,?,?)")
      .run(hash("browser-session"), "owner", "csrf", Date.now() + 120000);
    const project = ctx.repo.create("owner", emptyModel("Architecture"));
    const registered = await ctx.app.inject({
      method: "POST",
      url: "/oauth/register",
      payload: {
        client_name: "Architecture assistant",
        redirect_uris: ["http://localhost:5183/client-callback"],
        grant_types: ["authorization_code", "refresh_token"],
      },
    });
    const verifier = "v".repeat(43);
    const request = {
      client_id: registered.json().client_id,
      redirect_uri: "http://localhost:5183/client-callback",
      response_type: "code",
      code_challenge: hash(verifier),
      code_challenge_method: "S256",
      scope: "projects:read projects:write",
      state: "browser-state",
      resource: "http://localhost:5183/mcp",
    };
    await page.route(/\/(?:api|oauth)\//, async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      // inject buffers responses and cannot proxy a persistent event stream.
      if (url.pathname.endsWith("/events")) return route.fulfill({ status: 204 });
      const response = await ctx.app.inject({
        method: req.method() as any,
        url: url.pathname + url.search,
        headers: await req.allHeaders(),
        ...(req.postData() ? { payload: req.postData()! } : {}),
      });
      const headers = Object.fromEntries(
        Object.entries(response.headers)
          .filter(([, value]) => value !== undefined)
          .map(([key, value]) => [
            key,
            Array.isArray(value) ? value.join(", ") : String(value),
          ]),
      );
      await route.fulfill({
        status: response.statusCode,
        headers,
        body: response.body,
      });
    });
    await page.route("**/client-callback?*", (route) =>
      route.fulfill({
        contentType: "text/html",
        body: "<h1>Returned to assistant</h1>",
      }),
    );
    await use({ ...ctx, request, projectId: project.id, verifier });
    await ctx.app.close();
  },
});

test("signed-out MCP authorization shows login and returns cancellation to the client", async ({
  page,
  oauth,
}, info) => {
  await page.goto("/oauth/authorize?" + new URLSearchParams(oauth.request));
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", {
      name: "Sign in to connect Architecture assistant",
    }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Continue with Google" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Continue with GitHub" }),
  ).toBeVisible();
  await expect(dialog.getByLabel("Email address")).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Authorize selected access" }),
  ).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.screenshot({
    path: `.impeccable/review/oauth-login-${info.project.name}.png`,
    fullPage: true,
  });
  await dialog.getByRole("button", { name: "Cancel sign-in" }).click();
  await expect(page).toHaveURL(/client-callback\?.*error=access_denied/);
  expect(new URL(page.url()).searchParams.get("state")).toBe("browser-state");
  expect(
    oauth.repo.db.prepare("SELECT count(*) AS n FROM oauth_grants").get(),
  ).toEqual({ n: 0 });
});

test("existing sessions still choose an account before project consent and token exchange", async ({
  page,
  context,
  oauth,
}, info) => {
  await context.addCookies([
    {
      name: "session",
      value: "browser-session",
      url: "http://localhost:5183",
      sameSite: "Lax",
    },
  ]);
  await page.goto("/oauth/authorize?" + new URLSearchParams(oauth.request));
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("heading", { name: /^Sign in to connect/ }),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "Continue as owner@example.org" })
    .click();
  await expect(
    dialog.getByRole("heading", { name: "Authorize Architecture assistant" }),
  ).toBeVisible();
  await expect(
    dialog.getByRole("checkbox", { name: "Architecture" }),
  ).not.toBeChecked();
  await dialog.getByRole("checkbox", { name: "Architecture" }).check();
  await page.screenshot({
    path: `.impeccable/review/oauth-consent-${info.project.name}.png`,
    fullPage: true,
  });
  await dialog
    .getByRole("button", { name: "Authorize selected access" })
    .click();
  await expect(page).toHaveURL(/client-callback\?code=/);
  const code = new URL(page.url()).searchParams.get("code")!;
  const response = await oauth.app.inject({
    method: "POST",
    url: "/oauth/token",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    payload: new URLSearchParams({
      client_id: oauth.request.client_id,
      redirect_uri: oauth.request.redirect_uri,
      grant_type: "authorization_code",
      code_verifier: oauth.verifier,
      code,
    }).toString(),
  });
  expect(response.statusCode).toBe(200);
  expect(response.json().refresh_token).toBeTruthy();
});

test("provider failure keeps login and cancellation available", async ({
  page,
  oauth,
}) => {
  await page.goto("/oauth/authorize?" + new URLSearchParams(oauth.request));
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Continue with Google" }).click();
  await expect(dialog.getByRole("alert")).toContainText("not configured");
  await expect(dialog.getByLabel("Email address")).toBeVisible();
  await dialog.getByRole("button", { name: "Cancel sign-in" }).click();
  await expect(page).toHaveURL(/error=access_denied/);
});

for (const action of ["escape", "close"] as const)
  test(`closing authorization with ${action} returns access_denied`, async ({
    page,
    oauth,
  }) => {
    await page.goto("/oauth/authorize?" + new URLSearchParams(oauth.request));
    await expect(
      page.getByRole("heading", { name: /^Sign in to connect/ }),
    ).toBeVisible();
    if (action === "escape") await page.keyboard.press("Escape");
    else await page.getByRole("button", { name: "Close dialog" }).click();
    await expect(page).toHaveURL(/error=access_denied/);
  });

test("GitHub configuration error leaves the local editor and cancellation available", async ({
  page,
  oauth,
}) => {
  await page.goto("/oauth/authorize?" + new URLSearchParams(oauth.request));
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Continue with GitHub" }).click();
  await expect(dialog.getByRole("alert")).toContainText(
    "github sign-in is not configured",
  );
  await dialog.getByRole("button", { name: "Cancel sign-in" }).click();
  await expect(page).toHaveURL(/error=access_denied/);
});

test("cloud account saves and signs out while retaining local work", async ({
  page,
  context,
  oauth,
}) => {
  await context.addCookies([
    { name: "session", value: "browser-session", url: "http://localhost:5183" },
  ]);
  await page.goto("/?cloud=1");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await expect(page.getByText("owner@example.org")).toBeVisible();
  await button("Save to cloud").click();
  await expect(page.locator(".save-state")).toContainText("Cloud project");
  await projectAction(page, "Cloud & account");
  await expect(
    page.getByRole("button", { name: /Architecture Revision/ }),
  ).toBeVisible();
  await button("Sign out").click();
  await openProjectMenu(page);
  await expect(button("Sign in")).toBeVisible();
  expect(oauth.repo.db.prepare("SELECT * FROM sessions").all()).toHaveLength(0);
  await page.reload();
  await expect(page.locator(".save-state")).toContainText("Local project");
  await expect(page.locator(".archi-node")).toHaveCount(9);
});

test("design library saves new designs and imports and exports another project", async ({
  page,
  context,
  oauth,
}, info) => {
  await context.addCookies([
    { name: "session", value: "browser-session", url: "http://localhost:5183" },
  ]);
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "showOpenFilePicker");
    Reflect.deleteProperty(window, "showSaveFilePicker");
  });
  await page.goto("/");
  const dialog = page.getByRole("dialog");
  const button = (name: string) =>
    dialog.getByRole("button", { name, exact: true });
  await button("New design").click();
  await page.getByLabel("Design name").fill("Operations");
  await button("Create model").click();
  await expect(dialog).toHaveCount(0);
  expect(oauth.repo.list("owner").map((p) => p.name)).toContain("Operations");
  await projectAction(page, "Cloud & account");
  const chooser = page.waitForEvent("filechooser");
  await button("Import").click();
  await button("Choose file…").click();
  await (
    await chooser
  ).setFiles({
    name: "network.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify({ ...sampleModel(), id: "imported", name: "Network" }),
    ),
  });
  await button("Open imported model").click();
  await expect(dialog).toHaveCount(0);
  expect(oauth.repo.list("owner").map((p) => p.name)).toContain("Network");
  await projectAction(page, "Cloud & account");
  await expect(dialog.locator("article")).toHaveCount(3);
  await expect(dialog.locator(".preview img").first()).toBeVisible();
  await expect(dialog.locator(".preview img").first()).toHaveJSProperty(
    "complete",
    true,
  );
  await page.screenshot({
    path: "/tmp/atlas-library-" + info.project.name + ".png",
  });
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
    true,
  );
  await page.getByLabel("Search designs").fill("oper");
  await expect(dialog.locator("article")).toHaveCount(1);
  await dialog.locator("article").getByText("Export").click();
  await dialog.getByLabel("File format").selectOption("json");
  const download = page.waitForEvent("download");
  await button("Download export").click();
  expect((await download).suggestedFilename()).toBe("Operations.json");
  await expect(page.locator(".project-name")).toHaveText("Network");
  await button("List view").click();
  await button("Rename Operations").click();
  await dialog.getByLabel("Design name").fill("Operations 2");
  await button("Save name").click();
  await expect(button("Rename Operations 2")).toBeVisible();
  await button("Delete Operations 2").click();
  await button("Delete cloud project").click();
  await expect(dialog.locator("article")).toHaveCount(2);
  await dialog
    .locator("article")
    .filter({ hasText: "Network" })
    .getByText("Duplicate")
    .click();
  await expect(dialog).toHaveCount(0);
  await expect(page.locator(".project-name")).toHaveText("Copy of Network");
  expect(oauth.repo.list("owner").map((p) => p.name)).toContain(
    "Copy of Network",
  );
});
