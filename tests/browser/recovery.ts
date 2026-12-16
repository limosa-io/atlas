import {currentData} from "../../packages/adapters/src/structured.js";
import type { Page } from "@playwright/test";
import type { Model } from "../../packages/core/src/model.js";
import type { LocalSnapshot } from "../../apps/web/src/local-projects";

// Exercise the persisted browser format independently of the editor store.
function recovery(page: Page, snapshot?: LocalSnapshot) {
  return page.evaluate(async (snapshot) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("archimate-ai");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<LocalSnapshot | undefined>((resolve, reject) => {
        const tx = db.transaction(
          "recovery",
          snapshot ? "readwrite" : "readonly",
        );
        const store = tx.objectStore("recovery");
        if (snapshot) store.put(snapshot, "active");
        const read = store.get("active");
        tx.oncomplete = () => resolve(read.result);
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }, snapshot);
}

export async function savedModel(page: Page) {
  return (await recovery(page))?.model;
}

export async function loadModel(page: Page, model: Model) {
  await recovery(page, {
    model,
    viewId: model.views[0].id,
    cloud: null,
    dirty: false,
    conflict: false,
  });
  await page.reload();
}

export async function savedDocument(page:Page,index:number){
 const doc=(await savedModel(page))?.references?.at(index);
 return doc?.content?currentData(doc):""
}
