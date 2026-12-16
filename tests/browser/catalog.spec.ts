import { test, expect } from "@playwright/test";
import { savedModel } from "./recovery";
import { readFileSync } from "node:fs";
import { readInventory } from "../../packages/adapters/src/inventory";
import { sparx } from "../../fixtures/vendor-imports";
test("inventory, folders, fields, matrix, roadmap and incremental update", async ({
  page,
}, info) => {
  await page.goto("/");
  if (info.project.name === "mobile")
    await page.getByLabel("Open navigation").click();
  await page.getByLabel("Model inventory", { exact: true }).click();
  const d = page.getByRole("dialog"),
    tab = (name: string) => d.getByRole("tab", { name, exact: true }),
    button = (name: string) => d.getByRole("button", { name, exact: true });
  await expect(d.getByLabel("Name element-0")).toBeVisible();
  await d.screenshot({
    path: "test-results/catalog-" + info.project.name + ".png",
  });
  await expect(d.getByRole("tab")).toHaveCount(8);
  if (info.project.name === "mobile") {
    const earlier = button("Show earlier tabs");
    await expect(earlier).toBeDisabled();
    await button("Show later tabs").click();
    await expect(earlier).toBeEnabled();
    await earlier.click();
    await expect(tab("Elements")).toBeInViewport({ ratio: 0.99 });
  }
  await tab("Elements").press("ArrowRight");
  await expect(
    d.getByRole("tabpanel", { name: "Relationships" }),
  ).toBeVisible();
  await tab("Relationships").press("End");
  await expect(tab("Compare")).toBeFocused();
  await expect(tab("Compare")).toBeInViewport({ ratio: 0.99 });
  await tab("Compare").press("Home");
  await expect(tab("Elements")).toHaveAttribute("aria-selected", "true");
  await d.getByPlaceholder("Search inventory").fill("no matching records");
  await tab("Elements").click();
  await expect(d.getByText("No elements match these filters.")).toBeVisible();
  await d.getByPlaceholder("Search inventory").clear();
  await d.getByLabel("Name element-0").fill("Buyer");
  await d.getByLabel("Name element-0").blur();
  await expect
    .poll(async () => (await savedModel(page))?.elements[0].labels.en)
    .toBe("Buyer");
  await tab("Fields").click();
  await d.getByLabel("Applies to").selectOption("BusinessActor");
  await d.getByPlaceholder("Field name").fill("Start");
  await d.getByLabel("Data type").selectOption("Date");
  await button("Add field").click();
  await expect(d.getByText("Remove definition")).toBeVisible();
  await tab("Elements").click();
  await d.locator("tbody input[type=date]").first().fill("2026-04-04");
  await d.locator("tbody input[type=date]").first().blur();
  await expect
    .poll(async () => (await savedModel(page))?.elements[0].properties.Start)
    .toBe("2026-04-04");
  const downloading = page.waitForEvent("download");
  await button("Excel").click();
  expect(
    readInventory(readFileSync(await (await downloading).path())).elements[0],
  ).toBeTruthy();
  await tab("Roadmap").click();
  await expect(d).toContainText("1 dated element");
  await tab("Folders").click();
  await d.getByPlaceholder("Folder name").fill("Clients");
  await button("New folder").click();
  await expect(button("Clients (0)")).toBeVisible();
  await button("Entire model").click();
  await d.getByLabel("Select Buyer", { exact: true }).check();
  await d.getByLabel("Destination folder").selectOption({ label: "Clients" });
  await button("Move selected (1)").click();
  await expect(button("Clients (1)")).toBeVisible();
  await tab("Matrix").click();
  await d
    .getByRole("combobox", { name: "Rows", exact: true })
    .selectOption("BusinessActor");
  await d
    .getByRole("combobox", { name: "Columns", exact: true })
    .selectOption("ApplicationComponent");
  const cell = button("Buyer / Customer portal");
  await cell.click();
  await expect(cell).toHaveText("1");
  await cell.click();
  await button("Delete relationship from all views").click();
  await expect(cell).toHaveText("+");
  await tab("Compare").click();
  await d.getByLabel("Compare file").setInputFiles({
    name: "update.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("id,type,name\nelement-0,BusinessActor,Client"),
  });
  await button("Select applicable").click();
  await button("Apply 1 changes").click();
  await expect
    .poll(async () => (await savedModel(page))?.elements[0].labels.en)
    .toBe("Client");
  await tab("Roadmap").click();
  await button("Create diagram snapshot").click();
  await expect(d).toHaveCount(0);
  await expect.poll(async () => (await savedModel(page))?.views.length).toBe(2);
  await page.reload();
  await expect(page.locator(".archi-node").first()).toBeVisible();
  expect((await savedModel(page))?.catalog?.folders[0].items).toContain(
    "element-0",
  );
});
test("Sparx mapping requires validation", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Import model file").setInputFiles({
    name: "ea.xml",
    mimeType: "application/xml",
    buffer: Buffer.from(
      new TextDecoder().decode(sparx).replace("ArchiMate_Assignment", ""),
    ),
  });
  await page.getByText(/Review Sparx connectors/).click();
  await page
    .getByLabel("Connector type", { exact: true })
    .selectOption("Association");
  await expect(page.getByText("Open imported model")).toBeDisabled();
  await page.getByText("Validate mappings").click();
  await expect(page.getByRole("dialog")).toContainText("Mapped 1 additional");
});

test("detail navigation and reusable view templates", async ({
  page,
}, info) => {
  test.skip(
    info.project.name === "mobile",
    "Desktop inspector and breadcrumbs",
  );
  await page.goto("/");
  await page.locator('.vue-flow__node[data-id="node-0"]').click();
  await page.locator("summary").filter({ hasText: "Detail view" }).click();
  await page.getByRole("button", { name: "Create detail view" }).click();
  const heading = page.locator(".canvas-heading");
  await heading.getByLabel("Back", { exact: true }).click();
  await heading.getByLabel("Forward", { exact: true }).click();
  await heading.getByLabel("Back", { exact: true }).click();
  await page.getByLabel("Model inventory", { exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("tab", { name: "Views", exact: true }).click();
  await dialog.getByText("Use current view as template").click();
  const before = await savedModel(page);
  await dialog.getByRole("button", { name: /^Create from / }).click();
  await expect
    .poll(async () => (await savedModel(page))?.views.length)
    .toBe(before!.views.length + 1);
  expect((await savedModel(page))?.elements.length).toBe(
    before!.elements.length,
  );
});
