import { SaxesParser } from "saxes";
import { guidance } from "./detect.js";
const base = "http://www.bizzdesign.com/metamodels/";
import { emptyModel, layers, relationshipTypes } from "../../core/src/model.js";
type RecordEntry = {
  modelId?: string;
  archimate?: boolean;
  id: string;
  type: string;
  name?: string;
  parentId?: string;
  attributes: Record<string, string>;
  rect?: Record<string, string>;
  colors?: Record<string, string>[];
  diagramId?: string;
  points?: Record<string, string>[];
};
export function inspectNative(input: Uint8Array) {
  if (input.length > 128 * 1024 * 1024)
    throw Error("Native inspection supports up to 128 MB.");
  const unsupported = new Set<string>();
  const metamodels: string[] = [],
    models: RecordEntry[] = [],
    diagrams: RecordEntry[] = [],
    objects: RecordEntry[] = [],
    relationships: RecordEntry[] = [],
    occurrences: RecordEntry[] = [],
    references: RecordEntry[] = [];
  const stack: {
    entry?: RecordEntry;
    label?: RecordEntry;
    package?: boolean;
  }[] = [];
  const parser = new SaxesParser({ xmlns: true });
  let pkg: RecordEntry | undefined,
    resources = 0,
    classes = 0,
    count = 0;
  const fail = () => {
    throw Error("Cannot reliably decode this Bizzdesign package. " + guidance);
  };
  parser.on("doctype", fail);
  parser.on("error", fail);
  parser.on("opentag", (tag) => {
    if (stack.length > 256 || ++count > 3000000) fail();
    const { local, uri, attributes: a } = tag;
    const parent = stack.at(-1),
      frame: (typeof stack)[number] = {
        entry: parent?.entry,
        package: parent?.package,
      };
    stack.push(frame);
    if (
      stack.length === 1 &&
      (local !== "MM_Document" ||
        a.version?.value !== "2.0" ||
        a.format?.value !== "XML")
    )
      fail();
    if (local === "bytes" && a.mimeType) resources++;
    if (uri === base + "builtins") {
      if (local === "MM_MetaModel") metamodels.push(a.nm?.value);
      if (local === "MM_ClassType") classes++;
    }
    const isPackage =
      uri === base + "MM_ModelPackage" && local === "MM_ModelPackage";
    if (!isPackage && !frame.package) return;
    const attrs = () =>
      Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v.value]));
    if (
      (local === "nm" || (local === "MM_Value" && a.name?.value === "nm")) &&
      frame.entry
    )
      frame.label = frame.entry;
    if (local === "MM_Rect" && frame.entry) frame.entry.rect = attrs();
    if (local === "MM_Color" && frame.entry)
      (frame.entry.colors ??= []).push(attrs());
    if (local === "MM_Point" && frame.entry)
      (frame.entry.points ??= []).push(attrs());
    if (!a.id || !uri.startsWith(base)) return;
    let list: RecordEntry[] | undefined;
    if (local.endsWith("MM_Model")) {
      list = models;
      if (uri !== base + "ArchiMate3.0" && uri !== base + "UML")
        unsupported.add(uri.slice(base.length));
    } else if (uri === base + "MM_Diagram") {
      if (local === "MM_Diagram") list = diagrams;
      if (["MM_Node", "MM_DirectedRel"].includes(local)) list = occurrences;
    } else if (uri === base + "ArchiMate3.0" || uri === base + "UML") {
      if (a.from && a.to) list = relationships;
      else if (a.to && local.endsWith("Ref")) list = references;
      else if (!a.name) list = objects;
    }
    if (!list && !isPackage) return;
    if (
      objects.length +
        relationships.length +
        references.length +
        occurrences.length +
        models.length +
        diagrams.length >
      300000
    )
      fail();
    const entry: RecordEntry = {
      id: a.id.value,
      type: tag.name,
      archimate: uri === base + "ArchiMate3.0",
      modelId: list === models ? a.id.value : parent?.entry?.modelId,
      parentId: parent?.entry?.id,
      attributes: attrs(),
    };
    if (list === occurrences)
      entry.diagramId = parent?.entry?.diagramId ?? parent?.entry?.id;
    if (isPackage) {
      if (pkg) fail();
      pkg = entry;
      frame.package = true;
    }
    list?.push(entry);
    frame.entry = entry;
  });
  parser.on("text", (text) => {
    const e = stack.at(-1)?.label;
    if (e && !e.name) e.name = text.trim();
  });
  parser.on("closetag", () => {
    stack.pop();
  });
  const decoder = new TextDecoder("utf8", { fatal: true });
  for (let i = 0; i < input.length; i += 65536)
    parser.write(
      decoder.decode(input.subarray(i, i + 65536), { stream: true }),
    );
  parser.write(decoder.decode()).close();
  if (!pkg) throw Error("Missing Bizzdesign model package. " + guidance);
  const labels = new Map(objects.map((o) => [o.id, o.name]));
  const targets = new Map(references.map((o) => [o.id, o.attributes.to]));
  const byId = new Map(diagrams.map((o) => [o.id, o]));
  for (const o of occurrences) {
    const semantic = o.attributes.mm_semanticObject;
    o.name = labels.get(targets.get(semantic) ?? semantic);
    const d = byId.get(o.diagramId ?? "");
    if (d && o.attributes.mm_concept === "Canvas") d.name = o.name;
  }
  return {
    unsupported: [...unsupported],
    package: pkg,
    metamodels,
    classes,
    resources,
    models,
    diagrams,
    objects,
    relationships,
    references,
    occurrences,
  };
}

