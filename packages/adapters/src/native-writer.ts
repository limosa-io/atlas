import {currentData} from "./structured.js";
import { propertyText } from "../../core/src/schemas.js";
import { documentProjection } from "./native-documents.js";
import { DOMParser, XMLSerializer, type Element as Xml } from "@xmldom/xmldom";
import { SaxesParser } from "saxes";
import {
  label,
  layerOf,
  type Model,
  type Element,
  type Relationship,
  type View,
} from "../../core/src/model.js";
import { structureDiagnostics } from "../../core/src/diagnostics.js";
import { languageOf } from "../../core/src/languages.js";
import { connectionPath } from "../../core/src/routing-geometry.js";
import { convertNative, inspectNative } from "./bizzdesign.js";
import { fingerprint } from "./source.js";

const base = "http://www.bizzdesign.com/metamodels/";
const ns = {
  BPMN: base + "BPMN",
  DMN: base + "DMN",
  ArchiMate: base + "ArchiMate3.0",
  UML: base + "UML",
  MM_Diagram: base + "MM_Diagram",
  MM_ModelPackage: base + "MM_ModelPackage",
};
const encoder = new TextEncoder();
const xml = new XMLSerializer();
const children = (e: Xml) =>
  Array.from(e.childNodes).filter((n): n is Xml => n.nodeType === 1);
const child = (e: Xml, name: string) =>
  children(e).find((n) => n.localName === name);
const all = (e: Xml) => Array.from(e.getElementsByTagName("*"));
const attr = (e: Xml, name: string) => e.getAttribute(name) ?? "";
const key = (e: Xml) => attr(e, "id");
const raw = (s: string) => s.replace(/^biz-/, "");
const refNames = new Set([
  "to",
  "from",
  "mm_semanticObject",
  "mm_from",
  "mm_to",
  "mm_parent",
  "ref",
  "target",
  "source",
  "reference",
]);
function scan(text: string, modelId?: string) {
  const ids = new Set<string>(),
    refs: string[] = [],
    meta = new Set<string>(),
    classes = new Map<string, Set<string>>();
  let metamodel: string | undefined,
    packages = 0;
  const parser = new SaxesParser({ xmlns: true });
  let start = -1,
    end = -1,
    depth = 0,
    level = 0,
    max = -1,
    root = "",
    pkg = false,
    embedded = false,
    count = 0;
  parser.on("doctype", () => {
    throw Error("Document types are unsupported.");
  });
  parser.on("opentag", (t) => {
    if (++depth > 256 || ++count > 3000000)
      throw Error("Package exceeds XML limits.");
    const a = t.attributes,
      id = a.id?.value;
    if (depth === 1) {
      if (
        t.local !== "MM_Document" ||
        a.version?.value !== "2.0" ||
        a.format?.value !== "XML"
      )
        throw Error("Expected MM_Document XML 2.0.");
      root = text.slice(
        text.lastIndexOf("<", parser.position - 1),
        parser.position,
      );
      embedded = a.includeMetaModels?.value === "true";
    }
    if (t.uri === base + "builtins" && t.local === "MM_MetaModel" && a.nm) {
      metamodel = a.nm.value;
      meta.add(metamodel);
      classes.set(metamodel, new Set());
    }
    if (
      metamodel &&
      t.uri === base + "builtins" &&
      t.local === "MM_ClassType" &&
      a.nm
    )
      classes.get(metamodel)!.add(a.nm.value);
    const isPackage =
      t.uri === ns.MM_ModelPackage && t.local === "MM_ModelPackage";
    if (isPackage) {
      pkg = true;
      packages++;
    }
    if (
      modelId === undefined
        ? isPackage
        : t.local.endsWith("MM_Model") && id === modelId
    ) {
      start = text.lastIndexOf("<", parser.position - 1);
      level = depth;
    }
    if (id !== undefined) {
      if (!id || ids.has(id)) throw Error("Duplicate or empty native ID " + id);
      ids.add(id);
      if (/^\d+$/.test(id)) max = Math.max(max, Number(id));
    }
    if (pkg)
      for (const v of Object.values(a))
        if (
          refNames.has(v.local) ||
          (t.local === "Objectref" && v.local === "value")
        )
          if (v.value) refs.push(v.value);
  });
  parser.on("closetag", (t) => {
    if (t.local === "MM_MetaModel" && t.uri === base + "builtins")
      metamodel = undefined;
    if (depth === level) {
      end = parser.position;
      level = 0;
    }
    if (t.local === "MM_ModelPackage" && t.uri === ns.MM_ModelPackage)
      pkg = false;
    depth--;
  });
  parser.write(text).close();
  if (
    packages !== 1 ||
    start < 0 ||
    end <= start ||
    !Number.isSafeInteger(max + 10000000)
  )
    throw Error("Missing model package, model or usable identifier range.");
  if (embedded !== !!meta.size)
    throw Error("Embedded metamodel flag does not match definitions.");
  return {
    start,
    end,
    max,
    ids,
    root,
    embedded,
    meta,
    classes,
    missing: [
      ...new Set(refs.filter((id) => !ids.has(id) && !id.includes("#"))),
    ],
  };
}

