import { readFileSync } from "node:fs";
import { strFromU8, unzipSync } from "fflate";
import { expect, test } from "@playwright/test";
import { projectAction } from "./project-menu";
import { savedModel } from "./recovery";

test("preview and download an editable title and one widescreen diagram picture", async ({
  page,
}, info) => {
  await page.addInitScript(() =>
    Object.assign(window, { showSaveFilePicker: undefined }),
  );
  await page.goto("/");
  const customer = page.locator('[data-id="node-0"] .node-figure rect').first();
  await expect(customer).toHaveAttribute("fill", "#fff2b3");
  const tools = page.locator(".editor-tools");
  await tools.locator(":scope > summary").click();
  await tools.getByLabel("Use presentation theme").check();
  await expect(customer).toHaveAttribute("fill", "#ffd16a");
  await expect
    .poll(async () => (await savedModel(page))?.views[0].diagramTheme)
    .toBe("presentation");
  await tools.getByRole("button", { name: "Export PowerPoint slide" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("File format")).toHaveValue("pptx");
  await expect(dialog.getByLabel("Slide theme")).toHaveValue("presentation");
  await expect(dialog.getByLabel("Slide title")).toHaveValue(
    "Service landscape",
  );
  const preview = dialog.getByAltText("PowerPoint slide preview");
  await expect(preview).toHaveAttribute("src", /ffd16a/);
  await dialog.getByLabel("Slide theme").selectOption("standard");
  await expect(preview).toHaveAttribute("src", /fff2b3/);
  await dialog.getByLabel("Slide title").fill("Customer care & operations");
  await dialog.getByLabel("Slide theme").selectOption("presentation");
  await preview.evaluate((img: HTMLImageElement) => img.decode());
  await page.screenshot({ path: info.outputPath("slide.png") });
  const pending = page.waitForEvent("download");
  await dialog.getByRole("button", { name: "Download export" }).click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("Service landscape.pptx");
  const path = info.outputPath("slide.pptx");
  await download.saveAs(path);
  const zip = unzipSync(readFileSync(path));
  expect(strFromU8(zip["ppt/presentation.xml"])).toContain(
    'cx="12192000" cy="6858000"',
  );
  const xml = strFromU8(zip["ppt/slides/slide1.xml"]);
  expect(xml).toContain("<a:t>Customer care &amp; operations</a:t>");
  expect(xml.match(/<p:pic>/g)).toHaveLength(1);
  const pics = Object.keys(zip).filter((k) => k.match(/^ppt\/media\/.*\.png$/));
  expect(pics).toHaveLength(1);
  const png = Buffer.from(zip[pics[0]]);
  expect(png.readUInt32BE(16)).toBeGreaterThan(3000);
  expect(png.readUInt32BE(20)).toBeGreaterThan(2000);
  await expect(dialog).toHaveCount(0);
  await page.reload();
  await expect(customer).toHaveAttribute("fill", "#ffd16a");
  await page.screenshot({ path: info.outputPath("canvas.png") });
  await projectAction(page, "Export");
  await dialog.getByLabel("File format").selectOption("pptx");
  await dialog.getByLabel("Slide theme").selectOption("standard");
  await page.keyboard.press("Escape");
  await expect(customer).toHaveAttribute("fill", "#ffd16a");
});

test("create a presentation view and switch slides without changing other views", async ({
  page,
}, info) => {
  await page.goto("/");
  if (info.project.name === "mobile")
    await page.getByRole("button", { name: "Open navigation" }).click();
  await page.getByRole("button", { name: "Add view", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("View name").fill("Portfolio");
  await dialog.getByLabel("Use presentation theme").check();
  await dialog.getByRole("button", { name: "Create view" }).click();
  await expect
    .poll(async () => (await savedModel(page))?.views[1]?.diagramTheme)
    .toBe("presentation");
  if (await page.getByLabel("Close navigation").isVisible())
    await page.getByLabel("Close navigation").click();
  await projectAction(page, "Export");
  await dialog.getByLabel("File format").selectOption("pptx");
  await expect(dialog.getByLabel("Slide title")).toHaveValue("Portfolio");
  await dialog
    .getByRole("combobox", { name: "ArchiMate view", exact: true })
    .selectOption({ index: 0 });
  await expect(dialog.getByLabel("Slide title")).toHaveValue(
    "Service landscape",
  );
  await expect(dialog.getByLabel("Slide theme")).toHaveValue("standard");
});
