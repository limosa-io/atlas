import { test, expect } from "@playwright/test";

test("text editing grows a box again after a manual shrink", async ({
  page,
}, info) => {
  await page.goto("/");
  const node = page.locator(".vue-flow__node-archimate").first();
  await node.click();
  const close = page.getByRole("button", { name: "Close properties" });
  if (await close.isVisible()) await close.click();
  const figure = node.locator(".node-figure");
  const original = Number(await figure.getAttribute("height"));
  const text =
    "Limit unauthorized access to confidential architecture information across applications";
  async function rename(value: string) {
    await node.focus();
    await page.keyboard.press("F2");
    const name = page.getByRole("textbox", { name: "Name", exact: true });
    await name.fill(value);
    await name.press("Tab");
    if (await close.isVisible()) await close.click();
  }
  await rename(text);
  await expect
    .poll(async () => Number(await figure.getAttribute("height")))
    .toBeGreaterThan(original);
  const grown = Number(await figure.getAttribute("height"));
  await node.focus();
  await page.keyboard.press("F2");
  const height = page.getByRole("spinbutton", { name: "height", exact: true });
  await height.fill("50");
  await height.press("Tab");
  if (await close.isVisible()) await close.click();
  await expect
    .poll(async () => Number(await figure.getAttribute("height")))
    .toBeLessThan(grown);
  const manual = Number(await figure.getAttribute("height"));
  await rename(text + " again");
  await expect
    .poll(async () => Number(await figure.getAttribute("height")))
    .toBeGreaterThan(manual);
  const bounds = await figure.evaluate((svg) => {
    const height = Number(svg.getAttribute("height"));
    return [...svg.querySelectorAll("text")].every((text) => {
      const box = text.getBBox();
      return box.y >= 0 && box.y + box.height <= height;
    });
  });
  expect(bounds).toBe(true);
  await page.screenshot({
    path: `/tmp/atlas-text-sizing-${info.project.name}.png`,
  });
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(figure).toHaveAttribute("height", String(manual));
  await expect(page.getByRole("alert")).toHaveCount(0);
});
