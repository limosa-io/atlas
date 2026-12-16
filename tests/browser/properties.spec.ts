import { expect, test } from "@playwright/test";

test("properties pair checkbox captions with their controls and retain field labels", async ({
  page,
}) => {
  await page.goto("/");
  const node = page.locator(".archi-node").first();
  await node.waitFor();
  const panel = page.getByLabel("Properties inspector", { exact: true });
  const close = panel.getByRole("button", { name: "Close properties" });
  async function checkRows(names: string[]) {
    if (!(await panel.isVisible()))
      await page
        .getByRole("button", { name: "Properties", exact: true })
        .click();
    for (const name of names) {
      const box = panel.getByRole("checkbox", { name });
      await expect(box).toBeVisible();
      const beside = await box.evaluate((input: HTMLInputElement) => {
        const label = input.labels![0];
        const range = document.createRange();
        range.selectNodeContents(label);
        range.setStartAfter(input);
        const text = range.getBoundingClientRect();
        const rect = input.getBoundingClientRect();
        return (
          text.left > rect.right &&
          text.top < rect.bottom &&
          text.bottom > rect.top
        );
      });
      expect(beside, name).toBe(true);
    }
    expect(await panel.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(
      true,
    );
  }

  await checkRows(["Snap to grid", "Use presentation theme"]);
  if (await close.isVisible()) await close.click();
  await node.click();
  await checkRows(["Show nested relationship lines"]);
  await panel.getByText("Connection points", { exact: true }).click();
  await checkRows(["Edit points on canvas"]);
  for (const name of ["Property name", "Property value"]) {
    await panel.getByRole("textbox", { name, exact: true }).fill("Example");
    await expect(panel.getByText(name, { exact: true })).toBeVisible();
  }
  if (await close.isVisible()) await close.click();
  await page.locator(".vue-flow__edge").first().dispatchEvent("click");
  await checkRows([
    "Directed association",
    "Keep manual bends and guided points",
  ]);
});
