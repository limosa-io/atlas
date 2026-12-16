import { layers, type View } from "./schemas.js";

export const umlFamilies = {
  Class: ["Class", "Interface", "Enumeration", "DataType", "Package"],
  Object: ["InstanceSpecification", "Class"],
  Component: [
    "Component",
    "Port",
    "Interface",
    "ProvidedInterface",
    "RequiredInterface",
    "Artifact",
  ],
  Deployment: [
    "Node",
    "ExecutionEnvironment",
    "Artifact",
    "Component",
    "Device",
  ],
  Package: ["Package", "Model", "Class", "Interface", "Component"],
  "Composite structure": [
    "StructuredClassifier",
    "Part",
    "Port",
    "Collaboration",
    "Interface",
  ],
  Profile: ["Profile", "Stereotype", "Metaclass", "ExtensionPoint"],
  "Use case": ["Actor", "UseCase", "SystemBoundary"],
  Sequence: [
    "Lifeline",
    "ExecutionSpecification",
    "CombinedFragment",
    "InteractionOperand",
    "Actor",
  ],
  Activity: [
    "Action",
    "InitialNode",
    "ActivityFinalNode",
    "DecisionNode",
    "MergeNode",
    "ActivityPartition",
    "ForkNode",
    "JoinNode",
    "ObjectNode",
  ],
  "State machine": [
    "State",
    "Pseudostate",
    "FinalState",
    "CompositeState",
    "Choice",
    "History",
  ],
};
export const genericFamilies = {
  C4: ["Person", "SoftwareSystem", "Container", "Component", "Boundary"],
  "Organization chart": ["Department", "Position", "Person"],
  "Customer journey": ["Stage", "Touchpoint", "Action", "Experience"],
  "Business model canvas": ["Block", "Note"],
  "Capability map": ["Capability", "Group"],
  Roadmap: ["Milestone", "Initiative", "Phase"],
  Timeline: ["Event", "Period", "Milestone"],
  Custom: ["Object", "Container", "Label"],
};
export type LanguageId = "archimate" | "uml" | "generic" | "bpmn" | "dmn";
export interface DiagramProvider {
  palette: (family?: string) => string[];
}
export interface PropertyProvider {
  fields: (type: string) => string[];
}
export interface ModelingRules {
  relationships: (from: string, to: string) => string[];
}
export interface LayoutProvider {
  dimensions: (type: string) => { width: number; height: number };
}
export interface ModelingLanguage
  extends DiagramProvider, PropertyProvider, LayoutProvider {
  id: LanguageId;
  families: string[];
  rules?: ModelingRules;
  editor: "flow" | "document";
}
const fields: Record<string, string[]> = {
  Class: ["Attributes", "Operations", "Stereotype"],
  Interface: ["Attributes", "Operations"],
  Enumeration: ["Literals"],
  InstanceSpecification: ["Classifier", "Slots"],
  Port: ["Type", "Provided", "Required"],
  Part: ["Type", "Multiplicity"],
  Stereotype: ["Tagged values"],
  UseCase: ["Extension points"],
  State: ["Entry", "Do", "Exit"],
  Pseudostate: ["Kind"],
  CombinedFragment: ["Operator", "Guard"],
  InteractionOperand: ["Guard"],
  Lifeline: ["Represents"],
  Transition: ["Event", "Guard", "Effect"],
  Association: ["Source multiplicity", "Target multiplicity"],
  Composition: ["Source multiplicity", "Target multiplicity"],
  Aggregation: ["Source multiplicity", "Target multiplicity"],
  Message: ["Arguments"],
  ReturnMessage: ["Value"],
  ControlFlow: ["Guard"],
  ObjectFlow: ["Guard"],
};
const umlRules: ModelingRules = {
  relationships(from, to) {
    const both = (...types: string[]) =>
      types.includes(from) && types.includes(to);
    const options = ["Association", "Dependency"];
    if (
      both(
        "Class",
        "Interface",
        "Component",
        "Actor",
        "UseCase",
        "Stereotype",
        "Node",
      )
    )
      options.push("Generalization");
    if (both("Class", "Interface", "Component", "Part", "StructuredClassifier"))
      options.push("Composition", "Aggregation");
    if (to === "Interface") options.push("InterfaceRealization");
    if (from === "InstanceSpecification" && to === from) options.push("Link");
    if (
      both(
        "Port",
        "Part",
        "Component",
        "ProvidedInterface",
        "RequiredInterface",
        "Interface",
      )
    )
      options.push("Connector");
    if (both("Node", "Device", "ExecutionEnvironment"))
      options.push("CommunicationPath");
    if (from === "Artifact") options.push("Deployment");
    if (to === "Package") options.push("PackageImport");
    if (from === "Stereotype" && to === "Metaclass") options.push("Extension");
    if (both("UseCase")) options.push("Include", "Extend");
    if (both("Lifeline", "ExecutionSpecification", "Actor"))
      options.push("Message", "ReturnMessage");
    if (both(...umlFamilies.Activity))
      options.push("ControlFlow", "ObjectFlow");
    if (both(...umlFamilies["State machine"])) options.push("Transition");
    return options;
  },
};
const standard = {
  editor: "flow" as const,
  fields: () => [] as string[],
  dimensions: () => ({ width: 200, height: 84 }),
};
function palette(
  families: Record<string, string[]>,
  prefix: string,
  family?: string,
) {
  const types =
    family && Object.hasOwn(families, family)
      ? families[family]
      : Object.values(families).flat();
  return [...new Set(types)].map((t) => prefix + t);
}
export const languages: Record<LanguageId, ModelingLanguage> = {
  archimate: {
    ...standard,
    id: "archimate",
    dimensions: (type) =>
      /Junction$/.test(type)
        ? { width: 24, height: 24 }
        : type === "Grouping"
          ? { width: 500, height: 300 }
          : standard.dimensions(),
    families: [],
    palette: () => Object.values(layers).flat(),
  },
  uml: {
    ...standard,
    id: "uml",
    families: Object.keys(umlFamilies),
    palette: (f) => palette(umlFamilies, "UML.", f),
    rules: umlRules,
    fields: (t) => {
      const key = t.replace(/^UML\./, "");
      return Object.hasOwn(fields, key) ? fields[key] : [];
    },
    dimensions(t) {
      const type = t.slice(4);
      if (
        [
          "InitialNode",
          "ActivityFinalNode",
          "FinalState",
          "Pseudostate",
          "Choice",
          "DecisionNode",
          "MergeNode",
          "Port",
        ].includes(type)
      )
        return { width: 44, height: 44 };
      if (["ForkNode", "JoinNode"].includes(type))
        return { width: 180, height: 16 };
      if (type === "Lifeline") return { width: 155, height: 440 };
      if (type === "ExecutionSpecification") return { width: 24, height: 100 };
      if (
        [
          "Package",
          "CompositeState",
          "SystemBoundary",
          "CombinedFragment",
          "ActivityPartition",
          "StructuredClassifier",
        ].includes(type)
      )
        return { width: 480, height: 310 };
      return { width: 200, height: 130 };
    },
  },
  generic: {
    ...standard,
    id: "generic",
    families: Object.keys(genericFamilies),
    palette: (f) => palette(genericFamilies, "Generic.", f),
    rules: {
      relationships: () => ["Association", "Dependency", "Flow", "Composition"],
    },
    fields: () => ["Type", "Description"],
  },
  bpmn: {
    ...standard,
    id: "bpmn",
    families: [],
    editor: "document",
    palette: () =>
      [
        "Task",
        "ExclusiveGateway",
        "ParallelGateway",
        "InclusiveGateway",
        "EndEvent",
        "StartEvent",
        "IntermediateThrowEvent",
        "UserTask",
        "ServiceTask",
        "ManualTask",
        "ReceiveTask",
        "SendTask",
        "BusinessRuleTask",
        "ScriptTask",
      ].map((t) => "bpmn:" + t),
    dimensions: (type) =>
      type.endsWith("Event")
        ? { width: 36, height: 36 }
        : type.endsWith("Gateway")
          ? { width: 50, height: 50 }
          : { width: 100, height: 80 },
    rules: {
      relationships: (a, b) =>
        a.endsWith("EndEvent") || b.endsWith("StartEvent")
          ? []
          : ["Sequence Flow"],
    },
    fields: () => ["Name", "Documentation"],
  },
  dmn: {
    ...standard,
    id: "dmn",
    families: [],
    editor: "document",
    palette: () => [
      "Decision",
      "InputData",
      "BusinessKnowledgeModel",
      "KnowledgeSource",
    ],
    dimensions: () => ({ width: 160, height: 70 }),
    rules: {
      // DMN 1.3, table 2. A requirement belongs to its target.
      relationships(a, b) {
        const decision = a === "dmn:Decision" || a === "dmn:InputData";
        const knowledge =
          b === "dmn:Decision" || b === "dmn:BusinessKnowledgeModel";
        if (decision && b === "dmn:Decision")
          return ["Information requirement"];
        if (knowledge && a === "dmn:BusinessKnowledgeModel")
          return ["Knowledge requirement"];
        if (
          (a === "dmn:KnowledgeSource" && knowledge) ||
          (b === "dmn:KnowledgeSource" &&
            (decision || a === "dmn:KnowledgeSource"))
        )
          return ["Authority requirement"];
        return [];
      },
    },
  },
};
export function languageOf(type: string) {
  return type.startsWith("UML.")
    ? languages.uml
    : type.startsWith("Generic.")
      ? languages.generic
      : languages.archimate;
}
export function languageForView(view: View) {
  return languages[view.notation ?? "archimate"];
}
export const extraTypes = new Set([
  ...languages.uml.palette(),
  ...languages.generic.palette(),
]);
export function extraRelationships(a: string, b: string) {
  const lang = languageOf(a);
  if (lang !== languageOf(b)) return [];
  return lang.rules?.relationships(a.split(".")[1], b.split(".")[1]);
}
