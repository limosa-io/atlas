import { test, expect } from '@playwright/test';
import { fanFixture } from '../../fixtures/fan-routing.js';

test('spaces different relationship types on a shared component and preserves them after reload', async ({page}, info) => {
  await page.goto('/');
  await expect(page.locator('.archi-node')).toHaveCount(9);
  await page.evaluate(async model => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const r = indexedDB.open('archimate-ai', 1);
      r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error);
    });
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction('recovery', 'readwrite');
      t.objectStore('recovery').put({ model, viewId:'view', cloud:null, dirty:false }, 'active');
      t.oncomplete = () => resolve(); t.onerror = () => reject(t.error);
    });
    db.close();
  }, fanFixture());
  await page.reload();
  await expect(page.locator('.archi-node')).toHaveCount(4);
  await page.locator('.vue-flow__edge').first().dispatchEvent('click');
  await page.getByRole('button', {name:'Reroute selected', exact:true}).click();
  await expect(page.getByRole('button', {name:'Undo', exact:true})).toBeEnabled();
  const paths = () => page.locator('.vue-flow__edge .vue-flow__edge-path').evaluateAll(nodes => nodes.map(n => n.getAttribute('d')));
  const accepted = await paths();
  expect(accepted).toHaveLength(3);
  expect(new Set(accepted.map(p => p?.split('L')[0])).size).toBe(3);
  await page.waitForTimeout(500);
  await page.reload();
  await expect(page.locator('.archi-node')).toHaveCount(4);
  expect(await paths()).toEqual(accepted);
  await page.screenshot({path:`test-results/connector-spacing-${info.project.name}.png`, fullPage:true});
});
