import { uid, type Element } from "../../core/src/model.js";
import { array, labels, txt } from "./xml.js";
export function importContext(root: any, format: "archi" | "exchange") {
  const defs = new Map(
    array(root.propertyDefinitions?.propertyDefinition).map((d) => [
      d["@identifier"],
      txt(d.name),
    ]),
  );
  function properties(o: any) {
    return Object.fromEntries(
      array(o?.properties?.property ?? o?.property).map((p) => [
        p["@key"] ??
          defs.get(p["@propertyDefinitionRef"]) ??
          p["@propertyDefinitionRef"] ??
          "unknown",
        p["@value"] ?? txt(array(p.value)[0]),
      ]),
    );
  }
  function common(o: any): Element {
    return {
      id: o["@identifier"] ?? o["@id"] ?? uid(),
      type: (o["@type"] ?? "Unknown").replace(/^archimate:/, ""),
      labels: format === "exchange" ? labels(o.name) : { en: o["@name"] ?? "" },
      documentation: labels(o.documentation),
      properties: properties(o),
      raw: o,
    };
  }
  return { properties, common };
}
