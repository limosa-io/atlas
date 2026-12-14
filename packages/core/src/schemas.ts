import { catalogSchema } from "./catalog.js";
import { z } from "zod";
export const LANGUAGE_VERSION = "3.2";
export const EXCHANGE_NAMESPACE = "http://www.opengroup.org/xsd/archimate/3.0/";
export const layers = {
  Strategy: ["Resource", "Capability", "ValueStream", "CourseOfAction"],
  Business: [
    "BusinessActor",
    "BusinessRole",
    "BusinessCollaboration",
    "BusinessInterface",
    "BusinessProcess",
    "BusinessFunction",
    "BusinessInteraction",
    "BusinessEvent",
    "BusinessService",
    "BusinessObject",
    "Contract",
    "Representation",
    "Product",
  ],
  Application: [
    "ApplicationComponent",
    "ApplicationCollaboration",
    "ApplicationInterface",
    "ApplicationFunction",
    "ApplicationInteraction",
    "ApplicationProcess",
    "ApplicationEvent",
    "ApplicationService",
    "DataObject",
  ],
  Technology: [
    "Node",
    "Device",
    "SystemSoftware",
    "TechnologyCollaboration",
    "TechnologyInterface",
    "Path",
    "CommunicationNetwork",
    "TechnologyFunction",
    "TechnologyProcess",
    "TechnologyInteraction",
    "TechnologyEvent",
    "TechnologyService",
    "Artifact",
    "Equipment",
    "Facility",
    "DistributionNetwork",
    "Material",
  ],
  Motivation: [
    "Stakeholder",
    "Driver",
    "Assessment",
    "Goal",
    "Outcome",
    "Principle",
    "Requirement",
    "Constraint",
    "Meaning",
    "Value",
  ],
  Implementation: [
    "WorkPackage",
    "Deliverable",
    "ImplementationEvent",
    "Plateau",
    "Gap",
  ],
  Other: ["Grouping", "Location", "AndJunction", "OrJunction"],
} as const;
export const relationshipTypes = [
  "Composition",
  "Aggregation",
  "Assignment",
  "Realization",
  "Serving",
  "Access",
  "Influence",
  "Triggering",
  "Flow",
  "Specialization",
  "Association",
] as const;
export const layerColors: Record<string, string> = {
  Strategy: "#f3d9b1",
  Business: "#fff2b3",
  Application: "#bfe9f3",
  Technology: "#c9e6c6",
  Motivation: "#e2d3f0",
  Implementation: "#f5cad1",
  Other: "#e4e9ed",
};
export const layerOf = (type: string) =>
  Object.entries(layers).find(([, types]) =>
    (types as readonly string[]).includes(type),
  )?.[0] ?? "Other";
export const humanize = (s: string) => s.replace(/([a-z])([A-Z])/g, "$1 $2");
const id = z.string().min(1).max(200);
const text = z.record(z.string(), z.string().max(100000));
const props = z.record(z.string(), z.string().max(100000));
export const elementSchema = z
  .object({
    id,
    type: z.string().min(1),
    labels: text,
    documentation: text.default({}),
    detailViewId: id.optional(),
    properties: props.default({}),
  })
  .passthrough();
export const relationshipSchema = elementSchema.extend({
  source: id,
  target: id,
  accessType: z.string().optional(),
  isDirected: z.boolean().optional(),
  influenceStrength: z.string().max(100).optional(),
});
export const pointSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});
export const sideSchema = z.enum(["left", "right", "top", "bottom"]);
export const portSchema = z.object({
  id,
  name: z.string().max(100).default(""),
  side: sideSchema,
  offset: z.number().min(0).max(1),
});
export const attachmentSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("auto") }),
  z.object({ mode: z.literal("side"), side: sideSchema }),
  z.object({ mode: z.literal("port"), portId: id }),
]);
export const routingSchema = z.object({
  mode: z.enum(["automatic", "guided", "manual"]),
  style: z.enum(["orthogonal", "polyline"]).default("orthogonal"),
  containerPolicy: z.enum(["permeable", "avoid"]).optional(),
  source: attachmentSchema.optional(),
  target: attachmentSchema.optional(),
  points: z
    .array(pointSchema.extend({ id, frameId: id.optional() }))
    .max(500)
    .default([]),
  resolved: z.array(pointSchema).max(10000).optional(),
  signature: z.string().optional(),
  status: z.enum(["ok", "conflict"]).optional(),
  message: z.string().optional(),
  label: z
    .object({
      t: z.number().min(0).max(1),
      dx: z.number().finite(),
      dy: z.number().finite(),
    })
    .optional(),
});
export type Point = z.infer<typeof pointSchema>;
export type Port = z.infer<typeof portSchema>;
export type Attachment = z.infer<typeof attachmentSchema>;
export type Routing = z.infer<typeof routingSchema>;
export const shapes = [
  "rectangle",
  "ellipse",
  "rounded",
  "arrow",
  "chevron",
  "triangle",
  "diamond",
  "flag",
  "callout",
  "quarter circle",
  "person",
  "building",
  "laptop",
  "phone",
  "mail",
  "heart",
  "factory",
  "truck",
  "euro",
  "minus",
] as const;
export const occurrenceSchema = z
  .object({
    id,
    elementId: id.optional(),
    kind: z
      .enum([
        "element",
        "note",
        "group",
        "text",
        "shape",
        "image",
        "viewReference",
      ])
      .default("element"),
    label: z.string().optional(),
    parentId: id.optional(),
    nestingRelationshipId: id.optional(),
    locked: z.boolean().optional(),
    collapsed: z.boolean().optional(),
    viewRef: id.optional(),
    shape: z.enum(shapes).optional(),
    imageData: z
      .string()
      .max(14000000)
      .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/)
      .optional(),
    ports: z.array(portSchema).max(100).optional(),
    x: z.number().finite(),
    y: z.number().finite(),
    width: z.number().positive().max(100000),
    height: z.number().positive().max(100000),
    style: z.record(z.string(), z.unknown()).default({}),
  })
  .passthrough();
