import { emptyModel, type Model } from "../../core/src/model.js";
import { scenarios } from "./catalog.js";
export interface Example {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly sourceBasis: string;
  readonly difficulty: string;
  readonly topics: readonly string[];
  readonly tasks: readonly string[];
  readonly sources: readonly string[];
  readonly openingView: string;
}
export const examples: readonly Example[] = Object.freeze(
  scenarios.map((s, i) =>
    Object.freeze({
      id: s.title.toLowerCase().replaceAll(" ", "-"),
      title: s.title,
      description: s.description,
      sourceBasis: s.basis,
      difficulty: i < 6 ? "Introductory" : "Intermediate",
      topics: Object.freeze([s.topic]),
      tasks: Object.freeze([
        s.task,
        `Open “${s.views[1].title}” and follow the shared elements between views.`,
      ]),
      sources: Object.freeze([s.source]),
      openingView: "overview",
    }),
  ),
);

export function instantiateExample(id: string): Model {
  const index = examples.findIndex((e) => e.id === id);
  if (index < 0) throw new Error("Unknown example");
  const entry = examples[index],
    scenario = scenarios[index];
  const model = emptyModel(entry.title);
  model.properties = {
    scenario: entry.description,
    provenance: "Original fictional teaching model",
    source: scenario.source,
    sourceBasis: scenario.basis,
    example: id,
  };
  model.elements = scenario.elements.map((spec) => {
    const [key, type, name] = spec.split("|");
    return {
      id: key,
      type,
      labels: { en: name },
      documentation: { en: `${name}. ${scenario.description}` },
      properties: {},
    };
  });
  model.relationships = scenario.relationships.map((spec, i) => {
    const [source, type, target, label = ""] = spec.split("|");
    return {
      id: `relationship-${i}`,
      source,
      type,
      target,
      labels: { en: label },
      documentation: {},
      properties: {},
    };
  });
  model.views = scenario.views.map((view, i) => {
    const viewId = i === 0 ? entry.openingView : `view-${i}`;
    const nodes = view.rows.flatMap((row, y) =>
      row.split(" ").flatMap((key, x) =>
        key === "-"
          ? []
          : [
              {
                id: `${viewId}-${key}`,
                kind: "element" as const,
                elementId: key,
                x: 40 + x * 280,
                y: 40 + y * 170,
                width: 200,
                height: 86,
                style: {},
              },
            ],
      ),
    );
    const keys = new Set(nodes.map((n) => n.elementId));
    return {
      id: viewId,
      labels: { en: view.title },
      documentation: { en: view.purpose },
      viewpoint: "",
      nodes,
      connections: model.relationships
        .filter((r) => keys.has(r.source) && keys.has(r.target))
        .map((r) => ({
          id: `${viewId}-${r.id}`,
          relationshipId: r.id,
          source: `${viewId}-${r.source}`,
          target: `${viewId}-${r.target}`,
          bendpoints: [],
          style: {},
        })),
    };
  });
  return model;
}
