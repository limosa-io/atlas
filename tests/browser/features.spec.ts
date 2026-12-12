import { projectAction } from "./project-menu";
import { test, expect } from "@playwright/test";
async function tools(page: any) {
  await page.locator(".editor-tools > summary").click();
}
// These scenarios verify the download fallback; native pickers have dedicated coverage.
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "showSaveFilePicker", { value: undefined, configurable: true });
  });
});

test("new concept copying, whole-view duplication and full JSON export", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await tools(page);
  await page.getByRole("button", { name: "Select all", exact: true }).click();
  await page
    .getByRole("button", { name: "Copy as new concepts", exact: true })
    .click();
  await expect(page.locator(".archi-node")).toHaveCount(18);
  await page
    .getByRole("button", { name: "Duplicate view", exact: true })
    .click();
  await tools(page);
  await projectAction(page, "Export");
  await page.getByLabel("File format").selectOption("json");
  const pending = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download export", exact: true })
    .click();
  const download = await pending;
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream!) chunks.push(chunk);
  const model = JSON.parse(Buffer.concat(chunks).toString());
  expect(model.elements).toHaveLength(18);
  expect(model.relationships).toHaveLength(16);
  expect(model.views).toHaveLength(2);
  expect(model.views[1].connections).toHaveLength(16);
});
test("annotations, view search and inline rename are usable", async ({
  page,
}) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await tools(page);
  await page.getByText("Annotations and links", { exact: true }).click();
  await page.getByRole("button", { name: "Add text", exact: true }).click();
  await tools(page);
  const text = page
    .locator(".vue-flow__node")
    .filter({ has: page.locator(".node-label").filter({ hasText: /^Text$/ }) });
  // Search locates the new occurrence without relying on its initial offscreen coordinates.
  await tools(page);
  await page.getByLabel("Search names and labels").fill("Text");
  await page.getByRole("button", { name: "Text · node", exact: true }).click();
  await tools(page);
  await text.dblclick();
  const name = page.getByRole("textbox", {
    name: "Rename object",
    exact: true,
  });
  await name.fill("Architecture note");
  await name.press("Enter");
  await expect(
    page.locator(".node-label").filter({ hasText: "Architecture note" }),
  ).toHaveCount(1);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(
    page.locator(".node-label").filter({ hasText: /^Text$/ }),
  ).toHaveCount(1);
});
test("layout preview cancels without changing the model", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  const positions = () =>
    page
      .locator(".vue-flow__node")
      .evaluateAll((nodes) =>
        nodes.map((n) => (n as HTMLElement).style.transform),
      );
  const before = await positions();
  await tools(page);
  await page.getByText("Layout and viewpoint", { exact: true }).click();
  await page
    .getByRole("button", { name: "Preview layout", exact: true })
    .click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(await positions()).toEqual(before);
});
test("geometry locking and appearance survive reload", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".archi-node")).toHaveCount(9);
  await tools(page);
  await page.getByLabel("Search names and labels").fill("Customer portal");
  await page
    .getByRole("button", { name: "Customer portal · node", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Lock geometry", exact: true })
    .click();
  await page.getByText("Appearance", { exact: true }).click();
  await page.getByLabel("Font size", { exact: true }).fill("20");
  await page.getByLabel("Font size", { exact: true }).press("Tab");
  await tools(page);
  await page.waitForTimeout(500);
  await page.reload();
  await tools(page);
  await page.getByLabel("Search names and labels").fill("Customer portal");
  await page
    .getByRole("button", { name: "Customer portal · node", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Unlock geometry", exact: true }),
  ).toBeVisible();
  await page.getByText("Appearance", { exact: true }).click();
  await expect(page.getByLabel("Font size", { exact: true })).toHaveValue("20");
});
