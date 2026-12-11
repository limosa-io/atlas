import { applyCommands, type Command } from "./commands.js";
import type { Diagnostic } from "./diagnostics.js";
import {
  permittedRelationships,
  relationshipDescriptions,
} from "./relationships.js";
import type { Model } from "./model.js";
export const conceptHints: Record<string, string> = {
  ApplicationComponent:
    "An application or modular part of one, such as a customer portal. Use Application Function for what it does and Application Service for behavior it exposes.",
  ApplicationFunction:
    "Internal application behavior, such as calculating a premium. A component performs the function; a service exposes behavior to consumers.",
  ApplicationService:
    "Application behavior exposed to a consumer, such as customer lookup. Serving points from the provider to the consumer.",
  BusinessActor:
    "An organizational entity, such as a person, team or company. Use Business Role for the responsibility that entity takes on.",
  BusinessRole:
    "A responsibility, such as claims handler, that can be assigned to an actor. It is not necessarily a job title or a person.",
  BusinessProcess:
    "A sequence of business behavior producing a result, such as handling a claim. Use Business Function to group behavior by criteria such as skills or resources.",
  BusinessFunction:
    "Business behavior grouped by criteria such as skills or resources, such as financial management. Use a process when sequence and outcome are central.",
  BusinessService:
    "Business behavior exposed to a consumer, such as claims handling. Describe the implementation with processes or functions.",
  BusinessObject:
    "A business-domain concept, such as a customer record. A Data Object represents information structured for automated processing.",
  DataObject:
    "Information structured for automated processing, such as a customer data record. Use Artifact for an implementation item such as a deployed file.",
  Artifact:
    "An implementation item used or produced by software or deployment, such as a file or executable. It may realize a Data Object.",
  Node: "A computational or physical resource hosting or executing behavior. Use Device for a physical IT resource and System Software for its software environment.",
  Device:
    "A physical IT resource, such as a server. System Software describes its execution environment.",
  Requirement:
    "A statement of need for a system. Use Goal for an intended end state and Constraint for a restriction on the solution.",
  Goal: "An intended end state, such as reducing claim handling time. A Requirement expresses a need that helps realize a goal.",
  Grouping:
    "A semantic collection of concepts that belong together. Use a visual frame when you only want to organize the drawing.",
};
export function diagnosticLocations(model: Model, id: string) {
  return model.views.flatMap((v) => [
    ...(v.id === id
      ? [{ viewId: v.id, objectId: v.id, kind: "view" as const }]
      : []),
    ...v.nodes
      .filter((n) => n.id === id || n.elementId === id)
      .map((n) => ({ viewId: v.id, objectId: n.id, kind: "node" as const })),
    ...v.connections
      .filter((c) => c.id === id || c.relationshipId === id)
      .map((c) => ({
        viewId: v.id,
        objectId: c.id,
        kind: "connection" as const,
      })),
  ]);
}
export function diagnosticAdvice(d: Diagnostic) {
  const advice: Record<string, string> = {
    "relationship-not-allowed":
      "Check the source and target meaning. Choose a permitted relationship only if it expresses your intent; all occurrences will use the new type.",
    "viewpoint-guidance":
      "This is guidance, not a model validity error. Keep the concept if needed, or choose another guidance profile. No data needs to be deleted.",
    "missing-element":
      "Restore the referenced element from a backup or remove this occurrence from the view after review.",
    "missing-endpoint":
      "Restore the missing endpoint or reconnect this relationship to an existing concept. Do not guess its intended meaning.",
    "missing-view-reference":
      "Choose an existing destination view in the properties inspector.",
    "missing-port":
      "Use automatic attachment for the missing point, or restore the named point in the endpoint element.",
    "access-mode":
      "Choose whether the behavior reads, writes or both reads and writes the information.",
    "composition-owner":
      "Review the competing whole-part relationships. Do not automatically convert or delete them.",
  };
  return (
    advice[d.code] ??
    "Locate the affected object and review its properties and connections. Restore missing information from the source model where needed."
  );
}
export function diagnosticRepairs(
  model: Model,
  d: Diagnostic,
): { label: string; explanation: string; commands: Command[] }[] {
  const choices: { label: string; explanation: string; commands: Command[] }[] =
    [];
  const r = model.relationships.find((r) => r.id === d.objectId);
  if (r && d.code === "relationship-not-allowed") {
    for (const type of permittedRelationships(
      model,
      r.source,
      r.target,
      r.id,
    )) {
      const next = { ...r, type };
      if (type !== "Access") delete next.accessType;
      if (type !== "Influence") delete next.influenceStrength;
      if (type !== "Association") delete next.isDirected;
      choices.push({
        label: `Change to ${type}`,
        explanation: relationshipDescriptions[type],
        commands: [{ type: "putRelationship", relationship: next }],
      });
    }
  }
  if (r && d.code === "access-mode")
    for (const accessType of ["Read", "Write", "ReadWrite", "Access"])
      choices.push({
        label: `Set access to ${accessType}`,
        explanation: "Updates the model relationship in every view.",
        commands: [
          { type: "putRelationship", relationship: { ...r, accessType } },
        ],
      });
  if (d.code === "missing-port")
    for (const v of model.views) {
      const c = v.connections.find((c) => c.id === d.objectId);
      if (!c?.routing) continue;
      const routing = structuredClone(c.routing);
      for (const end of ["source", "target"] as const) {
        const a = routing[end];
        if (
          a?.mode === "port" &&
          !v.nodes
            .find((n) => n.id === c[end])
            ?.ports?.some((p) => p.id === a.portId)
        )
          routing[end] = { mode: "auto" };
      }
      choices.push({
        label: "Use automatic attachment",
        explanation:
          "Only missing endpoint attachments are reset. The model relationship is unchanged.",
        commands: [
          {
            type: "putConnection",
            viewId: v.id,
            connection: { ...c, routing },
          },
        ],
      });
    }
  return choices.filter((choice) => {
    try {
      applyCommands(model, choice.commands);
      return true;
    } catch {
      return false;
    }
  });
}
