import { projectAction } from "./project-menu";
import { test, expect } from "@playwright/test";

test("theme follows system until chosen, persists and styles editor surfaces", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator(".topbar:visible")).toHaveCSS(
    "background-color",
    "rgb(29, 40, 49)",
  );
  await page.screenshot({
    path: `test-results/theme-dark-${test.info().project.name}.png`,
  });
  await projectAction(page, "Examples");
  await expect(page.getByRole("dialog")).toHaveCSS(
    "background-color",
    "rgb(29, 40, 49)",
  );
  await page.screenshot({
    path: `test-results/theme-dialog-${test.info().project.name}.png`,
  });
  await page.keyboard.press("Escape");
  await projectAction(page, "Switch to light mode");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator(".topbar:visible")).toHaveCSS(
    "background-color",
    "rgb(255, 255, 255)",
  );
  await page.screenshot({
    path: `test-results/theme-light-${test.info().project.name}.png`,
  });
  await projectAction(page, "Switch to dark mode");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("theme switch works when localStorage is blocked", async ({ page }) => {
  await page.addInitScript(() => {
    const get = Storage.prototype.getItem;
    const set = Storage.prototype.setItem;
    Storage.prototype.getItem = function (key) {
      if (key === "atlas-theme") throw new Error("Storage blocked");
      return get.call(this, key);
    };
    Storage.prototype.setItem = function (key, value) {
      if (key === "atlas-theme") throw new Error("Storage blocked");
      set.call(this, key, value);
    };
  });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await projectAction(page, "Switch to dark mode");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
