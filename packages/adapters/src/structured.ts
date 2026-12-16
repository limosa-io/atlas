import {
  DOMParser,
  DOMImplementation,
  XMLSerializer,
  type Document,
  type Element,
} from "@xmldom/xmldom";
import {
  contentSchema,
  type StructuredContent,
  type Part,
} from "../../core/src/content.js";
import { type ReferenceDocument } from "../../core/src/schemas.js";
import { decoded, encoded } from "./xml.js";
import { SaxesParser } from "saxes";

function capture(doc: Document, language: StructuredContent["language"]) {
  const parts: Part[] = [];
  function visit(el: Element): string {
    const key = el.getAttribute("id");
    const id = key ? "source:" + key : "part:" + parts.length;
    const part: Part = {
      id,
      type: el.localName ?? el.nodeName,
      namespace: el.namespaceURI ?? "",
      ...(el.prefix ? { prefix: el.prefix } : {}),
      attributes: Array.from(el.attributes, (a) => ({
        name: a.name,
        namespace: a.namespaceURI ?? "",
        value: a.value,
      })),
      children: [],
    };
    parts.push(part);
    for (const child of Array.from(el.childNodes)) {
      if (child.nodeType === 1)
        part.children.push({ part: visit(child as Element) });
      else if (child.nodeType === 8)
        part.children.push({ comment: child.nodeValue ?? "" });
      else if (child.nodeType === 7)
        part.children.push({
          instruction: child.nodeName,
          value: child.nodeValue ?? "",
        });
      else if (child.nodeType === 3 || child.nodeType === 4)
        part.children.push(child.nodeValue ?? "");
    }
    return id;
  }
  return contentSchema.parse({
    language,
    root: visit(doc.documentElement!),
    parts,
  });
}
export function readContent(
  data: string,
  language: StructuredContent["language"],
) {
  const xml = new TextDecoder("utf8", { fatal: true }).decode(decoded(data));
  if (/<!DOCTYPE|<!ENTITY/i.test(xml))
    throw Error("Unsafe document declarations.");
  const parser = new SaxesParser({ xmlns: true });
  let depth = 0;
  parser.on("opentag", () => {
    if (++depth > 256) throw Error("XML nesting exceeds the limit.");
  });
  parser.on("closetag", () => depth--);
  parser.write(xml).close();
  return capture(
    new DOMParser().parseFromString(xml, "application/xml"),
    language,
  );
}
export function structure(r: ReferenceDocument) {
  if (r.format === "bpmn" || r.format === "dmn") {
    r.content = readContent(r.data, r.format);
  }
  return r;
}
/** Project the ordered parts into a transient, detached tree. No XML round trip. */
function projectContent(content: StructuredContent, doc: Document) {
  const index = new Map(content.parts.map((p) => [p.id, p]));
  function build(id: string) {
    const p = index.get(id)!;
    const el = doc.createElementNS(
      p.namespace || null,
      p.prefix ? p.prefix + ":" + p.type : p.type,
    );

    for (const a of p.attributes)
      el.setAttributeNS(a.namespace || null, a.name, a.value);
    for (const c of p.children)
      el.appendChild(
        typeof c === "string"
          ? doc.createTextNode(c)
          : "part" in c
            ? build(c.part)
            : "comment" in c
              ? doc.createComment(c.comment)
              : doc.createProcessingInstruction(c.instruction, c.value),
      );
    return el;
  }
  doc.appendChild(build(content.root));
  return doc;
}
export function currentData(r: ReferenceDocument) {
  if (!r.content) return r.data;
  const tree = contentSchema.parse(r.content);
  if (tree.language !== r.format) throw Error("Mismatched document language.");
  if (
    JSON.stringify(tree) === JSON.stringify(readContent(r.data, tree.language))
  )
    return r.data;
  const doc = new DOMImplementation().createDocument(null, "", null);
  projectContent(tree, doc);
  const xml = new XMLSerializer().serializeToString(doc);
  const bytes = encoded(new TextEncoder().encode(xml));
  readContent(bytes, tree.language);
  return bytes;
}