export const connectionSchema = z
  .object({
    id,
    relationshipId: id.optional(),
    kind: z.enum(["relationship", "annotation"]).optional(),
    label: z.string().max(10000).optional(),
    sourceKind: z.enum(["node", "connection"]).optional(),
    targetKind: z.enum(["node", "connection"]).optional(),
    routing: routingSchema.optional(),
    source: id,
    target: id,
    bendpoints: z
      .array(z.object({ x: z.number().finite(), y: z.number().finite() }))
      .default([]),
    style: z.record(z.string(), z.unknown()).default({}),
  })
  .passthrough();
export const viewSchema = z
  .object({
    id,
    labels: text,
    documentation: text.default({}),
    viewpoint: z.string().default(""),
    gridSize: z.number().int().min(1).max(100).optional(),
    ghostOutsideViewpoint: z.boolean().optional(),
    filterPalette: z.boolean().optional(),
    diagramTheme: z.enum(["standard", "presentation"]).optional(),
    presentation: z
      .object({
        enabled: z.boolean(),
        property: z.string(),
        labelProperty: z.string().optional(),
        mutedValues: z.array(z.string()).optional(),
      })
      .optional(),
    nodes: z.array(occurrenceSchema),
    connections: z.array(connectionSchema),
  })
  .passthrough();
export const referenceSchema = z.object({
  id,
  name: z.string().min(1).max(1000),
  format: z.enum(["svg", "png", "bpmn"]),
  // Keep the imported document intact when bpmn-js serializes a revision.
  data: z.string().min(1).max(28000000),
  bpmnRoutes: z.record(z.string(), routingSchema).optional(),
  bpmnEdit: z.string().min(1).max(28000000).optional(),
  elementIds: z.array(id),
  viewIds: z.array(id),
});
export type ReferenceDocument = z.infer<typeof referenceSchema>;
/** The original stays in data for recovery and editor JSON backups. */
export function referenceData(reference: ReferenceDocument) {
  return reference.format === "bpmn"
    ? (reference.bpmnEdit ?? reference.data)
    : reference.data;
}
export const modelSchema = z
  .object({
    id,
    name: z.string().max(1000),
    languageVersion: z.literal("3.2"),
    elements: z.array(elementSchema).max(100000),
    relationships: z.array(relationshipSchema).max(200000),
    views: z.array(viewSchema).min(1).max(10000),
    properties: props.default({}),
    catalog: catalogSchema.optional(),
    folders: z.array(z.unknown()).default([]),
    references: z
      .array(referenceSchema)
      .max(498)
      .refine(
        (items) =>
          new Set(items.map((item) => item.id)).size === items.length &&
          items.reduce((size, r) => size + referenceData(r).length, 0) <=
            28000000,
        "Duplicate reference IDs or too much reference data",
      )
      .optional(),
    migrationMetadata: z
      .record(z.string(), z.record(z.string(), z.string()))
      .optional(),
    source: z
      .object({
        format: z.enum([
          "exchange",
          "archi",
          "bizzdesign",
          "sparx",
          "leanix",
          "qea",
        ]),
        name: z.string().optional(),
        modelId: z.string().optional(),
        xml: z.string(),
        archive: z.string().optional(),
        baseline: z.string().optional(),
        assets: z.record(z.string(), z.string()).default({}),
        issues: z.array(z.string()).default([]),
      })
      .optional(),
  })
  .passthrough();
export type Model = z.infer<typeof modelSchema>;
export type Element = z.infer<typeof elementSchema>;
export type Relationship = z.infer<typeof relationshipSchema>;
export type DiagramConnection = z.infer<typeof connectionSchema>;
export type View = z.infer<typeof viewSchema>;
export type Occurrence = z.infer<typeof occurrenceSchema>;
export const uid = () => `id-${globalThis.crypto.randomUUID()}`;
export const label = (o: { labels: Record<string, string> }) =>
  o.labels.en ?? Object.values(o.labels)[0] ?? "";
export const emptyModel = (name = "Untitled model"): Model => ({
  id: uid(),
  name,
  languageVersion: "3.2",
  elements: [],
  relationships: [],
  views: [
    {
      id: uid(),
      labels: { en: "Overview" },
      documentation: {},
      viewpoint: "",
      nodes: [],
      connections: [],
    },
  ],
  properties: {},
  folders: [],
});