export function convertNative(
  inventory: ReturnType<typeof inspectNative>,
  modelId: string,
  issues: string[],
) {
  const selected = inventory.models.find(
    (x) => x.archimate && x.id === modelId,
  );
  if (!selected) throw Error("Select an ArchiMate model from this package.");
  const m = emptyModel(selected.name || "Bizzdesign model");
  const id = (key: string) => "biz-" + key;
  m.id = id(modelId);
  m.views = [];
  m.properties = {
    "Bizzdesign package": inventory.package.name || inventory.package.id,
    "Bizzdesign model ID": modelId,
  };
  const belongs = (r: RecordEntry) => r.modelId === modelId;
  const refs = new Map(
    inventory.references.filter(belongs).map((r) => [r.id, r.attributes.to]),
  );
  const resolve = (key: string) => refs.get(key) ?? key;
  const common = (r: RecordEntry, type: string) => ({
    id: id(r.id),
    type,
    labels: { en: r.name || "" },
    documentation: {},
    properties: { "Bizzdesign ID": r.id, "Bizzdesign type": r.type },
  });
  const types = new Set<string>(Object.values(layers).flat());
  const aliases = new Map([
    ["CompositeGrouping", "Grouping"],
    ["IMPlateau", "Plateau"],
    ["IMWorkpackage", "WorkPackage"],
    ["IMDeliverable", "Deliverable"],
    ["IMGap", "Gap"],
    ["ApplicationDataObject", "DataObject"],
    ["BusinessProduct", "Product"],
    ["BusinessRepresentation", "Representation"],
    ["BusinessContract", "Contract"],
  ]);
  const elements = new Set<string>(),
    relationships = new Set<string>();
  const skipped = new Set<string>();
  for (const o of inventory.objects.filter(belongs)) {
    const local = o.type.split(":").pop()!,
      type =
        aliases.get(local) ??
        (types.has(local)
          ? local
          : local.replace(
              /^(Strategy|Motivation|Technology|Physical)(?=[A-Z])/,
              "",
            ));
    if (!types.has(type)) {
      if (!/(Scheme|View|Folder)$/.test(local)) skipped.add(local);
      continue;
    }
    elements.add(o.id);
    m.elements.push(common(o, type));
  }
  for (const r of inventory.relationships.filter(belongs)) {
    const local = r.type.split(":").pop()!;
    const type =
      relationshipTypes.find((t) =>
        local.replace(/Realisation$/, "Realization").endsWith(t),
      ) ?? (local.endsWith("Use") ? "Serving" : undefined);
    const source = resolve(r.attributes.from),
      target = resolve(r.attributes.to);
    if (!type || !elements.has(source) || !elements.has(target)) {
      skipped.add(local);
      continue;
    }
    relationships.add(r.id);
    m.relationships.push({
      ...common(r, type),
      source: id(source),
      target: id(target),
    });
  }
  const grouped = new Map<string, RecordEntry[]>();
  for (const o of inventory.occurrences.filter(belongs)) {
    const key = o.diagramId!;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(o);
  }
  const targets = new Map<string, string>();
  for (const [diagram, entries] of grouped) {
    const canvas = entries.find((o) => o.attributes.mm_concept === "Canvas");
    if (canvas?.attributes.mm_semanticObject)
      targets.set(resolve(canvas.attributes.mm_semanticObject), id(diagram));
  }
  const entriesById = new Map(
    inventory.objects.filter(belongs).map((o) => [o.id, o]),
  );
  const nativeFolders = Array.from(entriesById.values()).filter((o) =>
    o.type.endsWith(":AbstractFolder"),
  );
  if (nativeFolders.length) {
    const directory = new Map(
      nativeFolders.map((o) => [
        o.id,
        {
          id: id(o.id),
          name: o.name || "Folder",
          items: [] as string[],
          parent: undefined as string | undefined,
        },
      ]),
    );
    function parentFolder(key: string) {
      let parent = entriesById.get(key)?.parentId;
      for (let depth = 0; parent && depth < 256; depth++) {
        if (directory.has(parent)) return directory.get(parent);
        parent = entriesById.get(parent)?.parentId;
      }
    }
    for (const [key, f] of directory) f.parent = parentFolder(key)?.id;
    for (const key of elements) parentFolder(key)?.items.push(id(key));
    for (const [key, view] of targets) parentFolder(key)?.items.push(view);
    m.catalog = {
      folders: [...directory.values()],
      fields: [],
      filters: [],
      templates: [],
    };
  }
  const scale = (value: string) => Math.round(Number(value) / 3);
  for (const d of inventory.diagrams.filter(belongs)) {
    const entries = grouped.get(d.id) ?? [];
    const nodes = new Set(
      entries
        .filter((o) => o.rect && o.attributes.mm_concept !== "Canvas")
        .map((o) => o.id),
    );
    const v: (typeof m.views)[number] = {
      id: id(d.id),
      labels: { en: d.name || "Diagram " + d.id },
      documentation: {},
      viewpoint: "",
      nodes: [],
      connections: [],
    };
    for (const o of entries) {
      const a = o.attributes,
        key = resolve(a.mm_semanticObject);
      const style: Record<string, string> = {};
      for (const c of o.colors ?? []) {
        if (c.mm_r)
          style[c.name === "mm_lineColor" ? "lineColor" : "fillColor"] =
            "#" +
            [c.mm_r, c.mm_g, c.mm_b]
              .map((x) => (Number(x) || 0).toString(16).padStart(2, "0"))
              .join("");
      }
      if (o.rect && nodes.has(o.id)) {
        const { x, y, w, h } = o.rect,
          elementId = elements.has(key) ? id(key) : undefined;
        const viewRef = targets.get(key);
        if (!elementId && !viewRef)
          skipped.add(a.mm_concept || "Unresolved shape");
        v.nodes.push({
          id: id(o.id),
          elementId,
          viewRef,
          kind: elementId ? "element" : viewRef ? "viewReference" : "shape",
          label: elementId ? undefined : o.name || a.mm_concept,
          parentId:
            o.parentId && nodes.has(o.parentId) ? id(o.parentId) : undefined,
          x: scale(x),
          y: scale(y),
          width: Math.max(1, scale(w)),
          height: Math.max(1, scale(h)),
          style,
        });
      } else if (a.mm_from && a.mm_to) {
        if (!nodes.has(a.mm_from) || !nodes.has(a.mm_to)) {
          skipped.add("Unresolved connector");
          continue;
        }
        const relationshipId = relationships.has(key) ? id(key) : undefined;
        v.connections.push({
          id: id(o.id),
          source: id(a.mm_from),
          target: id(a.mm_to),
          kind: relationshipId ? "relationship" : "annotation",
          relationshipId,
          label: o.name,
          bendpoints: (o.points ?? []).map((p) => ({
            x: scale(p.mm_x),
            y: scale(p.mm_y),
          })),
          style,
        });
      }
    }
    m.views.push(v);
  }
  if (!elements.size && !m.views.some((v) => v.nodes.length))
    throw Error("This model has no convertible ArchiMate content.");
  if (skipped.size)
    issues.push(
      "Unsupported or unresolved records: " + [...skipped].join(", "),
    );
  issues.push(
    "Review nested positions, labels and connector geometry. Native decorations and profiles may be omitted.",
  );
  return m;
}
