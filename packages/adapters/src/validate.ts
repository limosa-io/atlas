import { schemas } from "./schemas.js";
let ready: Promise<any> | undefined;
export async function validateExchange(xml: string): Promise<void> {
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw Error("Unsafe XML declaration.");
  ready ??= import("libxml2-wasm").then((lib) => {
    const buffers = Object.fromEntries(
      Object.entries(schemas).map(([name, source]) => [
        name,
        new TextEncoder().encode(source),
      ]),
    );
    buffers["http://www.w3.org/2001/xml.xsd"] = buffers["xml.xsd"];
    lib.xmlRegisterInputProvider(new lib.XmlBufferInputProvider(buffers));
    const schema = lib.XmlDocument.fromString(
      schemas["archimate3_Diagram.xsd"],
    );
    const validator = lib.XsdValidator.fromDoc(schema);
    schema.dispose();
    return { lib, validator };
  });
  const { lib, validator } = await ready;
  const doc = lib.XmlDocument.fromString(xml);
  try {
    validator.validate(doc);
  } finally {
    doc.dispose();
  }
}