export interface NativeOptions {
  mode: "original" | "update" | "create";
  template?: string;
  embedded?: boolean;
}
export interface NativeReview {
  profile: string;
  extension: ".xma" | ".xmam";
  models: string[];
  diagrams: number;
  warnings: string[];
  created: number;
  changed: number;
  removed: number;
  preserved: number;
  bytes: Uint8Array;
}
const names: Record<string, string> = {
  Grouping: "CompositeGrouping",
  Location: "CompositeLocation",
  ImplementationEvent: "IMImplementationEvent",
  Equipment: "PhysicalEquipment",
  Facility: "PhysicalFacility",
  DistributionNetwork: "PhysicalDistributionNetwork",
  Material: "PhysicalMaterial",
  Plateau: "IMPlateau",
  WorkPackage: "IMWorkpackage",
  Deliverable: "IMDeliverable",
  Gap: "IMGap",
  DataObject: "ApplicationDataObject",
  Product: "BusinessProduct",
  Representation: "BusinessRepresentation",
  Contract: "BusinessContract",
  Node: "TechnologyNode",
  Device: "TechnologyDevice",
  SystemSoftware: "TechnologySystemSoftware",
  Artifact: "TechnologyArtifact",
  Path: "TechnologyPath",
  CommunicationNetwork: "TechnologyCommunicationNetwork",
};
function nativeName(type: string) {
  if (type.startsWith("UML.")) return "UML_" + type.slice(4);
  const layer = layerOf(type);
  return (
    names[type] ??
    (["Strategy", "Motivation"].includes(layer) ? layer + type : type)
  );
}
const shell =
  '<?xml version="1.0" encoding="UTF-8"?>\n<MM_Document version="2.0" format="XML" includeMetaModels="false" requiredEngineVersion="1" ' +
  Object.entries(ns)
    .map(([p, u]) => "xmlns:" + p + '="' + u + '"')
    .join(" ") +
  '><MM_StorageUnit><MM_ModelPackage:MM_ModelPackage id="0"/></MM_StorageUnit></MM_Document>';
