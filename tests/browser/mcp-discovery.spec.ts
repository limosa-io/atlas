import { test, expect } from '@playwright/test';

test('discover, copy, dismiss and reopen the MCP server URL without signing in', async ({ page }) => {
  await page.goto('/');
  const button = page.getByRole('button', { name: 'MCP server', exact: true });
  const url = page.getByLabel('MCP server URL', { exact: true });
  await expect(button).toBeVisible();
  await expect(url).toHaveValue('http://localhost:5183/mcp');
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async (value: string) => { (window as any).copiedMcpUrl = value; },
    }});
  });
  await page.getByRole('button', { name: 'Copy URL', exact: true }).click();
  await expect(page.getByText('Server URL copied.')).toBeVisible();
  expect(await page.evaluate(() => (window as any).copiedMcpUrl)).toBe('http://localhost:5183/mcp');
  await page.screenshot({path: `test-results/mcp-discovery-${test.info().project.name}.png`, fullPage: true});
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: 'Dismiss MCP message' }).click();
  await expect(url).toHaveCount(0);
  await expect(button).toBeFocused();
  await page.reload();
  await expect(url).toHaveCount(0);
  await button.click();
  await expect(url).toBeVisible();
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: async () => { throw new Error('denied'); },
    }});
  });
  await page.getByRole('button', { name: 'Copy URL', exact: true }).click();
  await expect(page.getByText('Copy the selected URL manually.')).toBeVisible();
  await expect(url).toBeFocused();
  expect(await url.evaluate((input: HTMLInputElement) => input.selectionEnd! - input.selectionStart!)).toBe('http://localhost:5183/mcp'.length);
});
