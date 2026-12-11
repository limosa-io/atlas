import { sampleModel } from "../../packages/core/src/sample.js";
import { test, expect, type Page } from "@playwright/test";
async function start(page: Page) {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const dismiss = page.getByRole("button", { name: "Dismiss MCP message" });
  if (await dismiss.isVisible()) await dismiss.click();
}
async function saved(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open("archimate-ai", 1);
      r.onsuccess = () => resolve(r.result);
    });
    const result = await new Promise<any>((resolve) => {
      const r = db
        .transaction("recovery")
        .objectStore("recovery")
        .get("active");
      r.onsuccess = () => resolve(r.result?.model);
    });
    db.close();
    return result;
  });
}
async function openConnected(page: Page, mobile: boolean) {
  await page.getByRole("button", { name: "Connect", exact: true }).click();
  if (mobile)
    await page
      .getByRole("button", { name: "Fit diagram", exact: true })
      .click();
  const source = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Customer portal" });
  if (mobile) await source.tap();
  else await source.click();
  await page
    .locator(".connection-guide")
    .getByRole("button", { name: "Create connected element…" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Create and connect", exact: true }),
  ).toBeVisible();
}
test("create and connect is atomic, cancelable, reusable and persistent", async ({
  page,
}, info) => {
  await start(page);
  await openConnected(page, info.project.name === "mobile");
  await page
    .getByRole("radio", { name: "Application Function", exact: true })
    .check();
  await page
    .getByLabel("Element name", { exact: true })
    .fill("Validate customer");
  await page.getByRole("radio", { name: "Assignment", exact: true }).check();
  await page.screenshot({
    path: `test-results/modeling-create-${info.project.name}.png`,
  });
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await openConnected(page, info.project.name === "mobile");
  await page
    .getByRole("radio", { name: "Application Function", exact: true })
    .check();
  await page
    .getByLabel("Element name", { exact: true })
    .fill("Validate customer");
  await page.getByRole("radio", { name: "Assignment", exact: true }).check();
  await page
    .getByRole("button", { name: "Create connection", exact: true })
    .click();
  await expect(page.locator(".archi-node")).toHaveCount(10);
  await expect.poll(async () => (await saved(page))?.elements.length).toBe(10);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect(page.locator(".archi-node")).toHaveCount(10);
  await expect.poll(async () => (await saved(page))?.elements.length).toBe(10);
  await page.reload();
  await expect(page.locator(".archi-node")).toHaveCount(10);
  await openConnected(page, info.project.name === "mobile");
  await page.getByRole("button", { name: "Use existing", exact: true }).click();
  const model = await saved(page);
  await page
    .getByRole("radio", { name: "Customer · Business Actor", exact: true })
    .check();
  await page.getByRole("radio", { name: "Association", exact: true }).check();
  await page
    .getByRole("button", { name: "Create connection", exact: true })
    .click();
  await expect(page.locator(".archi-node")).toHaveCount(11);
  await expect
    .poll(async () => (await saved(page))?.views[0].nodes.length)
    .toBe(11);
  expect((await saved(page)).elements).toHaveLength(10);
});
test("exploration filters and saves a separate view without changing the model", async ({
  page,
}, info) => {
  await start(page);
  await page.getByRole("button", { name: "Analyze", exact: true }).click();
  const explorer = page.getByRole("region", { name: "Dependency explorer" });
  await expect(
    explorer.getByRole("combobox", { name: "Starting element", exact: true }),
  ).toBeVisible();
  const options = await explorer
    .getByLabel("Starting element")
    .locator("option")
    .allTextContents();
  expect(options.length).toBe(10);
  await explorer.getByLabel("Starting element").selectOption({
    label: options.find((x) => x.startsWith("Customer portal"))!,
  });
  await explorer.getByLabel("Maximum depth").selectOption("3");
  await expect(explorer.locator(".explorer-node").first()).toBeVisible();
  await explorer.locator(".explorer-node").first().click();
  await expect(
    explorer.getByRole("button", { name: "Collapse expansion" }),
  ).toBeVisible();
  await explorer.getByRole("button", { name: "Collapse expansion" }).click();
  await expect(explorer.locator(".explorer-node")).toHaveCount(1);
  await explorer.getByRole("button", { name: "Expand from here" }).click();
  expect(await explorer.locator(".explorer-node").count()).toBeGreaterThan(1);
  await explorer.getByLabel("Relationship filter").selectOption("Serving");
  await explorer.getByLabel("Relationship filter").selectOption("");
  await explorer.getByLabel("New view name").fill("Portal dependencies");
  await page.screenshot({
    path: `test-results/modeling-explore-${info.project.name}.png`,
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await explorer
    .getByRole("button", { name: "Create view from exploration" })
    .click();
  await expect(page.locator(".canvas-heading")).toContainText(
    "Portal dependencies",
  );
  await expect.poll(async () => (await saved(page))?.views.length).toBe(2);
  const model = await saved(page);
  expect(model.elements).toHaveLength(9);
  expect(model.relationships).toHaveLength(8);
  expect(model.views[0].nodes).toHaveLength(9);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".archi-node")).toHaveCount(9);
});
test("viewpoint guidance inserts a valid pattern with one undo", async ({
  page,
}, info) => {
  await start(page);
  await page.locator(".editor-tools > summary").click();
  await page.getByText("Layout and viewpoint", { exact: true }).click();
  await page
    .getByLabel("Viewpoint guidance", { exact: true })
    .fill("Information Structure");
  await page.getByLabel("Viewpoint guidance", { exact: true }).press("Tab");
  const guide = page.locator(".editor-tools .viewpoint-guide");
  await expect(guide).toContainText(
    "Data and information architects".toLowerCase(),
  );
  await page.screenshot({
    path: `test-results/modeling-guidance-${info.project.name}.png`,
  });
  await guide.getByRole("button", { name: "Insert starting pattern" }).click();
  await expect(page.locator(".archi-node")).toHaveCount(12);
  await page.getByRole("button", { name: "Close view tools" }).click();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.locator(".archi-node")).toHaveCount(9);
});
test("dragging a connection onto empty canvas opens create-and-connect", async ({
  page,
}, info) => {
  test.skip(
    info.project.name === "mobile",
    "Touch has the explicitly tested Connect action.",
  );
  await start(page);
  const node = page
    .locator(".vue-flow__node")
    .filter({ hasText: "Customer portal" });
  await node.hover();
  const handle = node.locator(".vue-flow__handle.source").first();
  const box = await handle.boundingBox();
  const pane = await page.locator(".vue-flow__pane").boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    pane!.x + pane!.width - 40,
    pane!.y + pane!.height - 50,
    { steps: 15 },
  );
  await page.mouse.up();
  await expect(
    page.getByRole("heading", { name: "Create and connect", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.locator(".archi-node")).toHaveCount(9);
});

test("validation assistance locates a relationship and repairs it without deleting data", async ({
  page,
}, info) => {
  await start(page);
  const fixture = sampleModel();
  fixture.relationships[0].type = "UnknownRelationship";
  await page.evaluate(async (model) => {
    const db = await new Promise<IDBDatabase>((resolve) => {
      const r = indexedDB.open("archimate-ai", 1);
      r.onsuccess = () => resolve(r.result);
    });
    const tx = db.transaction("recovery", "readwrite");
    tx.objectStore("recovery").put(
      { model, viewId: model.views[0].id, cloud: null, dirty: false },
      "active",
    );
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }, fixture);
  await page.reload();
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await page.getByRole("button", { name: "Analyze", exact: true }).click();
  const assistance = page.getByRole("region", { name: "Modeling assistance" });
  const issue = assistance.getByRole("combobox", {
    name: "Issue to review",
    exact: true,
  });
  await expect(issue).toBeVisible();
  const value = await issue
    .locator("option")
    .evaluateAll((options) =>
      options
        .find((o) =>
          (o as HTMLOptionElement).value.startsWith(
            "relationship-not-allowed:",
          ),
        )
        ?.getAttribute("value"),
    );
  await issue.selectOption(value!);
  await assistance
    .getByRole("button", { name: "Locate in Service landscape" })
    .click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.getByRole("button", { name: "Analyze", exact: true }).click();
  await issue.selectOption(value!);
  await assistance
    .getByRole("combobox", { name: "Repair option", exact: true })
    .selectOption("Change to Association");
  await page.screenshot({
    path: `test-results/modeling-repair-${info.project.name}.png`,
  });
  await assistance
    .getByRole("button", { name: "Apply selected repair" })
    .click();
  await expect(assistance).toContainText(
    "No reference, relationship-type or junction errors found",
  );
  await page.getByRole("button", { name: "Close dialog" }).click();
  await expect
    .poll(async () => (await saved(page))?.relationships[0].type)
    .toBe("Association");
  const model = await saved(page);
  expect(model.relationships).toHaveLength(8);
  expect(model.elements).toHaveLength(9);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect
    .poll(async () => (await saved(page))?.relationships[0].type)
    .toBe("UnknownRelationship");
});

test("visual palette defaults, custom names, search and direction remain usable", async ({
  page,
}, info) => {
  await start(page);
  await openConnected(page, info.project.name === "mobile");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Element name", { exact: true })).toHaveValue(
    "New application service",
  );
  await expect(
    dialog.getByRole("radio", { name: "Realization", exact: true }),
  ).toBeChecked();
  await expect(
    dialog.getByRole("button", { name: "Create connection" }),
  ).toBeEnabled();
  await dialog
    .getByRole("radio", { name: "Application Function", exact: true })
    .check();
  await expect(dialog.getByLabel("Element name", { exact: true })).toHaveValue(
    "New application function",
  );
  await expect(
    dialog.getByRole("radio", { name: "Assignment", exact: true }),
  ).toBeChecked();
  await dialog
    .getByLabel("Element name", { exact: true })
    .fill("Validate customer");
  await dialog
    .getByRole("radio", { name: "Application Service", exact: true })
    .check();
  await expect(dialog.getByLabel("Element name", { exact: true })).toHaveValue(
    "Validate customer",
  );
  await dialog.getByRole("radio", { name: "Association", exact: true }).check();
  await dialog.getByRole("button", { name: "Reverse direction" }).click();
  await expect(
    dialog.getByRole("radio", { name: "Association", exact: true }),
  ).toBeChecked();
  await expect(dialog.getByLabel("Connection preview")).toContainText(
    /From\s*Validate customer/,
  );
  await dialog
    .getByRole("searchbox", { name: "Search element types" })
    .fill("zzzz");
  await expect(dialog).toContainText("No element types match");
  await dialog.getByRole("button", { name: "Clear search" }).click();
  await dialog
    .getByRole("searchbox", { name: "Search element types" })
    .fill("business actor");
  await expect(
    dialog.getByRole("radio", { name: "Business Actor", exact: true }),
  ).toBeVisible();
  await dialog
    .getByRole("radio", { name: "Business Actor", exact: true })
    .check();
  await expect(dialog.getByLabel("Element name", { exact: true })).toHaveValue(
    "Validate customer",
  );
  await dialog.getByRole("button", { name: "Use existing" }).click();
  await expect(
    dialog.getByRole("button", { name: "Create connection" }),
  ).toBeDisabled();
  await dialog
    .getByRole("searchbox", { name: "Find existing concept" })
    .fill("Service desk");
  await dialog
    .getByRole("radio", {
      name: "Service desk · Application Component",
      exact: true,
    })
    .check();
  await expect(
    dialog.getByRole("button", { name: "Create connection" }),
  ).toBeEnabled();
  await expect(dialog.locator('.connect-element svg[viewBox="0 0 28 24"]')).toHaveCount(1);
  await expect(
    dialog.locator(".connect-relation .relationship-line-preview").first(),
  ).toBeVisible();
  await dialog
    .getByRole("button", { name: "New element", exact: true })
    .click();
  await dialog
    .getByRole("searchbox", { name: "Search element types" })
    .fill("application function");
  await dialog
    .getByRole("radio", { name: "Application Function", exact: true })
    .check();
  await page.screenshot({
    path: `test-results/create-connect-refined-${info.project.name}.png`,
    animations: "disabled",
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(page.locator(".archi-node")).toHaveCount(9);
});
