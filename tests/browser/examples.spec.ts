import { instantiateExample } from "../../packages/examples/src/index";
import { test, expect } from "@playwright/test";
test("filter, open independent local copies and recover an example", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Examples", exact: true }).click();
  await page.getByLabel("Search", { exact: true }).fill("Cloud migration");
  await expect(
    page.getByRole("status").filter({ hasText: "1 examples" }),
  ).toBeVisible();
  await page.screenshot({
    path: `test-results/examples-${test.info().project.name}.png`,
    fullPage: true,
  });
  await page.getByRole("button", { name: "Open editable copy" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Cloud migration", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Cloud migration", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Examples", exact: true }).click();
  await page.getByLabel("Search", { exact: true }).fill("no matching example");
  await expect(
    page.getByText("No examples match.", { exact: false }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Open editable copy" }),
  ).toHaveCount(0);
});

test("routes the identity example before displaying and saving it", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Examples", exact: true }).click();
  await page
    .getByLabel("Search", { exact: true })
    .fill("Identity and access management");
  await page.getByRole("button", { name: "Open editable copy" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".archi-node")).toHaveCount(
    instantiateExample("identity-and-access-management").views[0].nodes.length,
  );
  await page.screenshot({
    path: `test-results/routed-identity-${test.info().project.name}.png`,
    fullPage: true,
  });
  const saved = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open("archimate-ai", 1);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const result = await new Promise<any>((resolve, reject) => {
      const r = db
        .transaction("recovery")
        .objectStore("recovery")
        .get("active");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    db.close();
    return result;
  });
  const view = saved.model.views.find((v: any) => v.id === "overview");
  expect(view.connections).toHaveLength(
    instantiateExample("identity-and-access-management").views[0].connections
      .length,
  );
  for (const c of view.connections) {
    expect(c.routing.status).toBe("ok");
    expect(c.routing.resolved.length).toBeGreaterThanOrEqual(2);
  }
  await page.reload();
  await expect(page.locator(".archi-node")).toHaveCount(
    instantiateExample("identity-and-access-management").views[0].nodes.length,
  );
});

test("opens every distinct architecture and exposes its source context", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const { examples } = await import("../../packages/examples/src/index");
  await page.goto("/");
  await page.getByRole("button", { name: "Dismiss MCP message" }).click();
  for (const entry of examples) {
    await page.getByRole("button", { name: "Examples", exact: true }).click();
    await page.getByLabel("Search", { exact: true }).fill(entry.title);
    await page.getByText("Sources and adaptation", { exact: true }).click();
    await expect(
      page.getByText(entry.sourceBasis, { exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Open editable copy" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator(".archi-node")).toHaveCount(
      instantiateExample(entry.id).views[0].nodes.length,
    );
    if (
      [
        "customer-support",
        "manufacturing-operations",
        "security-improvement",
        "cloud-migration",
      ].includes(entry.id)
    ) {
      await page.screenshot({
        path: `test-results/catalog-${entry.id}-${test.info().project.name}.png`,
        fullPage: true,
      });
    }
  }
});
