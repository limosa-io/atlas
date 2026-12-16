import type { Manifest } from "../../format-sdk/src/index.js";
import { extensions } from "./extensions.js";

type Entry = Partial<Manifest> &
  Pick<Manifest, "id" | "name"> & {
    input?: string;
    output?: string;
    guide?: [string, string];
    mcp?: string[];
  };
const xml = "application/xml",
  zip = "application/zip";
const diagram = {
  scopes: ["view"],
  runtime: "browser",
} satisfies Partial<Manifest>;
const entries: Entry[] = [
  {
    id: "native",
    name: "BizzDesign Enterprise Studio (.xma / .xmam)",
    input: "xma xmam bk1 autosave",
    output: "xma",
    mime: xml,
    options: ["modelId", "diagramIds", "typeMappings", "mode", "embedded"],
    guide: [
      "Bizzdesign Enterprise Studio",
      "Choose models and diagrams, then attach companion files.",
    ],
    mcp: ["xma", "xmam"],
  },
  {
    id: "uml",
    name: "UML XMI (.xmi)",
    input: "xmi uml",
    output: "xmi",
    mime: xml,
    languages: ["uml"],
    guide: ["UML", "XMI model and recognized diagram geometry"],
    mcp: ["uml"],
  },
  {
    id: "dmn",
    name: "DMN 1.3 XML (.dmn)",
    input: "dmn xml",
    output: "dmn",
    mime: xml,
    languages: ["dmn"],
    scopes: ["document"],
    guide: ["DMN 1.3", "Decision diagrams, tables and expressions"],
    mcp: ["dmn"],
  },
  {
    id: "bpmn",
    name: "BPMN 2.0 XML (.bpmn)",
    input: "bpmn bpmn2 xml",
    output: "bpmn",
    mime: xml,
    languages: ["bpmn"],
    scopes: ["document"],
    guide: ["BPMN 2.0", "Editable process with diagram layout"],
    mcp: ["bpmn"],
  },
  {
    id: "html",
    name: "HTML model report",
    output: "html",
    mime: "text/html",
    runtime: "browser",
  },
  {
    id: "pdf",
    name: "PDF diagram",
    output: "pdf",
    mime: "application/pdf",
    ...diagram,
  },
  {
    id: "json",
    name: "Editor JSON · full fidelity",
    input: "json",
    output: "json",
    mime: "application/json",
    guide: ["Limosa Atlas", "Editor JSON export"],
  },
  {
    id: "migration",
    name: "Atlas migration ZIP",
    input: "zip",
    output: "zip",
    mime: zip,
    guide: ["Atlas migration ZIP", "Complete project and included resources"],
  },
  {
    id: "exchange",
    name: "ArchiMate Model Exchange XML",
    input: "xml",
    output: "xml",
    mime: xml,
    languages: ["archimate"],
    scopes: ["project", "view"],
    guide: [
      "ArchiMate Model Exchange",
      "AMEFF from Archi, Bizzdesign Horizzon or Sparx",
    ],
    mcp: ["exchange"],
  },
  {
    id: "archi",
    name: "Archi native XML (.archimate)",
    input: "archimate zip",
    output: "archimate",
    mime: xml,
    languages: ["archimate"],
    scopes: ["project", "view"],
    guide: ["Archi", "Native model or archive"],
    mcp: ["archi"],
  },
  {
    id: "zip",
    name: "Archi ZIP with retained assets",
    output: "zip",
    mime: zip,
    languages: ["archimate"],
  },
  {
    id: "pptx",
    name: "PowerPoint slide · 16:9 (.pptx)",
    output: "pptx",
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ...diagram,
  },
  {
    id: "svg",
    name: "SVG",
    output: "svg",
    input: "svg",
    mime: "image/svg+xml",
    ...diagram,
  },
  {
    id: "png",
    name: "PNG",
    output: "png",
    input: "png",
    mime: "image/png",
    ...diagram,
  },
  {
    id: "sparx",
    name: "Sparx Enterprise Architect",
    input: "xml qea qeax",
    options: ["connectors"],
    guide: [
      "Sparx Enterprise Architect",
      "Native package XML or experimental SQLite project",
    ],
  },
  {
    id: "leanix",
    name: "LeanIX workbook",
    input: "xlsx",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    options: ["mapping"],
    guide: ["SAP LeanIX", "Experimental inventory import with field mapping"],
  },
  {
    id: "visio",
    name: "Visio",
    input: "vsdx",
    languages: ["generic"],
    guide: ["Visio", "Approximate diagram geometry"],
  },
  {
    id: "inventory",
    name: "Inventory",
    input: "csv sql",
    guide: ["Catalogs", "Inventory rows and literal SQL inserts"],
  },
  {
    id: "attachments",
    name: "Attachments",
    input: "pdf emf jpg jpeg html rtf docx pptx",
    scopes: ["document"],
    guide: ["Linked documents", "Stored as original files"],
  },
  {
    id: "bluedolphin",
    name: "BlueDolphin",
    input: "xml zip",
    languages: ["archimate"],
    guide: ["BlueDolphin", "In an Architecture view, choose Download → AMEFF."],
  },
  ...extensions.map(({ manifest: m }) => ({
    ...m,
    output: m.directions.includes("export")
      ? m.extensions[0].slice(1)
      : undefined,
  })),
];
export const manifests: Manifest[] = entries.map((e) => ({
  id: e.id,
  name: e.name,
  extensions:
    e.extensions ??
    (e.input ?? e.output ?? "")
      .split(" ")
      .filter(Boolean)
      .map((x) => "." + x),
  mime: e.mime ?? "application/octet-stream",
  languages: e.languages ?? ["*"],
  scopes: e.scopes ?? ["project"],
  runtime: e.runtime ?? "shared",
  options: e.options ?? [],
  directions:
    e.directions ??
    (e.input ? (e.output ? ["import", "export"] : ["import"]) : ["export"]),
}));
export const mcpExports = entries.flatMap((e) => e.mcp ?? []);
export const formats: Record<string, [string, string, string]> = {};
export const pickerAccept: Record<string, string[]> = {};
export const importGuide: string[][] = [];
for (const [i, m] of manifests.entries()) {
  const entry = entries[i];
  if (entry.output) formats[m.id] = ["." + entry.output, m.mime, m.name];
  if (!m.directions.includes("import")) continue;
  for (const ext of m.extensions)
    if (!Object.values(pickerAccept).some((list) => list.includes(ext)))
      (pickerAccept[m.mime] ??= []).push(ext);
  if (m.id === "png") continue;
  if (m.id === "svg")
    importGuide.push([
      "Reference images",
      "Attach to the current project for viewing only.",
      ".svg .png .jpg",
    ]);
  else
    importGuide.push([
      ...(entry.guide ?? [m.name, ""]),
      m.extensions.join(" "),
    ]);
}
export const fileFilter = Object.values(pickerAccept).flat().join(",");
