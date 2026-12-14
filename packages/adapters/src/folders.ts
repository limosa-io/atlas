import type { Model } from "../../core/src/model.js";
import { catalog, type Catalog } from "../../core/src/catalog.js";
import { array, txt } from "./xml.js";
export function readFolders(model: Model, native: boolean) {
  const folders: Catalog["folders"] = [];
  function walk(entries: any[], parent?: string) {
    for (const row of entries) {
      if (row["@identifierRef"]) continue;
      const name = native ? row["@name"] : txt(array(row.label)[0]);
      const children = array(native ? row.folder : row.item);
      const id = String(row["@id"] ?? "folder-" + folders.length);
      folders.push({
        id,
        name: name || "Folder",
        parent,
        items: (native ? array(row.element) : children)
          .map((o) => o[native ? "@id" : "@identifierRef"])
          .filter(Boolean),
      });
      walk(children, id);
    }
  }
  walk(model.folders);
  if (folders.length) model.catalog = { ...catalog(model), folders };
}
export function exchangeFolders(model: Model) {
  const folders = catalog(model).folders;
  const ids = new Set(
    [...model.elements, ...model.relationships, ...model.views].map(
      (e) => e.id,
    ),
  );
  // Exchange permits references alongside top-level folders. Keep them on
  // rebuild unless the record has been removed or moved into a folder.
  const assigned = new Set(folders.flatMap((f) => f.items));
  const roots =
    model.source?.format === "exchange"
      ? model.folders.filter((item: any) => {
          const id = item?.["@identifierRef"];
          return ids.has(id) && !assigned.has(id);
        })
      : [];
  function walk(parent?: string, depth = 0): any[] {
    if (depth > 100) throw Error("Invalid folder hierarchy.");
    return folders
      .filter((f) => f.parent === parent)
      .map((f) => ({
        label: f.name,
        item: [
          ...walk(f.id, depth + 1),
          ...f.items
            .filter((id) => ids.has(id))
            .map((id) => ({ "@identifierRef": id })),
        ],
      }));
  }
  return [...roots, ...walk()];
}
export function archiFolders(model: Model) {
  const folders = model.catalog?.folders;
  if (!folders) return model.folders;
  const native = new Map<string, any>();
  function index(rows: any[]) {
    for (const r of rows) {
      native.set(r["@id"], r);
      index(array(r.folder));
    }
  }
  if (model.source?.format === "archi") index(model.folders);
  function walk(parent?: string, depth = 0): any[] {
    if (depth > 100) throw Error("Invalid folder hierarchy.");
    return folders!
      .filter((f) => f.parent === parent)
      .map((f) => ({
        ...native.get(f.id),
        "@id": f.id,
        "@name": f.name,
        "@type": parent
          ? undefined
          : (native.get(f.id)?.["@type"] ?? "business"),
        folder: walk(f.id, depth + 1),
        element: f.items.map((id) => ({ "@id": id })),
      }));
  }
  return walk();
}
