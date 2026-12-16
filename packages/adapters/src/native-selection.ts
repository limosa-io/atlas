import type { Model } from "../../core/src/model.js";
import type { LanguageId } from "../../core/src/languages.js";
import type { RecordEntry, inspectNative } from "./bizzdesign.js";
export function nativeLanguage(m: RecordEntry): LanguageId {
  if (m.archimate) return "archimate";
  if (m.notation === "UML") return "uml";
  if (m.notation === "BPMN") return "bpmn";
  if (m.notation === "DMN") return "dmn";
  return "generic";
}
export function selectableModels(inventory: ReturnType<typeof inspectNative>) {
  const diagrams = new Set(inventory.diagrams.map((d) => d.modelId));
  return inventory.models.filter(
    (m) => nativeLanguage(m) !== "generic" || diagrams.has(m.id),
  );
}

// View references point to semantic records, while Atlas navigation uses
// diagram IDs. Resolve across selected models only, before filtering views.
export function resolveDiagramSelection(
  inventory: ReturnType<typeof inspectNative>,
  models: Model[],
  requested: string[] | undefined,
  issues: string[],
) {
  const links = new Map(
    inventory.references.map((r) => [r.id, r.attributes.to]),
  );
  const targets = new Map<string, string>();
  const nodes = new Map<string, string>();
  for (const o of inventory.occurrences) {
    const key = o.attributes.mm_semanticObject;
    if (!key || !o.diagramId) continue;
    const target = links.get(key) ?? key;
    if (o.attributes.mm_concept === "Canvas")
      targets.set(target, "biz-" + o.diagramId);
    else nodes.set("biz-" + o.id, target);
  }
  const views = new Map(
    models.flatMap((m) => m.views.map((v) => [v.id, v] as const)),
  );
  const selected = new Set(
    requested?.length ? requested.map((id) => "biz-" + id) : views.keys(),
  );
  const initial = selected.size;
  const external = new Set<string>();
  // Set iteration also visits newly discovered targets, including cycles once.
  for (const id of selected) {
    const v = views.get(id);
    if (!v) throw Error("Select diagrams from the included models.");
    for (const n of v.nodes) {
      if (n.elementId) continue;
      const ref = targets.get(nodes.get(n.id) ?? "");
      if (!ref) continue;
      if (!views.has(ref)) {
        external.add(ref);
        continue;
      }
      n.viewRef = ref;
      n.kind = "viewReference";
      selected.add(ref);
    }
  }
  if (external.size)
    issues.push(
      external.size +
        " linked diagrams are outside the chosen models. Include those models to enable navigation.",
    );
  if (!requested?.length) return;
  if (selected.size > initial)
    issues.push(
      "Included " +
        (selected.size - initial) +
        " additional linked diagrams to preserve navigation.",
    );
  for (const model of models) {
    model.views = model.views.filter((v) => selected.has(v.id));
    if (model.catalog)
      for (const f of model.catalog.folders)
        f.items = f.items.filter((id) => !views.has(id) || selected.has(id));
  }
  issues.push(
    "The full semantic inventory is included so selected diagrams retain dependencies.",
  );
  return [...selected].map((id) => id.slice(4));
}
