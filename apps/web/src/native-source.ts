import { openDB } from "idb";
import type { Model } from "../../../packages/core/src/model.js";
const open = () =>
  openDB("atlas-native-sources", 1, {
    upgrade(db) {
      db.createObjectStore("packages");
    },
  });
export async function retainNative(file: File) {
  const key = crypto.randomUUID();
  const db = await open();
  try {
    await db.put("packages", file, key);
  } finally {
    db.close();
  }
  return key;
}
export async function nativeSource(model: Model) {
  const key = model.source?.localKey;
  if (!key || !model.source || model.source.xml) return model;
  const blob = await retainedPackage(key);
  const xml = new TextDecoder("utf8", {
    ignoreBOM: true,
    fatal: true,
  }).decode(await blob.arrayBuffer());
  return { ...model, source: { ...model.source, xml } };
}
export async function retainedPackage(key: string) {
  const db = await open();
  try {
    const blob: Blob | undefined = await db.get("packages", key);
    if (!blob)
      throw Error(
        "The original package is stored on the importing device. Use that device for native updates.",
      );
    return blob;
  } finally {
    db.close();
  }
}
