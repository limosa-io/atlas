import { readFileSync } from "node:fs";
import { test, expect } from "@playwright/test";
import { blue, workbook, sparx, qea } from "../../fixtures/vendor-imports";
import { projectAction } from "./project-menu";
import { savedModel } from "./recovery";
test("review and reopen editable vendor projects locally", async ({
  page,
}, info) => {
  await page.addInitScript(() =>
    Object.assign(window, { showSaveFilePicker: undefined }),
  );
  await page.goto("/");
  const file = page.getByLabel("Import model file");
  const dialog = page.getByRole("dialog");
  await file.setInputFiles("fixtures/bizzdesign/orders.xma");
  await dialog.getByText("Preview editable import").click();
  await expect(dialog).toContainText("2 elements");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect((await savedModel(page))?.name).not.toBe("Shop");
  for (const [name, buffer, expected] of [
    ["orders.xma", readFileSync("fixtures/bizzdesign/orders.xma"), "Shop"],
    ["shop.qea", qea(), "Library"],
    ["shop.xml", sparx, "Library"],
    ["map.zip", blue, "Map"],
    ["inventory.xlsx", workbook, "LeanIX inventory"],
  ] as const) {
    if (name === "map.zip") {
      await page
        .locator(".vue-flow")
        .first()
        .evaluate((el, bytes) => {
          const dataTransfer = new DataTransfer();
          dataTransfer.items.add(new File([new Uint8Array(bytes)], "map.zip"));
          el.dispatchEvent(
            new DragEvent("drop", {
              dataTransfer,
              bubbles: true,
              cancelable: true,
            }),
          );
        }, Array.from(buffer));
    } else
      await file.setInputFiles({
        name,
        buffer: Buffer.from(buffer),
        mimeType: "application/octet-stream",
      });
    if (name === "orders.xma")
      await dialog.getByText("Preview editable import").click();
    if (name.endsWith("xlsx")) {
      await expect(dialog.getByText("Preview import")).toBeDisabled();
      await dialog.getByLabel("Generate an overview diagram").check();
      await dialog.getByLabel(/I reviewed/).check();
      await dialog.screenshot({
        path: "test-results/mapping-" + info.project.name + ".png",
      });
      await dialog.getByText("Preview import").click();
      await dialog.getByText("Change mappings").click();
      await dialog.getByText("Preview import").click();
    }
    await dialog.getByText("Open imported model").click();
    await expect(dialog).toHaveCount(0);
    await expect
      .poll(async () => (await savedModel(page))?.source?.name)
      .toBe(name);
    await page.reload();
    await expect(page.locator(".archi-node").first()).toBeVisible();
    expect((await savedModel(page))?.name).toBe(expected);
    await projectAction(page, "Export");
    const downloading = page.waitForEvent("download");
    await dialog.getByText("Original source", { exact: true }).click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe(
      "original-source." + name.split(".").at(-1),
    );
    expect(readFileSync(await download.path())).toEqual(Buffer.from(buffer));
    await page.keyboard.press("Escape");
  }
  await file.setInputFiles({
    name: "broken.xml",
    buffer: Buffer.from("<Package>"),
    mimeType: "application/xml",
  });
  await expect(page.getByRole("alert")).toContainText("malformed");
  expect((await savedModel(page))?.name).toBe("LeanIX inventory");
});
