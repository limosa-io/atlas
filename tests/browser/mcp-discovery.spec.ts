import { openProjectMenu, projectAction } from "./project-menu";
import { test, expect } from "@playwright/test";

test("discover, copy, dismiss and reopen the MCP server URL without signing in", async ({
  page,
}) => {
  await page.route("**/api/session", (route) =>
    route.fulfill({ json: { email: null } }),
  );
  await page.goto("/");
  const button = page.getByRole("button", { name: "Sign in", exact: true });
  const url = page.getByLabel("MCP server URL", { exact: true });
  await openProjectMenu(page);
  await expect(button).toBeVisible();
  await button.click();
  await page.getByText("MCP server setup").click();
  await expect(url).toHaveValue("http://localhost:5183/mcp");
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (value: string) => {
          (window as any).copiedMcpUrl = value;
        },
      },
    });
  });
  await page.getByRole("button", { name: "Copy URL", exact: true }).click();
  await expect(page.getByText("Server URL copied.")).toBeVisible();
  expect(await page.evaluate(() => (window as any).copiedMcpUrl)).toBe(
    "http://localhost:5183/mcp",
  );
  await page.screenshot({
    path: `test-results/mcp-discovery-${test.info().project.name}.png`,
    fullPage: true,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect(url).toHaveCount(0);
  await expect(
    page.viewportSize()!.width <= 1100
      ? page.getByLabel("Project menu", { exact: true })
      : button,
  ).toBeFocused();
  await page.reload();
  await expect(url).toHaveCount(0);
  await openProjectMenu(page);
  await button.click();
  await page.getByText("MCP server setup").click();
  await expect(url).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error("denied");
        },
      },
    });
  });
  await page.getByRole("button", { name: "Copy URL", exact: true }).click();
  await expect(page.getByText("Copy the selected URL manually.")).toBeVisible();
  await expect(url).toBeFocused();
  expect(
    await url.evaluate(
      (input: HTMLInputElement) => input.selectionEnd! - input.selectionStart!,
    ),
  ).toBe("http://localhost:5183/mcp".length);
});

test("login returns to projects and upload stays explicit", async ({
  page,
}, info) => {
  let signedIn = false,
    uploads = 0;
  await page.route("**/api/session", (route) =>
    route.fulfill({ json: { email: signedIn ? "person@example.org" : null } }),
  );
  await page.route("**/api/auth/google?*", (route) => {
    signedIn = true;
    return route.fulfill({
      json: {
        redirect: new URL(route.request().url()).searchParams.get("returnTo"),
      },
    });
  });
  await page.route("**/api/projects", (route) => {
    if (route.request().method() === "POST") {
      uploads++;
      return route.fulfill({ json: { id: "saved", revision: 1 } });
    }
    return route.fulfill({ json: { projects: [] } });
  });
  await page.route("**/api/grants", (route) => route.fulfill({ json: [] }));
  await page.route("**/api/logout", (route) => {
    signedIn = false;
    return route.fulfill({ json: {} });
  });
  await page.goto("/");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  await projectAction(page, "Sign in");
  await page.getByRole("link", { name: "Continue with Google" }).click();
  await expect(page.getByText("person@example.org")).toBeVisible();
  await expect(page).toHaveURL("http://localhost:5183/");
  expect(uploads).toBe(0);
  await page.screenshot({
    path: "test-results/cloud-" + info.project.name + ".png",
  });
  await button("Save to cloud").click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(uploads).toBe(1);
  await projectAction(page, "Cloud & account");
  await expect(page.getByText(/Cloud revision 1/)).toBeVisible();
  await button("MCP").click();
  await expect(page.getByLabel("MCP server URL")).toBeVisible();
  await button("Sign out").click();
  await openProjectMenu(page);
  await expect(button("Sign in")).toBeVisible();
  await page.reload();
  await expect(page.locator(".save-state")).toContainText("Local project");
});
