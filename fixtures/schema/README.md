# Pinned exchange schemas

Retrieved 2026-12-09 from the Open Group public exchange-schema distribution:

- https://www.opengroup.org/xsd/archimate/3.0/archimate3_Model.xsd
- https://www.opengroup.org/xsd/archimate/3.0/archimate3_View.xsd
- https://www.opengroup.org/xsd/archimate/3.0/archimate3_Diagram.xsd
- https://www.w3.org/2001/xml.xsd

The schemas retain their source copyright notices. SHA256SUMS pins exact downloaded bytes. `scripts/embed-schemas.mjs` generates the browser-usable string module. Python validation resolves the W3C import to the local file; WASM uses an in-memory provider. Neither validator needs network access.

The 3.0 XML namespace is independent of the ArchiMate 3.2 language target. These schemas do not replace C226 or its normative relationship tables.
