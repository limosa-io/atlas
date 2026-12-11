import { layers, type View, type Model, uid } from "./schemas.js";
import { applyCommands, type Command } from "./commands.js";
export interface ViewpointProfile {
  name: string;
  layers: string[];
  types: string[];
  audience: string;
  purpose: string;
  relationships: string[];
  pattern: { types: string[]; relationships: string[] };
}
const profile = (
  name: string,
  selectedLayers: (keyof typeof layers)[],
  audience: string,
  purpose: string,
  types: string[],
  relationships: string[],
  patternTypes: string[],
  patternRelationships: string[],
): ViewpointProfile => ({
  name,
  layers: selectedLayers,
  audience,
  purpose,
  types,
  relationships,
  pattern: { types: patternTypes, relationships: patternRelationships },
});
/** Practical editor profiles, not exhaustive or normatively verified viewpoint definitions. */
export const viewpoints: ViewpointProfile[] = [
  profile(
    "Layered",
    Object.keys(layers) as (keyof typeof layers)[],
    "Enterprise and solution architects",
    "Connect business needs to application and technology services.",
    Object.values(layers).flat(),
    ["Serving", "Realization", "Assignment"],
    ["ApplicationComponent", "ApplicationFunction", "ApplicationService"],
    ["Assignment", "Realization"],
  ),
  profile(
    "Application Cooperation",
    ["Application", "Other"],
    "Application and integration architects",
    "Describe how applications collaborate and exchange information.",
    [...layers.Application],
    ["Flow", "Serving", "Access", "Composition"],
    ["ApplicationComponent", "ApplicationComponent"],
    ["Flow"],
  ),
  profile(
    "Application Usage",
    ["Business", "Application", "Other"],
    "Business and solution architects",
    "Explain which application services support business behavior.",
    [
      "BusinessActor",
      "BusinessRole",
      "BusinessProcess",
      "BusinessFunction",
      "BusinessService",
      "ApplicationComponent",
      "ApplicationFunction",
      "ApplicationService",
      "ApplicationInterface",
      "DataObject",
    ],
    ["Serving", "Assignment", "Realization", "Access"],
    ["ApplicationFunction", "ApplicationService", "BusinessProcess"],
    ["Realization", "Serving"],
  ),
  profile(
    "Technology",
    ["Technology", "Other"],
    "Infrastructure architects",
    "Describe infrastructure and the technology services it provides.",
    [...layers.Technology],
    ["Assignment", "Realization", "Serving", "Composition"],
    ["Node", "TechnologyFunction", "TechnologyService"],
    ["Assignment", "Realization"],
  ),
  profile(
    "Implementation and Migration",
    ["Implementation", "Other"],
    "Transformation and delivery teams",
    "Describe work packages and the deliverables that enable change.",
    [...layers.Implementation],
    ["Realization", "Triggering", "Association"],
    ["WorkPackage", "Deliverable"],
    ["Realization"],
  ),
  profile(
    "Motivation",
    ["Motivation", "Other"],
    "Stakeholders and enterprise architects",
    "Connect requirements to the goals they help achieve.",
    [...layers.Motivation],
    ["Realization", "Influence", "Association"],
    ["Requirement", "Goal"],
    ["Realization"],
  ),
  profile(
    "Strategy",
    ["Strategy", "Motivation", "Other"],
    "Strategy and capability owners",
    "Explain the capabilities and courses of action supporting strategic outcomes.",
    [...layers.Strategy, ...layers.Motivation],
    ["Realization", "Serving", "Influence"],
    ["Capability", "Resource"],
    ["Association"],
  ),
  profile(
    "Organization",
    ["Business", "Other"],
    "Business architects and organization owners",
    "Describe actors, their roles and organizational structure.",
    [
      "BusinessActor",
      "BusinessRole",
      "BusinessCollaboration",
      "BusinessInterface",
      "Location",
    ],
    ["Assignment", "Composition", "Aggregation"],
    ["BusinessActor", "BusinessRole"],
    ["Assignment"],
  ),
  profile(
    "Business Process Cooperation",
    ["Business", "Other"],
    "Process owners and business architects",
    "Explain process sequencing and the services processes realize.",
    [
      "BusinessActor",
      "BusinessRole",
      "BusinessProcess",
      "BusinessFunction",
      "BusinessInteraction",
      "BusinessEvent",
      "BusinessService",
      "BusinessObject",
    ],
    ["Triggering", "Flow", "Realization", "Access"],
    ["BusinessProcess", "BusinessProcess", "BusinessService"],
    ["Triggering", "Realization"],
  ),
  profile(
    "Information Structure",
    ["Business", "Application", "Technology", "Other"],
    "Data and information architects",
    "Connect business information to its application and implementation representations.",
    [
      "BusinessObject",
      "Representation",
      "Contract",
      "DataObject",
      "Artifact",
      "Meaning",
    ],
    ["Realization", "Composition", "Aggregation", "Association"],
    ["Artifact", "DataObject", "BusinessObject"],
    ["Realization", "Realization"],
  ),
  profile(
    "Service Realization",
    ["Business", "Application", "Technology", "Other"],
    "Service owners and solution architects",
    "Explain the behavior and active structure behind a service.",
    [
      "BusinessActor",
      "BusinessRole",
      "BusinessProcess",
      "BusinessFunction",
      "BusinessService",
      "ApplicationComponent",
      "ApplicationFunction",
      "ApplicationService",
      "Node",
      "TechnologyFunction",
      "TechnologyService",
    ],
    ["Assignment", "Realization", "Serving"],
    ["ApplicationComponent", "ApplicationFunction", "ApplicationService"],
    ["Assignment", "Realization"],
  ),
];
export function inViewpoint(view: View, type: string) {
  const p = viewpoints.find((p) => p.name === view.viewpoint);
  return (
    !p ||
    p.types.includes(type) ||
    (layers.Other as readonly string[]).includes(type)
  );
}
export function starterPattern(
  model: Model,
  view: View,
  profileName: string,
): Command[] {
  const p = viewpoints.find((p) => p.name === profileName);
  if (!p) throw Error("Choose a guidance profile with a starting pattern.");
  const baseY =
    Math.max(
      0,
      ...view.nodes.filter((n) => !n.parentId).map((n) => n.y + n.height),
    ) + 100;
  const elements = p.pattern.types.map((type, i) => ({
    id: uid(),
    type,
    labels: { en: `${type.replace(/([a-z])([A-Z])/g, "$1 $2")} ${i + 1}` },
    documentation: {},
    properties: {},
  }));
  const nodes = elements.map((e, i) => ({
    id: uid(),
    elementId: e.id,
    kind: "element" as const,
    x: 60 + i * 280,
    y: baseY,
    width: 200,
    height: 84,
    style: {},
  }));
  const commands: Command[] = [
    { type: "putView", view: { ...view, viewpoint: p.name } },
  ];
  elements.forEach((element, i) =>
    commands.push(
      { type: "putElement", element },
      { type: "putOccurrence", viewId: view.id, node: nodes[i] },
    ),
  );
  p.pattern.relationships.forEach((type, i) => {
    const relationship = {
      id: uid(),
      type,
      source: elements[i].id,
      target: elements[i + 1].id,
      labels: {},
      documentation: {},
      properties: {},
    };
    commands.push(
      { type: "putRelationship", relationship },
      {
        type: "putConnection",
        viewId: view.id,
        connection: {
          id: uid(),
          relationshipId: relationship.id,
          source: nodes[i].id,
          target: nodes[i + 1].id,
          bendpoints: [],
          style: {},
        },
      },
    );
  });
  applyCommands(model, commands);
  return commands;
}
