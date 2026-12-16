import { contentSchema, type Part, type StructuredContent } from "./content.js";
import { uid } from "./schemas.js";
type Child = Exclude<Part["children"][number], { part: string }> | DocumentPart;

/** Mutable working tree for a single command. Only ordered parts enter history. */
export class DocumentPart {
  parentElement?: DocumentPart;
  childNodes: Child[] = [];
  constructor(
    readonly tree: DocumentTree,
    readonly data: Omit<Part, "children">,
  ) {}
  get id() {
    return this.getAttribute("id") ?? "";
  }
  set id(value: string) {
    this.setAttribute("id", value);
  }
  get localName() {
    return this.data.type;
  }
  get prefix() {
    return this.data.prefix;
  }
  get namespaceURI() {
    return this.data.namespace;
  }
  get attributes() {
    return this.data.attributes;
  }
  get children() {
    return this.childNodes.filter((c) => c instanceof DocumentPart);
  }
  get firstChild() {
    return this.childNodes[0] ?? null;
  }
  get textContent(): string {
    return this.childNodes
      .map((c) =>
        typeof c === "string"
          ? c
          : c instanceof DocumentPart
            ? c.textContent
            : "",
      )
      .join("");
  }
  set textContent(value: string) {
    for (const child of this.children) child.parentElement = undefined;
    this.childNodes = [value];
  }
  getAttribute(name: string) {
    return this.attributes.find((a) => a.name === name)?.value;
  }
  setAttribute(name: string, value: string) {
    this.setAttributeNS("", name, value);
  }
  setAttributeNS(namespace: string, name: string, value: string) {
    const a = this.attributes.find((a) => a.name === name);
    if (a) {
      a.value = value;
      a.namespace = namespace;
    } else this.attributes.push({ name, namespace, value });
  }
  removeAttribute(name: string) {
    this.data.attributes = this.attributes.filter((a) => a.name !== name);
  }
  lookupPrefix(uri: string): string | undefined {
    return (
      this.attributes
        .find((a) => a.name.startsWith("xmlns:") && a.value === uri)
        ?.name.slice(6) ?? this.parentElement?.lookupPrefix(uri)
    );
  }
  remove() {
    if (this.parentElement) {
      const siblings = this.parentElement.childNodes;
      siblings.splice(siblings.indexOf(this), 1);
      this.parentElement = undefined;
    }
  }
  insertBefore(child: Child, before: Child | null) {
    if (child === before && child instanceof DocumentPart) return;
    if (child instanceof DocumentPart) {
      for (let p: DocumentPart | undefined = this; p; p = p.parentElement)
        if (p === child) throw Error("Containment cycle.");
      child.remove();
      child.parentElement = this;
    }
    const i =
      before === null
        ? this.childNodes.length
        : this.childNodes.indexOf(before);
    if (i < 0) throw Error("Unknown position.");
    this.childNodes.splice(i, 0, child);
  }
  appendChild(child: DocumentPart) {
    this.insertBefore(child, null);
    return child;
  }
  append(...nodes: Child[]) {
    for (const node of nodes) this.insertBefore(node, null);
  }
  prepend(child: DocumentPart) {
    this.insertBefore(child, this.firstChild);
  }
  replaceWith(next: DocumentPart) {
    this.parentElement!.insertBefore(next, this);
    this.remove();
  }
  descendants(): DocumentPart[] {
    const result: DocumentPart[] = [];
    function walk(p: DocumentPart) {
      for (const c of p.children) {
        result.push(c);
        walk(c);
      }
    }
    walk(this);
    return result;
  }
  select(ns: string, type: string) {
    return this.descendants().filter(
      (p) => p.namespaceURI === ns && (type === "*" || p.localName === type),
    );
  }
}
export class DocumentTree {
  readonly root: DocumentPart;
  readonly language: StructuredContent["language"];
  constructor(content: StructuredContent) {
    const tree = contentSchema.parse(content);
    this.language = tree.language;
    const parts = new Map(tree.parts.map((p) => [p.id, p]));
    const build = (id: string): DocumentPart => {
      const { children, ...data } = parts.get(id)!;
      const p = new DocumentPart(this, data);
      for (const c of children)
        p.append(typeof c !== "string" && "part" in c ? build(c.part) : c);
      return p;
    };
    this.root = build(tree.root);
  }
  select(ns: string, type: string) {
    return this.root.select(ns, type);
  }
  find(id: string) {
    return this.root.descendants().find((p) => p.id === id);
  }
  create(namespace: string, type: string, prefix?: string) {
    return new DocumentPart(this, {
      id: uid(),
      namespace,
      type,
      prefix,
      attributes: [],
    });
  }
  copy(p: DocumentPart): DocumentPart {
    const clone = this.create(p.namespaceURI, p.localName, p.prefix);
    clone.data.attributes = p.attributes.map((a) => ({ ...a }));
    for (const c of p.childNodes)
      clone.append(c instanceof DocumentPart ? this.copy(c) : c);
    return clone;
  }
  snapshot(): StructuredContent {
    const parts = [this.root, ...this.root.descendants()].map((p) => ({
      ...p.data,
      children: p.childNodes.map((c) =>
        c instanceof DocumentPart ? { part: c.data.id } : c,
      ),
    }));
    return contentSchema.parse({
      language: this.language,
      root: this.root.data.id,
      parts,
    });
  }
}
