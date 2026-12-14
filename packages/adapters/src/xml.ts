import { XMLBuilder, XMLParser } from "fast-xml-parser";
export const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  textNodeName: "#text",
  removeNSPrefix: true,
  parseAttributeValue: false,
  parseTagValue: false,
  processEntities: true,
});
export const builder = new XMLBuilder({
  ignoreAttributes: false,
  attributeNamePrefix: "@",
  textNodeName: "#text",
  format: true,
  suppressEmptyNode: true,
});
export const array = (v: any): any[] =>
  v == null ? [] : Array.isArray(v) ? v : [v];
export const txt = (v: any): string =>
  typeof v === "string" ? v : String(v?.["#text"] ?? "");
export const labels = (v: any): Record<string, string> =>
  Object.fromEntries(array(v).map((x) => [x?.["@lang"] ?? "en", txt(x)]));
export const num = (v: any, f = 0) =>
  Number.isFinite(Number(v)) && v !== undefined ? Number(v) : f;
export const encoded = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 16384)
    s += String.fromCharCode(...b.subarray(i, i + 16384));
  return btoa(s);
};
export const decoded = (s: string) =>
  Uint8Array.from(atob(s), (x) => x.charCodeAt(0));
export const textNodes = (t: Record<string, string>) =>
  Object.entries(t).map(([lang, value]) => ({
    "@xml:lang": lang,
    "#text": value,
  }));
