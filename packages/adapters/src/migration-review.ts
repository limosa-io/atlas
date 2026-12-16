import { type Model, label, uid } from "../../core/src/model.js";
import type { Command } from "../../core/src/commands.js";
import { nativeLanguage } from "./native-selection.js";
import type { inspectNative } from "./bizzdesign.js";

export function nativeOutcomes(
  inventory: ReturnType<typeof inspectNative>,
  m: Model,
  modelIds: string[],
  selectedDiagrams?: string[],
) {
  const selected = new Set(modelIds);
  const included = selectedDiagrams && new Set(selectedDiagrams);
  const ids = new Set(m.views.map((v) => v.id));
  const models = new Map(inventory.models.map((m) => [m.id, m]));
  return [...inventory.models, ...inventory.diagrams].map((o) => ({
    id: o.id,
    name: o.name ?? o.type,
    model: o.modelId ?? "",
    notation:
      o.notation === "MM_Diagram"
        ? (models.get(o.modelId ?? "")?.notation ?? "")
        : (o.notation ?? ""),
    outcome: !selected.has(o.modelId ?? "")
      ? "Preserved in source"
      : selected.has(o.id) ||
          ids.has("biz-" + o.id) ||
          ((!included || included.has(o.id)) &&
            m.references?.some((r) => r.id === "biz-" + o.modelId))
        ? nativeLanguage(models.get(o.modelId ?? "") ?? o) === "generic"
          ? "Editable generic · preserved source only"
          : "Editable · experimental write-back"
        : "Excluded diagram",
  }));
}
export interface Improvements {
  containment: boolean;
  snap: boolean;
  overlap: boolean;
  route: boolean;
  theme: boolean;
  overview: boolean;
}
// Infer a visual parent only when both the semantic composition and the
// existing bounds agree. Ambiguous owners and existing groups stay intact.
function restoreComposition(v: Model["views"][number], model: Model) {
  const links = new Map(
    model.relationships
      .filter((r) => r.type === "Composition")
      .map((r) => [r.id, r]),
  );
  const parents = new Map<string, typeof v.connections>();
  for (const c of v.connections) {
    if (!links.has(c.relationshipId ?? "")) continue;
    if (!parents.has(c.target)) parents.set(c.target, []);
    parents.get(c.target)!.push(c);
  }
  const boxes = new Map(v.nodes.map((n) => [n.id, { ...n }]));
  for (const n of v.nodes) {
    const choices = parents.get(n.id);
    if (n.locked || n.parentId || !n.elementId || choices?.length !== 1)
      continue;
    const c = choices[0],
      p = boxes.get(c.source);
    const rel = links.get(c.relationshipId!)!;
    if (
      !p ||
      p.parentId ||
      p.locked ||
      !p.elementId ||
      p.elementId !== rel.source ||
      n.elementId !== rel.target
    )
      continue;
    if (
      n.x < p.x + 8 ||
      n.y < p.y + 32 ||
      n.x + n.width > p.x + p.width - 8 ||
      n.y + n.height > p.y + p.height - 8
    )
      continue;
    n.x -= p.x;
    n.y -= p.y;
    n.parentId = p.id;
    n.nestingRelationshipId = c.relationshipId;
  }
}
export function improvements(model: Model, options: Improvements) {
  const commands: Command[] = [];
  for (const view of model.views) {
    if (
      !options.containment &&
      !options.snap &&
      !options.overlap &&
      !options.route &&
      !options.theme
    )
      break;
    const v = structuredClone(view);
    if (options.containment) restoreComposition(v, model);
    if (options.theme) v.diagramTheme = "presentation";
    const containers = new Set(v.nodes.map((n) => n.parentId));
    const placed: typeof v.nodes = [];
    for (const n of v.nodes) {
      if (n.locked || n.parentId || containers.has(n.id)) continue;
      if (options.snap) {
        n.x = Math.round(n.x / 10) * 10;
        n.y = Math.round(n.y / 10) * 10;
      }
      if (options.overlap) {
        const hits = placed
          .filter((p) => n.x < p.x + p.width + 12 && n.x + n.width + 12 > p.x)
          .sort((a, b) => a.y - b.y);
        for (const p of hits)
          if (n.y < p.y + p.height + 12 && n.y + n.height + 12 > p.y)
            n.y = p.y + p.height + 12;
      }
      placed.push(n);
    }
    if (options.route)
      for (const edge of v.connections) {
        edge.routing = { mode: "automatic", style: "orthogonal", points: [] };
        edge.bendpoints = [];
      }
    commands.push({ type: "putView", view: v });
  }
  if (options.overview) {
    const v = {
      ...model.views[0],
      id: uid(),
      labels: { en: "Relationship overview" },
      nodes: [] as Model["views"][number]["nodes"],
      connections: [] as Model["views"][number]["connections"],
    };
    const ids = new Map<string, string>();
    const available = new Set(model.elements.map((e) => e.id));
    for (const r of model.relationships) {
      for (const id of [r.source, r.target])
        if (!ids.has(id) && available.has(id)) {
          const i = ids.size,
            n = uid();
          ids.set(id, n);
          v.nodes.push({
            id: n,
            kind: "element",
            elementId: id,
            x: (i % 5) * 250,
            y: Math.floor(i / 5) * 145,
            width: 188,
            height: 85,
            style: {},
          });
        }
      const source = ids.get(r.source),
        target = ids.get(r.target);
      if (source && target)
        v.connections.push({
          id: uid(),
          relationshipId: r.id,
          source,
          target,
          style: {},
          bendpoints: [],
        });
    }
    commands.push({ type: "putView", view: v });
  }
  return commands;
}
export function duplicates(m: Model) {
  const seen = new Set<string>(),
    repeated = new Set<string>();
  for (const e of m.elements) {
    const k = e.type + " · " + label(e).trim().toLowerCase();
    if (seen.has(k)) repeated.add(k);
    seen.add(k);
  }
  return [...repeated];
}
