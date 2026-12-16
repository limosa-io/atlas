import { languageOf } from "./languages.js";
import {
  defaultConnectionType,
  defaultRelationship,
} from "./connection-defaults.js";
import {
  allowedRelationshipTypes,
  isJunction,
  permittedRelationships,
} from "./relationships.js";
import {
  humanize,
  layerOf,
  layers,
  uid,
  type Model,
  type Element as ModelElement,
} from "./model.js";

// Editorial ordering only. The relationship matrix and createConnected remain
// authoritative for what may actually be created.
const common: Record<string, string[]> = {
  BusinessActor: ["BusinessRole", "BusinessProcess", "BusinessActor"],
  BusinessRole: ["BusinessProcess", "BusinessFunction", "BusinessRole"],
  BusinessProcess: ["BusinessProcess", "BusinessService", "BusinessObject"],
  BusinessService: ["BusinessProcess", "BusinessRole", "BusinessActor"],
  ApplicationComponent: [
    "ApplicationService",
    "ApplicationFunction",
    "ApplicationComponent",
  ],
  ApplicationService: [
    "BusinessProcess",
    "ApplicationComponent",
    "ApplicationProcess",
  ],
  ApplicationFunction: [
    "ApplicationService",
    "DataObject",
    "ApplicationFunction",
  ],
  DataObject: ["BusinessObject", "DataObject", "ApplicationComponent"],
  Node: ["TechnologyService", "TechnologyFunction", "SystemSoftware"],
  Artifact: ["DataObject", "ApplicationComponent", "Artifact"],
  Business: ["BusinessProcess", "BusinessService", "BusinessObject"],
  Application: ["ApplicationComponent", "ApplicationService", "DataObject"],
  Technology: ["Node", "TechnologyService", "Artifact"],
  Strategy: ["Capability", "Resource", "ValueStream"],
  Motivation: ["Goal", "Requirement", "Outcome"],
  Implementation: ["WorkPackage", "Deliverable", "Plateau"],
  Other: ["BusinessProcess", "ApplicationComponent", "Node"],
};
export function quickAddChoices(
  model: Model,
  source: ModelElement,
  family?: string,
) {
  const type = source.type;
  const language = languageOf(type);
  const candidates = new Set(
    language.id !== "archimate"
      ? [type, ...language.palette(family)]
      : [
          ...(common[type] ?? [defaultConnectionType(type)]),
          ...common[layerOf(type)],
          ...Object.values(layers).flat(),
        ],
  );
  const choices = [];
  for (const id of candidates) {
    if (isJunction(id)) continue;
    // Only junctions need model-wide checks for the relationship shared by a chain.
    const candidateId = isJunction(type) ? uid() : "";
    const permitted = isJunction(type)
      ? permittedRelationships(
          {
            ...model,
            elements: [
              ...model.elements,
              {
                id: candidateId,
                type: id,
                labels: {},
                documentation: {},
                properties: {},
              },
            ],
          },
          source.id,
          candidateId,
        )
      : allowedRelationshipTypes(type, id);
    const preferred =
      id === type && /Process|Function|Event/.test(type)
        ? "Triggering"
        : /Object$/.test(id)
          ? "Access"
          : "";
    const relationship = permitted.includes(preferred)
      ? preferred
      : defaultRelationship(type, id, permitted);
    if (relationship)
      choices.push({ id, name: humanize(id.split(".").pop()!), relationship });
    if (choices.length === 3) break;
  }
  return choices;
}