type ViewTarget = { id: string; type: string; namespace: "ArchiMate" | "UML" };
function viewType(v: View, uml: boolean) {
  if (!uml) return "AllView";
  const family = v.family === "Use case" ? "UseCase" : (v.family ?? "Class");
  return "UML_" + family.replaceAll(" ", "") + "Diagram";
}
export function writeNative(
  model: Model,
  options: NativeOptions,
): NativeReview {
  return writePackage(model, options, new Map());
}
function writePackage(
  model: Model,
  options: NativeOptions,
  viewTargets: Map<string, ViewTarget>,
): NativeReview {
  const retained =
    model.source?.format === "bizzdesign" ? model.source : undefined;
  const create = options.mode === "create";
  const text = create
    ? (options.template ?? (options.embedded ? retained?.xml : shell))
    : retained?.xml;
  if (!text || text.length > 128 * 1024 * 1024)
    throw Error(
      "Choose a compatible Enterprise Studio package with embedded metamodels or restore the original.",
    );
  const review: NativeReview = {
    profile: "MM_Document 2.0 · experimental",
    extension: ".xma",
    models: [],
    diagrams: 0,
    warnings: [],
    created: 0,
    changed: 0,
    removed: 0,
    preserved: 0,
    bytes: new Uint8Array(),
  };
  if (options.mode === "original") {
    review.extension = /includeMetaModels=["']true/.test(text.slice(0, 4096))
      ? ".xmam"
      : ".xma";
    review.bytes = encoder.encode(text);
    return review;
  }
  if (!create && !retained?.modelId) throw Error("Missing imported model ID.");
  const index = scan(text, create ? undefined : retained?.modelId);
  review.extension = index.embedded ? ".xmam" : ".xma";
  if (
    create &&
    options.embedded !== undefined &&
    options.embedded !== index.embedded
  )
    throw Error("The template must match the selected metamodel format.");

  const warn = (s: string) => {
    if (!review.warnings.includes(s)) review.warnings.push(s);
  };
  const documents =
    model.references?.filter(
      (r) => r.format === "dmn" || r.format === "bpmn",
    ) ?? [];
  if (model.references?.length)
    warn(
      "Document links, reference attachments and original XML stay in Atlas. Only selected native models are updated.",
    );
  if (
    model.elements.some((e) => e.type.startsWith("Generic.")) ||
    model.views.some((v) => v.notation === "generic")
  )
    warn("Generic diagrams and custom types are excluded.");
  if (
    !create &&
    retained?.baseline === fingerprint(model) &&
    !documents.some(
      (r) =>
        (r.content && currentData(r)!==r.data) ||
        retained.nativeModels?.some(
          (n) => "biz-" + n.id === r.id && n.name !== r.name,
        ),
    )
  ) {
    review.bytes = encoder.encode(text);
    review.preserved = index.ids.size;
    review.models = retained?.nativeModels?.map((g) => g.name) ?? [model.name];
    review.diagrams = model.views.length;
    return review;
  }
  if (!create && index.missing.length)
    throw Error(
      "Unresolved native references: " + index.missing.slice(0, 8).join(", "),
    );
  if (!create && retained?.nativeModels?.every((m) => m.notation === "generic"))
    throw Error(
      "Generic edits stay in Atlas. Download the original or use Editor JSON.",
    );
  const issue = structureDiagnostics(model).find((d) => d.severity === "error");
  if (issue) throw Error(issue.objectId + " · " + issue.message);
  const elementIds = new Set(model.elements.map((e) => e.id));
  if (model.relationships.some((r) => !elementIds.has(r.source)))
    throw Error(
      "Native export requires an element at the source of each relationship.",
    );
  const groups = retained?.nativeModels;
  if (!create && groups && groups.length > 1) {
    const owners = new Map(
      groups.flatMap((g) => g.items.map((id) => [id, g.id] as const)),
    );
    const choose = (notation: string) =>
      groups.find((g) => g.notation === notation)?.id;
    for (const e of model.elements)
      if (!owners.has(e.id)) {
        const owner = choose(languageOf(e.type).id);
        if (owner) owners.set(e.id, owner);
      }
    for (const r of model.relationships)
      if (!owners.has(r.id)) owners.set(r.id, owners.get(r.source) ?? "");
    // A reference in another model must use the target semantic ID and
    // namespace. Only link existing views during multi-model updates.
    if (model.views.some((v) => v.nodes.some((n) => n.viewRef))) {
      const inventory = inspectNative(encoder.encode(text));
      const objects = new Map(inventory.objects.map((o) => [o.id, o]));
      const refs = new Map(
        inventory.references.map((r) => [r.id, r.attributes.to]),
      );
      const current = new Set(model.views.map((v) => v.id));
      for (const o of inventory.occurrences) {
        if (
          o.attributes.mm_concept !== "Canvas" ||
          !current.has("biz-" + o.diagramId)
        )
          continue;
        const id = o.attributes.mm_semanticObject;
        const target = objects.get(refs.get(id) ?? id);
        if (!target || (!target.archimate && target.notation !== "UML"))
          continue;
        viewTargets.set("biz-" + o.diagramId, {
          id: target.id,
          type: target.type.split(":").pop()!,
          namespace: target.archimate ? "ArchiMate" : "UML",
        });
      }
    }
    let source = text;
    for (const [i, group] of groups.entries()) {
      if (group.notation === "generic") {
        warn(
          "Custom model " + group.name + " is preserved without generic edits.",
        );
        continue;
      }
      const owns = (o: { id: string }) => owners.get(o.id) === group.id;
      const views = model.views.filter(
        (v) =>
          owns(v) ||
          (!owners.has(v.id) && choose(v.notation ?? "archimate") === group.id),
      );
      const catalog = model.catalog
        ? { ...model.catalog, folders: model.catalog.folders.filter(owns) }
        : undefined;
      const sub: Model = {
        ...model,
        name: i ? group.name : model.name,
        elements: model.elements.filter(owns),
        relationships: model.relationships.filter(owns),
        views,
        catalog,
        source: {
          ...retained!,
          modelId: group.id,
          nativeModels: undefined,
          xml: source,
          baseline: undefined,
        },
      };
      const r = writePackage(sub, options, viewTargets);
      source = new TextDecoder("utf8", { ignoreBOM: true }).decode(r.bytes);
      review.models.push(...r.models);
      review.diagrams += r.diagrams;
      review.changed += r.changed;
      review.removed += r.removed;
      review.created += r.created;
      r.warnings.forEach(warn);
    }
    review.preserved = index.ids.size - review.changed - review.removed;
    review.bytes = encoder.encode(source);
    return review;
  }
  let counter = index.max;
  const next = () => String(++counter);
  if (create) {
    // Preallocate semantic IDs for forward links and cycles across models.
    for (const v of model.views) {
      if (v.notation === "generic") continue;
      const uml = v.notation === "uml";
      viewTargets.set(v.id, {
        id: next(),
        type: viewType(v, uml),
        namespace: uml ? "UML" : "ArchiMate",
      });
    }
  }
  const fragment = create
    ? '<MM_ModelPackage:MM_ModelPackage xmlns:MM_ModelPackage="' +
      ns.MM_ModelPackage +
      '"/>'
    : text.slice(index.start, index.end);
  const doc = new DOMParser().parseFromString(
    index.root + fragment + "</MM_Document>",
    "application/xml",
  );
  const root = children(doc.documentElement!)[0];
  const records = new Map(
    [root, ...all(root)].filter((e) => key(e)).map((e) => [key(e), e]),
  );
  const changed = new Set<string>();
  const add = (
    parent: Xml,
    p: keyof typeof ns | "",
    local: string,
    attrs: Record<string, string> = {},
    value?: string,
  ) => {
    if (!/^[A-Za-z_][\w.-]*$/.test(local))
      throw Error("Unsupported native type " + local);
    if (
      index.embedded &&
      /^(UML_|BPMN_|DMN_)/.test(local) &&
      !index.classes.get(p)?.has(local)
    )
      throw Error("Template lacks " + p + " class " + local + ".");
    const e = p
      ? doc.createElementNS(ns[p], p + ":" + local)
      : doc.createElement(local);
    if (p) e.setAttribute("id", next());
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    if (value !== undefined) e.textContent = value;
    parent.appendChild(e);
    return e;
  };
  const ensure = (
    parent: Xml,
    p: keyof typeof ns,
    local: string,
    name: string,
  ) => child(parent, local) ?? add(parent, p, local, { name });
  const set = (e: Xml, name: string, value: string) => {
    let values = child(e, "MM_ProfileValues");
    let v = values && children(values).find((n) => attr(n, "name") === name);
    if (name === "nm") v ??= child(e, "nm");
    if (!v) {
      values ??= add(e, "", "MM_ProfileValues");
      v = add(values, "", "MM_Value", {
        name,
        type: name === "doc" ? "rtf" : "string",
        "xml:lang": "en",
      });
    }
    if (children(v).length)
      throw Error("Cannot replace structured profile " + name);
    v.textContent =
      name === "doc" && attr(v, "type") === "rtf"
        ? "{\\rtf1 " + value.replace(/[{}\\]/g, "\\$&") + "}"
        : value;
    changed.add(key(e));
  };
  const rename = (e: Xml, value: string, old?: string) => {
    if (value !== old) set(e, "nm", value);
  };
  const pkg = "MM_ModelPackage",
    g = "MM_Diagram";
  let models = root;
  if (create) {
    root.setAttribute("id", next());
    add(root, "", "nm", {}, model.name);
    add(root, pkg, "MM_Folders", { name: "folders" });
    models = add(root, pkg, "MM_Models", { name: "models" });
    add(root, pkg, "DependencyRelations", { name: "dependencyRelations" });
    add(
      add(
        add(root, pkg, "MM_Languages", { name: "languages" }),
        pkg,
        "MM_Language",
        { isDefault: "true" },
      ),
      "",
      "nm",
      {},
      "en",
    );
    add(root, pkg, "MM_Users", { name: "users" });
  }
  const baseline = create
    ? undefined
    : convertNative(
        inspectNative(
          encoder.encode(
            index.root + fragmentWrapper(fragment) + "</MM_Document>",
          ),
        ),
        retained!.modelId!,
        [],
        retained?.typeMappings,
      );
  function fragmentWrapper(body: string) {
    return (
      '<p:MM_ModelPackage xmlns:p="' +
      ns.MM_ModelPackage +
      '" id="wrapper">' +
      body +
      "</p:MM_ModelPackage>"
    );
  }
  const oldElements = new Map(
    [...(baseline?.elements ?? []), ...(baseline?.relationships ?? [])].map(
      (e) => [e.id, e],
    ),
  );
  const oldViews = new Map(baseline?.views.map((v) => [v.id, v]));
  const selected = new Set(retained?.selectedDiagrams);
  const remove = (e?: Xml) => {
    if (e?.parentNode) e.parentNode.removeChild(e);
  };
  const ids = new Map<string, string>();
  const objects = new Map<string, Xml>();
  const diagrams = new Map<string, Xml>();
  const native = (id: string) => {
    const v = ids.get(id);
    if (!v) throw Error("Unresolved Atlas reference " + id);
    return v;
  };
  const targets: { p: "ArchiMate" | "UML" | "BPMN" | "DMN"; project: Model }[] =
    [];
  if (create || root.namespaceURI === ns.ArchiMate)
    targets.push({ p: "ArchiMate", project: model });
  if (create || root.namespaceURI === ns.UML)
    targets.push({ p: "UML", project: model });
  for (const doc of documents)
    if (create || doc.id === "biz-" + retained?.modelId) {
      targets.push({
        p: doc.format === "dmn" ? "DMN" : "BPMN",
        project: documentProjection(doc, warn),
      });
    }
  for (const { p, project } of targets) {
    const uml = p === "UML",
      lang = uml ? "uml" : "archimate",
      isDoc = p === "DMN" || p === "BPMN";
    ids.clear();
    objects.clear();
    diagrams.clear();
    if (isDoc) {
      const problem = structureDiagnostics(project).find(
        (d) => d.severity === "error",
      );
      if (problem) throw Error(problem.objectId + " · " + problem.message);
    }
    const elements = new Map(project.elements.map((e) => [e.id, e]));
    const views = project.views.filter(
      (v) => isDoc || (v.notation ?? "archimate") === lang,
    );
    const concepts = project.elements.filter(
      (e) => isDoc || languageOf(e.type).id === lang,
    );
    if (create && !views.length && !concepts.length) continue;
    if (index.embedded && !index.classes.get(p)?.has(p + "MM_Model"))
      throw Error("Missing embedded " + p + " metamodel.");
    const name =
      project.name +
      (create && uml && model.views.some((v) => !v.notation) ? " UML" : "");
    review.models.push(name);
    review.diagrams += views.length;
    const m = create ? add(models, p, p + "MM_Model") : root;
    rename(m, name, baseline?.name);
    const modules = ensure(m, pkg, "MM_Modules", "modules");
    const semantic =
      children(modules).find((n) => attr(n, "nm") === "SemanticModule") ??
      add(modules, pkg, "MM_Module", { nm: "SemanticModule", metaModel: p });
    const component = ensure(semantic, p, p + "Component", "root");
    if (create) rename(component, name);
    ensure(component, p, "DomainDataSet", "domainDataSet");
    ensure(component, p, "AbstractCommandContainers", "commandContainers");
    const schemes = ensure(component, p, "AbstractSchemes", "schemes");
    const viewList = ensure(component, p, "AbstractViews", "views");
    const folders = ensure(component, p, "AbstractFolders", "folders");
    const folderNodes = new Map<string, Xml>(),
      folderByItem = new Map<string, Xml>();
    const byFolder = new Map(project.catalog?.folders.map((f) => [f.id, f]));
    function folder(id: string, seen = new Set<string>()): Xml {
      const found = folderNodes.get(id);
      if (found) return found;
      const f = byFolder.get(id);
      if (!f || seen.has(id) || seen.size > 200)
        throw Error("Invalid folder hierarchy.");
      seen.add(id);
      const parent = f.parent
        ? ensure(folder(f.parent, seen), p, "AbstractFolders", "folders")
        : folders;
      const prev = baseline?.catalog?.folders.find((o) => o.id === id);
      const n = prev ? records.get(raw(id))! : add(parent, p, "AbstractFolder");
      if (prev && prev.parent !== f.parent) parent.appendChild(n);
      if (!prev) add(n, "", "nm", {}, f.name);
      else rename(n, f.name, prev.name);
      folderNodes.set(id, n);
      for (const item of f.items) folderByItem.set(item, n);
      return n;
    }
    if (!isDoc) for (const f of byFolder.keys()) folder(f);
    function scheme(e: Element) {
      const parent = folderByItem.get(e.id);
      const container = parent
        ? ensure(parent, p, "AbstractSchemes", "schemes")
        : schemes;
      const layer =
        p === "DMN"
          ? "DMN_Decision"
          : p === "BPMN"
            ? "BPMN_Process"
            : uml
              ? "UML_Elements"
              : nativeName(e.type).startsWith("Physical")
                ? "Physical"
                : layerOf(e.type) === "Other"
                  ? "Composite"
                  : layerOf(e.type) === "Implementation"
                    ? "IM"
                    : layerOf(e.type);
      const type = layer + "Scheme";
      let scheme = child(container, type);
      if (!scheme) {
        scheme = add(container, p, type);
        rename(scheme, layer);
      }
      return scheme;
    }
    function update(e: Element, node: Xml, old?: Element) {
      rename(node, label(e), old && label(old));
      if ((e.documentation.en ?? "") !== (old?.documentation.en ?? ""))
        set(node, "doc", e.documentation.en ?? "");
      for (const [k, v] of Object.entries(e.properties)) {
        if (k.startsWith("Bizzdesign ") || old?.properties[k] === v) continue;
        if (k.startsWith("Profile.") && old?.properties[k] !== undefined)
          set(node, k.slice(8), propertyText(v));
        else if (uml && ["Attributes", "Operations"].includes(k)) {
          const what = k.slice(0, -1),
            list = ensure(node, p, "UML_" + k, "owned" + what);
          const items = children(list);
          const names = propertyText(v).split("\n").filter(Boolean);
          if (items.length > names.length)
            throw Error(
              "Removing referenced UML members requires review in Enterprise Studio.",
            );
          names.forEach((s, i) =>
            rename(items[i] ?? add(list, p, "UML_" + what), s),
          );
        } else
          warn(
            "Unmapped properties, multiplicities and profile fields remain in Atlas.",
          );
      }
      for (const k of Object.keys(old?.properties ?? {}))
        if (k.startsWith("Profile.") && !(k in e.properties))
          warn("Deleted profile values are retained in the native source.");
      objects.set(e.id, node);
      ids.set(e.id, key(node));
    }
    for (const e of concepts) {
      const old = oldElements.get(e.id),
        type = nativeName(e.type);
      if (!old && index.embedded && !index.classes.get(p)?.has(type))
        throw Error("Template lacks " + p + " class " + type + ".");
      if (old && old.type !== e.type)
        throw Error(
          "Native retyping needs a compatible scheme. Create a new package instead.",
        );
      let n = old ? records.get(raw(e.id)) : undefined;
      const f = folderByItem.get(e.id);
      const prevFolder = baseline?.catalog?.folders.find((o) =>
        o.items.includes(e.id),
      );
      if (
        !n ||
        prevFolder?.id !== [...folderNodes].find(([, v]) => v === f)?.[0]
      ) {
        const aliases: Record<string, string> = {
          ApplicationCollaboration: "ApplicationComponent",
          TechnologyCollaboration: "TechnologyNode",
          TechnologyDevice: "TechnologyNode",
          TechnologySystemSoftware: "TechnologyNode",
          BusinessContract: "BusinessObject",
          BusinessCollaboration: "BusinessRole",
        };
        const owner =
          aliases[type] ??
          (type.startsWith("Motivation") && type !== "MotivationStakeholder"
            ? "MotivationElement"
            : type);
        const plural =
          p === "BPMN"
            ? "BPMN_FlowElements"
            : owner === "StrategyCourseOfAction"
              ? "StrategyCoursesOfAction"
              : owner.endsWith("ss")
                ? owner + "es"
                : owner.endsWith("y") && !owner.endsWith("ay")
                  ? owner.slice(0, -1) + "ies"
                  : owner + "s";
        const field =
          (
            {
              StrategyValueStreams: "streams",
              StrategyCoursesOfAction: "courses",
              MotivationElements: "motivations",
              IMImplementationEvents: "events",
              PhysicalDistributionNetworks: "networks",
              TechnologyCommunicationNetworks: "networks",
            } as Record<string, string>
          )[plural] ??
          plural.replace(
            /^(DMN_|BPMN_|Application|Business|Technology|Strategy|Motivation|IM|Physical|Composite)/,
            "",
          );
        const list = uml
          ? ensure(
              scheme(e),
              p,
              "UML_PackageableElements",
              "packageableElement",
            )
          : ensure(
              scheme(e),
              p,
              plural,
              field.charAt(0).toLowerCase() + field.slice(1),
            );
        if (n) list.appendChild(n);
        else n = add(list, p, type);
      }
      update(e, n, old);
    }
    for (const r of project.relationships) {
      const source = elements.get(r.source);
      if (!source || (!isDoc && languageOf(source.type).id !== lang)) continue;
      const old = oldElements.get(r.id) as Relationship | undefined;
      const from = native(r.source),
        to = native(r.target);
      const type = isDoc
        ? r.type
        : uml
          ? "UML_" + r.type
          : r.type === "Association"
            ? "ElementElementAssociation"
            : objects.get(r.source)!.localName! +
              objects.get(r.target)!.localName! +
              (r.type === "Serving"
                ? "Use"
                : r.type === "Realization"
                  ? "Realisation"
                  : r.type);
      if (!old && index.embedded && !index.classes.get(p)?.has(type))
        throw Error("Template lacks " + p + " relationship " + type + ".");
      let n = old ? records.get(raw(r.id)) : undefined;
      if (
        n &&
        old &&
        (old.type !== r.type ||
          old.source !== r.source ||
          old.target !== r.target)
      ) {
        if (n.localName !== type)
          throw Error(
            "Changing the native relationship class would invalidate typed references. Create a new package.",
          );
        n.setAttribute("from", from);
        n.setAttribute("to", to);
        changed.add(key(n));
      }
      n ??= add(
        p === "BPMN"
          ? ensure(
              scheme(source),
              p,
              "BPMN_ProcessRelations",
              "processRelations",
            )
          : ensure(scheme(source), p, "Relations", "relations"),
        p,
        type,
        { from, to },
      );
      update(r, n, old);
    }
    for (const e of oldElements.values())
      if (!objects.has(e.id)) remove(records.get(raw(e.id)));
    for (const [id, v] of oldViews) {
      if (selected.size && !selected.has(raw(id))) continue;
      const diagram = records.get(raw(id))!;
      const canvas = child(diagram, "MM_Node")!;
      const semantic = records.get(attr(canvas, "mm_semanticObject"));
      if (!views.some((x) => x.id === v.id)) {
        remove(semantic);
        const parent = diagram.parentNode as Xml;
        remove(parent.localName === "MM_Module" ? parent : diagram);
      } else if (semantic) diagrams.set(id, semantic);
    }
    for (const v of views) {
      const old = oldViews.get(v.id);
      const dest = folderByItem.get(v.id);
      const list = dest ? ensure(dest, p, "AbstractViews", "views") : viewList;
      let semantic = diagrams.get(v.id);
      if (!semantic)
        semantic = add(
          list,
          p,
          p === "DMN"
            ? "DMN_DecisionRequirementsDiagram"
            : p === "BPMN"
              ? "BPMN_ProcessSchemeView"
              : viewType(v, uml),
          create && !isDoc ? { id: viewTargets.get(v.id)!.id } : {},
        );
      else if (
        semantic.parentNode !== list &&
        (dest || baseline?.catalog?.folders.some((f) => f.items.includes(v.id)))
      )
        list.appendChild(semantic);
      rename(semantic, label(v), old && label(old));
      ids.set(v.id, key(semantic));
      diagrams.set(v.id, semantic);
      if (p === "ArchiMate" || p === "UML")
        viewTargets.set(v.id, {
          id: key(semantic),
          type: semantic.localName!,
          namespace: p,
        });
    }
    for (const v of views) writeDiagram(v, diagrams.get(v.id)!);
    for (const f of baseline?.catalog?.folders ?? []) {
      if (folderNodes.has(f.id)) continue;
      const node = records.get(raw(f.id));
      if (node) {
        if (
          all(node).some(
            (n) =>
              key(n) && !attr(n, "name") && n.localName !== "AbstractFolder",
          )
        )
          throw Error(
            "Native folder still contains unconverted content: " + f.name,
          );
        remove(node);
      }
    }
    function writeDiagram(v: View, semantic: Xml) {
      const old = oldViews.get(v.id);
      const refs = () => ensure(semantic, p, "RefObjects", "refObjects");
      let d = old ? records.get(raw(v.id)) : undefined;
      if (!d) {
        const module = add(modules, pkg, "MM_Module", {
          nm: "GraphicalModule",
          metaModel: g,
        });
        d = add(module, g, "MM_Diagram", { name: "root" });
        const canvas = add(d, g, "MM_Node", {
          name: "mm_canvas",
          mm_graphicType: "5",
          mm_concept: "Canvas",
          mm_semanticObject: key(semantic),
        });
        add(canvas, g, "MM_Graphics", { name: "mm_graphics" });
        add(canvas, "", "MM_Rect", {
          name: "mm_rect",
          x: "0",
          y: "0",
          w: "2147483647",
          h: "2147483647",
        });
        add(add(module, "", "Any", { name: "tag" }), "", "Objectref", {
          value: key(semantic),
        });
      }
      const canvas = child(d, "MM_Node")!;
      const seen = new Set<string>();
      function occurrence(
        id: string,
        semanticId: string | undefined,
        parent: Xml,
        edge: boolean,
        existing: boolean,
        viewRef?: string,
      ) {
        let n = existing ? records.get(raw(id)) : undefined;
        const target = viewRef ? viewTargets.get(viewRef) : undefined;
        if (viewRef && !target)
          throw Error(
            "Cannot export a link to a missing or unsupported diagram. Include the target in a new package.",
          );
        if (n && target) {
          const prior = records.get(attr(n, "mm_semanticObject"));
          if (
            prior &&
            attr(prior, "to") !== target.id &&
            key(prior) !== target.id
          ) {
            const ref = add(refs(), target.namespace, target.type + "Ref", {
              to: target.id,
            });
            n.setAttribute("mm_semanticObject", key(ref));
            n.setAttribute("mm_concept", target.type);
            changed.add(key(n));
            if (
              prior.localName?.endsWith("Ref") &&
              !all(d!).some((x) => attr(x, "mm_semanticObject") === key(prior))
            )
              remove(prior);
          }
        }
        if (!n) {
          if (!target && (!semanticId || !objects.has(semanticId))) {
            warn(
              "Unsupported notes, images and annotations are omitted from new graphics.",
            );
            return;
          }
          const type = target?.type ?? objects.get(semanticId!)!.localName!;
          const ref = add(refs(), target?.namespace ?? p, type + "Ref", {
            to: target?.id ?? native(semanticId!),
          });
          n = add(
            ensure(parent, g, "MM_Graphics", "mm_graphics"),
            g,
            edge ? "MM_DirectedRel" : "MM_Node",
            {
              mm_semanticObject: key(ref),
              mm_graphicType: edge ? "7" : target ? "3" : "5",
              mm_concept: type,
            },
          );
          add(
            add(n, g, "MM_Graphics", { name: "mm_graphics" }),
            g,
            "MM_Decoration",
            { mm_graphicType: "2", mm_concept: "label", mm_fontSize: "180" },
          );
        }
        ids.set(id, key(n));
        seen.add(id);
        return n;
      }
      function style(
        n: Xml,
        current: Record<string, unknown>,
        prior?: Record<string, unknown>,
      ) {
        for (const k of ["fillColor", "lineColor"]) {
          const color = current[k];
          if (
            typeof color !== "string" ||
            !/^#[0-9a-f]{6}$/i.test(color) ||
            color === prior?.[k]
          )
            continue;
          const parent =
            k === "fillColor" ? ensure(n, g, "MM_Colors", "mm_fillColors") : n;
          const c =
            child(parent, "MM_Color") ??
            add(
              parent,
              g,
              "MM_Color",
              k === "lineColor" ? { name: "mm_lineColor" } : {},
            );
          ["r", "g", "b"].forEach((ch, i) =>
            c.setAttribute(
              "mm_" + ch,
              String(parseInt(color.slice(1 + i * 2, 3 + i * 2), 16)),
            ),
          );
          changed.add(key(n));
        }
      }
      const nodes = new Map(v.nodes.map((n) => [n.id, n])),
        graphics = new Map<string, Xml>();
      function writeNode(
        id: string,
        path = new Set<string>(),
      ): Xml | undefined {
        if (graphics.has(id)) return graphics.get(id);
        const node = nodes.get(id);
        if (!node || path.has(id) || path.size > 128)
          throw Error("Invalid occurrence containment.");
        path.add(id);
        const parent = node.parentId ? writeNode(node.parentId, path) : canvas;
        if (!parent) throw Error("Cannot omit a container with children.");
        const prior = old?.nodes.find((o) => o.id === id);
        if (prior && prior.elementId !== node.elementId)
          throw Error(
            "Changing the element behind a native occurrence requires a new package.",
          );
        if (prior?.viewRef && !node.viewRef)
          throw Error(
            "Remove the linked occurrence to detach its native view reference.",
          );
        const n = occurrence(
          id,
          node.elementId,
          parent,
          false,
          !!prior,
          node.viewRef,
        );
        if (!n) return;
        if (prior && prior.parentId !== node.parentId)
          ensure(parent, g, "MM_Graphics", "mm_graphics").appendChild(n);
        const rect =
          child(n, "MM_Rect") ?? add(n, "", "MM_Rect", { name: "mm_rect" });
        for (const [k, field] of [
          ["x", "x"],
          ["y", "y"],
          ["w", "width"],
          ["h", "height"],
        ] as const)
          if (node[field] !== prior?.[field]) {
            rect.setAttribute(k, String(Math.round(node[field] * 3)));
            changed.add(key(n));
          }
        style(n, node.style, prior?.style);
        graphics.set(id, n);
        return n;
      }
      for (const n of v.nodes) writeNode(n.id);
      for (const c of v.connections) {
        const prior = old?.connections.find((o) => o.id === c.id);
        const n = occurrence(c.id, c.relationshipId, canvas, true, !!prior);
        if (!n) continue;
        for (const [end, k] of [
          ["source", "mm_from"],
          ["target", "mm_to"],
        ] as const)
          if (c[end] !== prior?.[end]) {
            n.setAttribute(k, native(c[end]));
            changed.add(key(n));
          }
        style(n, c.style, prior?.style);
        const points = c.routing
          ? connectionPath(v, c).slice(1, -1)
          : c.bendpoints;
        if (prior && prior.relationshipId !== c.relationshipId)
          throw Error(
            "Changing the relationship behind a native connector requires a new package.",
          );
        if (JSON.stringify(points) !== JSON.stringify(prior?.bendpoints)) {
          remove(child(n, "MM_MultiLine"));
          for (const pt of children(n).filter(
            (x) => x.localName === "MM_Point",
          ))
            remove(pt);
          if (points.length) {
            const line = add(n, g, "MM_MultiLine", { name: "mm_line" });
            for (const pt of points)
              add(line, g, "MM_Point", {
                mm_x: String(Math.round(pt.x * 3)),
                mm_y: String(Math.round(pt.y * 3)),
              });
          }
          changed.add(key(n));
        }
      }
      for (const o of [...(old?.nodes ?? []), ...(old?.connections ?? [])])
        if (!seen.has(o.id)) {
          const n = records.get(raw(o.id))!;
          const ref = records.get(attr(n, "mm_semanticObject"));
          remove(n);
          if (
            ref?.localName?.endsWith("Ref") &&
            !all(d).some((el) => attr(el, "mm_semanticObject") === key(ref))
          )
            remove(ref);
        }
    }
  }
  if (!review.models.length)
    throw Error(
      "No supported model to export. Check the original document is still attached.",
    );
  if (review.diagrams < model.views.length)
    warn("Views outside the selected native model are excluded.");
  warn(
    "Experimental mapping. Check native classes, profile data, labels, styles, attachments and routing in Enterprise Studio.",
  );
  const output =
    text.slice(0, index.start) +
    xml.serializeToString(root) +
    text.slice(index.end);
  const result = scan(output, create ? undefined : retained?.modelId);
  if (result.missing.length)
    throw Error(
      "Unresolved or still referenced native records: " +
        result.missing.slice(0, 8).join(", "),
    );
  review.removed = create
    ? 0
    : [...index.ids].filter((k) => !result.ids.has(k)).length;
  review.created = [...result.ids].filter((k) => !index.ids.has(k)).length;
  review.changed = [...changed].filter(
    (k) => index.ids.has(k) && result.ids.has(k),
  ).length;
  review.preserved = result.ids.size - review.created - review.changed;
  review.bytes = encoder.encode(output);
  return review;
}
