import { expect, test } from "@playwright/test";
import { savedModel } from "./recovery";
import { projectAction } from "./project-menu";
test("review native diagrams and attach sanitized SVG without changing original bytes", async ({
  page,
}, info) => {
  await page.goto("/");
  const file = page.getByLabel("Import model file");
  await file.setInputFiles("fixtures/bizzdesign/orders.xma");
  const dialog = page.getByRole("dialog");
  await expect(
    dialog.getByRole("img", { name: "Approximate diagram layout" }),
  ).toContainText("Clerk");
  await page.keyboard.press("Escape");
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" onload="alert(1)"><script>alert(2)</script><foreignObject/><image href="https://example.invalid/a"/><rect width="80" height="80" fill="green"/></svg>';
  await file.setInputFiles({
    name: "shop.svg",
    mimeType: "image/svg+xml",
    buffer: Buffer.from(svg),
  });
  const img = dialog.getByRole("img", { name: "shop.svg" });
  await expect(img).toBeVisible();
  const content = decodeURIComponent((await img.getAttribute("src"))!);
  expect(content).toContain("rect");
  expect(content).not.toMatch(/script|onload|foreignObject|example.invalid/);
  await dialog.getByLabel("Linked views").selectOption({ index: 0 });
  await dialog.getByLabel("Linked elements").selectOption({ index: 0 });
  await dialog.getByText("Attach to project").click();
  await expect(dialog.getByText("Save links")).toBeVisible();
  await expect
    .poll(async () => (await savedModel(page))?.references?.[0].data)
    .toEqual(Buffer.from(svg).toString("base64"));
  await page.reload();
  await projectAction(page, "References (1)");
  await expect(dialog.getByLabel("Linked views")).not.toHaveValue("");
  await page.keyboard.press("Escape");
  await file.setInputFiles("fixtures/bizzdesign/review.bpmn");
  await expect(dialog.locator(".djs-element").first()).toBeVisible();
  await dialog.screenshot({
    path: "test-results/references-" + info.project.name + ".png",
  });
});

test("migration downloads include PNG bytes and view links", async ({
  page,
}) => {
  await page.addInitScript(() =>
    Object.assign(window, { showSaveFilePicker: undefined }),
  );
  await page.goto("/");
  const file = page.getByLabel("Import model file");
  const buffer = await page.screenshot({
    clip: { x: 0, y: 0, width: 72, height: 48 },
  });
  await file.setInputFiles({
    name: "preview.png",
    mimeType: "image/png",
    buffer,
  });
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("img", { name: "preview.png" })).toBeVisible();
  await dialog.getByLabel("Linked views").selectOption({ index: 0 });
  await dialog.getByText("Attach to project").click();
  await expect(dialog.getByText("Save links")).toBeVisible();
  await page.keyboard.press("Escape");
  await projectAction(page, "Export");
  await expect(dialog).toContainText("omits reference documents");
  await dialog.getByLabel("File format").selectOption("migration");
  await dialog.getByRole("checkbox").check();
  const downloading = page.waitForEvent("download");
  await dialog.getByText("Download export").click();
  const zip = await downloading;
  await file.setInputFiles(await zip.path());
  await expect(dialog).toContainText("Atlas migration ZIP");
  await dialog.getByText("Open imported model").click();
  await expect(dialog).toHaveCount(0);
  await expect
    .poll(async () => (await savedModel(page))?.source?.archive?.length)
    .toBeGreaterThan(0);
  const m = await savedModel(page);
  expect(m?.references?.[0]).toMatchObject({
    data: buffer.toString("base64"),
    viewIds: [m?.views[0].id],
  });
});
