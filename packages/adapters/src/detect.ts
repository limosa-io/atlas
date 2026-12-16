import {structure} from "./structured.js";
import { SaxesParser } from "saxes";
import {
  EXCHANGE_NAMESPACE,
  uid,
  type ReferenceDocument,
} from "../../core/src/model.js";
import { encoded } from "./xml.js";
export const guidance =
  "In Enterprise Studio, export the ArchiMate model with its views as ArchiMate Model Exchange XML. Export other diagrams separately as BPMN 2.0 XML, SVG or PNG.";
export function detect(xml: string, shapes = new Set<string>()) {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml))
    throw Error(
      "XML declarations with external entities or document types are not supported.",
    );
  const parser = new SaxesParser({ xmlns: true });
  let bareArchi = false,
    decision = false,
    xmi = false;
  let kind = "",
    depth = 0,
    diagram = false,
    structure = false;
  parser.on("opentag", (tag) => {
    if (++depth > 256) throw Error("XML nesting exceeds the limit.");
    const type = Object.values(tag.attributes).find(
      (a) =>
        a.local === "type" &&
        a.uri === "http://www.w3.org/2001/XMLSchema-instance",
    )?.value;
    if (
      tag.local === "node" &&
      type?.endsWith(":Shape") &&
      /^(https?:\/\/bluedolphin\.valueblue\.nl\/?)$/i.test(
        parser.resolve(type.split(":")[0]) ?? "",
      )
    )
      shapes.add(tag.attributes.identifier?.value);
    if (
      xmi &&
      depth === 2 &&
      ["Model", "Package", "Profile"].includes(tag.local) &&
      /uml/i.test(tag.uri)
    )
      kind = "uml";
    if (tag.local === "decision" && tag.uri.includes("/DMN/")) decision = true;
    if (depth === 1) {
      if (tag.local === "Package") kind = "sparx";

      const { uri, local, attributes: a } = tag;
      if (
        local === "model" &&
        a.identifier?.value &&
        (!uri || uri === EXCHANGE_NAMESPACE)
      )
        kind = "exchange";
      if (
        local === "model" &&
        a.id?.value &&
        (!uri || uri === "http://www.archimatetool.com/archimate")
      ) {
        kind = "archi";
        bareArchi = !uri;
      }
      xmi = local === "XMI" && /XMI/i.test(uri);
      if (["Model", "Package", "Profile"].includes(local) && /uml/i.test(uri))
        kind = "uml";
      if (local === "svg" && uri === "http://www.w3.org/2000/svg") kind = "svg";
      if (
        local === "definitions" &&
        uri === "http://www.omg.org/spec/BPMN/20100524/MODEL"
      )
        kind = "bpmn";
      if (
        local === "definitions" &&
        [
          "https://www.omg.org/spec/DMN/20191111/MODEL/",
          "http://www.omg.org/spec/DMN/20180521/MODEL/",
        ].includes(uri)
      )
        kind = "dmn";
    }
    if (
      depth === 2 &&
      [
        "name",
        "elements",
        "relationships",
        "views",
        "folder",
        "documentation",
        "property",
        "properties",
      ].includes(tag.local)
    )
      structure = true;
    if (
      tag.local === "BPMNDiagram" &&
      tag.uri === "http://www.omg.org/spec/BPMN/20100524/DI"
    )
      diagram = true;
  });
  parser.on("closetag", () => {
    depth--;
  });
  try {
    parser.write(xml).close();
  } catch {
    throw Error("The XML is malformed. Check the original file and try again.");
  }
  if (kind === "dmn" && !decision) throw Error("DMN file has no decisions.");
  if (kind === "bpmn" && !diagram)
    throw Error(
      "This BPMN file has no diagram. Include BPMN diagram interchange (DI) when exporting.",
    );
  if (!kind || (!structure && (kind === "exchange" || bareArchi)))
    throw Error(
      "No supported model or diagram was found. For Sparx XMI or Access projects, export native package XML or ArchiMate Exchange XML. " +
        guidance,
    );
  return kind;
}
export function readReference(
  input: Uint8Array,
  name: string,
): ReferenceDocument {
  let format: string;
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => input[i] === v)) {
    const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
    if (
      input.length < 45 ||
      view.getUint32(8) !== 13 ||
      view.getUint32(12) !== 0x49484452 ||
      !view.getUint32(16) ||
      !view.getUint32(20) ||
      view.getUint32(16) * view.getUint32(20) > 50000000 ||
      view.getUint32(input.length - 8) !== 0x49454e44
    )
      throw Error("Invalid or oversized PNG.");
    format = "png";
  } else
    format = detect(new TextDecoder("utf8", { fatal: true }).decode(input));
  if (
    format !== "dmn" &&
    format !== "bpmn" &&
    format !== "svg" &&
    format !== "png"
  )
    throw Error("Expected BPMN, SVG or PNG.");
  return structure({
    id: uid(),
    name,
    format,
    data: encoded(input),
    elementIds: [],
    viewIds: [],
  });
}
