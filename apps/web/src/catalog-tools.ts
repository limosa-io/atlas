import { catalog, type Catalog } from "../../../packages/core/src/catalog";
import { plain, useEditor } from "./store";
import { work } from "./processing-client";
import { download } from "./local-files";
import type { Command } from "../../../packages/core/src/commands";
import { computed } from "vue";
export function useCatalog() {
  const store = useEditor();
  const data = computed(() => catalog(store.model));
  async function save(commands: Command[]) {
    try {
      store.error = "";
      await store.apply(commands);
      return true;
    } catch (e) {
      store.error = (e as Error).message;
      return false;
    }
  }
  function update(patch: Partial<Catalog>) {
    return save([
      { type: "setCatalog", catalog: plain({ ...data.value, ...patch }) },
    ]);
  }
  async function spreadsheet(rows: string[][], excel: boolean) {
    try {
      const bytes = await work({ type: "inventoryWrite", rows, excel });
      download(
        new Uint8Array(bytes),
        excel
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "text/csv",
        store.model.name + (excel ? ".xlsx" : ".csv"),
      );
    } catch (e) {
      store.error = (e as Error).message;
    }
  }
  return { store, data, save, update, spreadsheet };
}
