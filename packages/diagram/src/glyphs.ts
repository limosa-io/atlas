// ArchiMate 3.2 reference cards N221, pp. 2–13. Coordinates include room
// for a 1.5-unit rounded stroke inside the 28 × 24 viewBox.
import { layers } from "../../core/src/model.js";

type Concept = (typeof layers)[keyof typeof layers][number];
type Glyph = { body: string; lines?: string; solid?: string; dashed?: boolean };

function circle(x: number, y: number, r: number) {
  return `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
}
function gear(x: number, y: number, r: number) {
  return (
    Array.from({ length: 32 }, (_, i) => {
      const angle = ((i - 0.5) * Math.PI) / 16,
        radius = i % 4 < 2 ? r : r * 0.75;
      return (
        (i ? "L" : "M") +
        (x + radius * Math.cos(angle)).toFixed(2) +
        " " +
        (y + radius * Math.sin(angle)).toFixed(2)
      );
    }).join("") +
    "Z" +
    circle(x, y, r * 0.33)
  );
}
const box = "M3 3H25V21H3Z";
const role = {
  body: "M7 3H21A4 9 0 0 1 21 21H7A4 9 0 0 1 7 3Z",
  lines: "M21 3A4 9 0 0 0 21 21",
};
const process = { body: "M3 8H17V3L26 12L17 21V16H3Z" };
const fn = { body: "M3 9L14 3L25 9V21L14 15L3 21Z" };
const service = { body: "M8 5H20A7 7 0 0 1 20 19H8A7 7 0 0 1 8 5Z" };
const event = { body: "M2 4H18A8 8 0 0 1 18 20H2L7 12Z" };
const interaction = { body: "M12 3A9 9 0 0 0 12 21ZM16 3A9 9 0 0 1 16 21Z" };
const collaboration = { body: circle(11, 12, 9) + circle(17, 12, 9) };
const iface = { body: circle(17, 12, 9), lines: "M2 12H8" };
const object = { body: box, lines: "M3 8H25" };
const documentShape = "M3 3H25V17C14 6 14 28 3 17Z";
const requirement = "M2 19L7 5H26L21 19Z";
const junction = circle(14, 12, 9);

export const conceptIcons: Record<Concept, Glyph> = {
  Resource: {
    body: "M4 5H21Q23 5 23 7V17Q23 19 21 19H4Q2 19 2 17V7Q2 5 4 5ZM23 10H26V14H23Z",
    lines: "M6 8V16M10 8V16M14 8V16",
  },
  Capability: {
    body: "M5 21V15H11V9H17V3H23V21Z",
    lines: "M11 15V21M17 9V21M11 15H23M17 9H23",
  },
  ValueStream: { body: "M2 4H16L26 12L16 20H2L11 12Z" },
  CourseOfAction: {
    body: circle(20, 8, 6),
    lines: circle(20, 8, 3),
    solid:
      circle(20, 8, 1.3) +
      "M2 21Q5 14 10 11L7 10L8 8L15 10L12 17L10 16L11 14Q8 16 5 22Z",
  },
  BusinessActor: {
    body: circle(14, 5, 3),
    lines: "M14 8V15M6 11H22M7 22L14 15L21 22",
  },
  BusinessRole: role,
  BusinessCollaboration: collaboration,
  BusinessInterface: iface,
  BusinessProcess: process,
  BusinessFunction: fn,
  BusinessInteraction: interaction,
  BusinessEvent: event,
  BusinessService: service,
  BusinessObject: object,
  Contract: { body: box, lines: "M3 8H25M3 16H25" },
  Product: { body: box, lines: "M3 8H14V3" },
  Representation: { body: documentShape, lines: "M3 8H25" },
  ApplicationComponent: {
    body: "M8 3H25V21H8V17H3V13H8V11H3V7H8Z",
    lines: "M8 7H13V11H8M8 13H13V17H8",
  },
  ApplicationCollaboration: collaboration,
  ApplicationInterface: iface,
  ApplicationFunction: fn,
  ApplicationProcess: process,
  ApplicationInteraction: interaction,
  ApplicationEvent: event,
  ApplicationService: service,
  DataObject: object,
  Node: { body: "M3 8L9 3H25V17L19 22H3Z", lines: "M3 8H19V22M19 8L25 3" },
  Device: {
    body: "M4 4H24Q26 4 26 6V15Q26 17 24 17H22L26 21H2L6 17H4Q2 17 2 15V6Q2 4 4 4Z",
    lines: "M6 17H22",
  },
  SystemSoftware: {
    body: "M6 7A10 9 0 1 1 22 17A10 9 0 1 1 6 7Z",
    lines: "M6 7A10 9 0 0 1 22 17",
  },
  TechnologyCollaboration: collaboration,
  TechnologyInterface: iface,
  TechnologyFunction: fn,
  TechnologyProcess: process,
  TechnologyInteraction: interaction,
  TechnologyEvent: event,
  TechnologyService: service,
  Path: { body: "", lines: "M9 6L2 12L9 18M19 6L26 12L19 18M8 12H12M16 12H20" },
  CommunicationNetwork: {
    body: "",
    lines: "M9 5H23L18 19H4Z",
    solid:
      circle(9, 5, 2.7) +
      circle(23, 5, 2.7) +
      circle(18, 19, 2.7) +
      circle(4, 19, 2.7),
  },
  Artifact: { body: "M5 2H18L24 8V22H5Z", lines: "M18 2V8H24" },
  Equipment: { body: gear(9, 15, 7) + gear(20, 7, 5.5) },
  Facility: { body: "M2 21V3H6V14L13 10V14L20 10V14L26 10V21Z" },
  DistributionNetwork: { body: "M2 12L8 6V9H20V6L26 12L20 18V15H8V18Z" },
  Material: {
    body: "M3 12L9 3H19L25 12L19 21H9Z",
    lines: "M7 12L11 6M17 6L21 12M11 18H17",
  },
  Stakeholder: role,
  Driver: {
    body: circle(14, 12, 8),
    lines: "M14 2V22M4 12H24M7 5L21 19M7 19L21 5",
    solid: circle(14, 12, 2.7),
  },
  Assessment: { body: circle(17, 9, 7), lines: "M12 14L4 22" },
  Goal: {
    body: circle(14, 12, 10),
    lines: circle(14, 12, 6.5),
    solid: circle(14, 12, 3.8),
  },
  Outcome: {
    body: circle(11, 14, 8),
    lines: circle(11, 14, 4.5) + "M12 13L23 2M19 6L20 2M19 6L25 5",
    solid: "M10 15L13 8L17 12Z",
  },
  Principle: {
    body: "M8 3Q14 2 20 3Q23 3 23 12Q23 21 20 21Q14 22 8 21Q5 21 5 12Q5 3 8 3Z",
    solid: "M12.5 6H15.5L15 14H13Z" + circle(14, 17, 1.5),
  },
  Requirement: { body: requirement },
  Constraint: { body: requirement, lines: "M5 19L10 5" },
  Meaning: {
    body:
      "M7 13Q3 10 7 7Q6 2 12 4Q15 1 19 4Q26 2 25 8Q28 12 24 14Q24 19 18 16Q11 19 10 16Q6 17 7 13Z" +
      circle(6, 18, 1.8) +
      circle(2.5, 21.5, 1),
  },
  Value: { body: "M3 12A11 8 0 1 0 25 12A11 8 0 1 0 3 12Z" },
  WorkPackage: {
    body: "",
    lines: "M19 15A8 8 0 1 0 12 19H21",
    solid: "M19 15L26 19L19 23Z",
  },
  Deliverable: { body: documentShape },
  ImplementationEvent: event,
  Plateau: { body: "", solid: "M9 4H26V7H9ZM6 11H23V14H6ZM2 18H19V21H2Z" },
  Gap: { body: circle(14, 12, 8), lines: "M2 9H26M2 15H26" },
  Grouping: { body: "M2 3H19V9H26V21H2Z", lines: "M2 9H19", dashed: true },
  Location: { body: "M14 22C13 17 6 13 6 9A8 7 0 0 1 22 9C22 13 15 17 14 22Z" },
  AndJunction: { body: "", solid: junction },
  OrJunction: { body: junction },
};

export const symbolConcepts = Object.keys(conceptIcons).filter(
  (type) => !type.endsWith("Junction"),
);

export function glyph(type: string): Glyph | undefined {
  return Object.hasOwn(conceptIcons, type)
    ? conceptIcons[type as Concept]
    : undefined;
}

// Only authored path constants enter the markup. The parent supplies fill,
// stroke and currentColor for the palette, diagram and standalone symbols.
export function glyphPaths(icon: Glyph) {
  const dash = icon.dashed ? ' stroke-dasharray="2 2"' : "";
  return (
    (icon.body ? `<path d="${icon.body}"${dash}/>` : "") +
    (icon.lines ? `<path d="${icon.lines}" fill="none"${dash}/>` : "") +
    (icon.solid
      ? `<path d="${icon.solid}" fill="currentColor" stroke="none"/>`
      : "")
  );
}
