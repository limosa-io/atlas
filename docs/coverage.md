# Specification and implementation coverage

Language target: ArchiMate 3.2, publication C226. Exchange schema: Open Group Model Exchange 3.0 namespace, pinned independently. On 2026-12-09 the specification URL redirected to Open Group OAuth sign-in. No authorized C226 text was available. Section-level normative claims and formal conformance remain blocked; the references below are review targets, not claims that those sections were checked.

| Area / specification reference target                                   | Implementation                                                                      | Evidence / remaining work                                                                                       |
| ----------------------------------------------------------------------- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| C226 language structure and generic metamodel                           | Separate model elements, relationships and view occurrences                         | Command tests cover shared identity and view-only deletion; normative review blocked                            |
| C226 Business, Application, Strategy, Motivation, Implementation layers | Layer palettes and concept types                                                    | Palette coverage recorded in `packages/core/src/model.ts`; normative names and complete notation review blocked |
| C226 Technology Layer 3.2 changes                                       | Technology/physical concept palette present                                         | Explicit 3.2 change comparison blocked pending licensed text; do not infer coverage from the 3.0 XSD            |
| C226 notation sections                                                  | Shared per-concept figure registry, junction circles and relationship markers                | Browser screenshots; exact per-concept notation and marker verification incomplete                              |
| Appendix B normative relationships and derivation                       | All 11 relationship types using pinned Archi 3.2 matrix and junction checks                      | Exhaustive matrix parity and command tests; see fixtures/archi-rules/README.md. Formal derivation is not implemented.       |
| Grouping and nesting | Visual frames, semantic Grouping, validated nesting, subtree operations and member-level implication reports | See grouping-and-nesting.md and tests/nesting.test.ts; full derivation and C226 review remain outside this coverage |
| Dependency analysis                                                     | Directional graph traversal, incoming/outgoing, usage, orphans                      | Cycle test; results explicitly say they are not formally derived relationships                                  |
| C19C exchange model/view/diagram schemas                                | Browser WASM validator and independent lxml validator                               | Official schemas pinned with checksums; sample/nested fixtures pass                                             |
| Exchange/native round trip                                              | IDs, labels, docs, properties, geometry, nesting and bendpoints in supported subset | Import/edit/export/re-import tests; preservation limits in compatibility matrix                                 |
| Local persistence and recovery                                          | IndexedDB projects, assets in source, active recovery                               | Desktop/mobile reload tests; denied-storage recovery message test                                               |
| Commands and history                                                    | Atomic batches, undo/redo, deletion impact, copy, reconnect                         | Unit tests; remote revisions clear old history                                                                  |
| Cloud storage                                                           | SQLite migrations, versions, BLOB assets, revision checks                           | Owner isolation, stale-write rollback, restart and backup tests                                                 |
| Authentication                                                          | Microsoft/Google code+PKCE, explicit linking, single-use magic links                | Magic link expiry/reuse, CSRF, config errors tested; real providers/SMTP await credentials                      |
| MCP                                                                     | Official SDK + Fastify adapter, OAuth PKCE, project scopes, tools                   | OAuth exchange/revocation and HTTP tool tests; remote mutations revision checked                                |
| MCP App                                                                 | Shared renderer, tool-mediated inspection and subset of edits                       | Protocol-host browser test; real host acceptance outstanding                                                    |
| Responsive workbench                                                    | Desktop panes, phone/tablet drawers, touch alternatives                             | Playwright desktop and phone; phone uses Chromium touch emulation, not real iOS hardware                        |
| Performance                                                             | Chromium render/edit benchmark up to 1,000 visible nodes                                          | See editor-benchmark.json; 1,000 nodes rendered in 4.69 s, edit/routing 3.66 s; no SLA claimed                             |

## Release acceptance still required

- Obtain authorized C226, link exact sections to concept/notation/relationship tests, and complete normative validation and derivation rules.
- Review the authored per-concept glyphs and relationship markers against authorized normative notation.
- Verify edited exports in Archi and representative BlueDolphin/Bizzdesign installations.
- Expand lossless preservation for images, vendor extensions and advanced styles.
- Exercise real Google/Microsoft accounts, SMTP delivery and a real MCP Apps host with production URLs.
- Verify physical touch devices and sustained large-model editing performance.

These items prevent claiming the entire first-release acceptance plan is complete.

See [current editor features](editor-feature-status.md) for implemented editing controls, interoperability limits and current verification results.
