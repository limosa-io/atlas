import { extensions } from "./extensions.js";
import type {
  FormatPlugin,
  ExportOptions,
  Warning,
} from "../../format-sdk/src/index.js";
import { manifests } from "./manifests.js";
import { registry } from "./registry.js";
import type { Model } from "../../core/src/model.js";
import type {
  NativeOptions,
  NativeReview,
} from "../../adapters/src/native-writer.js";

interface Options extends ExportOptions {
  native?: NativeOptions;
  nativeReview?: (review: NativeReview) => void;
  diagnostics?: (issues: string[]) => void;
}
type Writer = Omit<FormatPlugin<never, never, Options>, "manifest">;
function architecture(format: "archi" | "exchange"): Writer {
  return {
    export: async (model, o) => {
      const { exportFile } = await import("../../adapters/src/index.js");
      const result = exportFile(model, format, o.acknowledgeLoss, o.viewIds);
      if (format === "exchange")
        await (
          await import("../../adapters/src/validate.js")
        ).validateExchange(result.xml);
      o.diagnostics?.(result.issues);
      return result.xml;
    },
  };
}
function documentWriter(format: "bpmn" | "dmn"): Writer {
  return {
    export: async (model, o) => {
      const matches = model.references?.filter(
        (r) => r.format === format && (!o.documentId || r.id === o.documentId),
      );
      if (matches?.length !== 1)
        throw Error("Choose one matching documentId from the project summary.");
      const { currentData } = await import("../../adapters/src/structured.js");
      return (await import("../../adapters/src/xml.js")).decoded(
        currentData(matches[0]),
      );
    },
  };
}
function umlLosses(model: Readonly<Model>): Warning[] {
  const issues: Warning[] = [];
  for (const item of [...model.elements, ...model.relationships])
    if (
      item.extensions ||
      Object.values(item.properties).some((v) => typeof v !== "string")
    )
      issues.push({
        objectId: item.id,
        message: "Extensions or property types may be lost.",
      });
  for (const item of model.elements)
    if (!item.type.startsWith("UML."))
      issues.push({ objectId: item.id, message: "Outside UML scope." });
  for (const r of model.references ?? [])
    issues.push({ objectId: r.id, message: "Linked document omitted." });
  if (
    model.source ||
    model.resources ||
    model.extensions ||
    model.links ||
    model.models
  )
    issues.push({
      message: "Source extensions and project metadata may be omitted.",
    });
  return issues;
}
const handlers: Record<string, Writer> = {
  ...Object.fromEntries(
    extensions
      .filter((p) => p.export)
      .map((p) => [
        p.manifest.id,
        { export: p.export, analyzeExport: p.analyzeExport },
      ]),
  ),
  json: {
    export: async (m) =>
      JSON.stringify(
        (await import("../../adapters/src/project.js")).readProject(m),
        null,
        2,
      ),
  },
  migration: {
    export: async (m) =>
      (await import("../../adapters/src/project-zip.js")).projectArchive(m),
  },
  exchange: architecture("exchange"),
  archi: architecture("archi"),
  zip: {
    export: async (m, o) =>
      (await import("../../adapters/src/index.js")).exportZip(
        m,
        o.acknowledgeLoss,
      ),
  },
  uml: {
    analyzeExport: umlLosses,
    export: async (m) =>
      (await import("../../adapters/src/uml.js")).writeUml(m),
  },
  dmn: documentWriter("dmn"),
  bpmn: documentWriter("bpmn"),
  native: {
    export: async (m, o) => {
      if (!o.native) throw Error("Choose native export options.");
      const result = (
        await import("../../adapters/src/native-writer.js")
      ).writeNative(m, o.native);
      if (result.warnings.length && !o.acknowledgeLoss && !o.nativeReview)
        throw Error(result.warnings.join("\n"));
      o.nativeReview?.(result);
      return result.bytes;
    },
  },
};
export const writers = registry<never, never, Options>(
  manifests
    .filter((m) => handlers[m.id])
    .map((manifest) => ({ manifest, ...handlers[manifest.id] })),
);
