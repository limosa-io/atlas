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
| Authentication                                                          | Microsoft/Google code+PKCE, explicit linking, single-use magic links                | Magic link expiry/reuse, CSRF, config errors tested; real providers/Scaleway mail await credentials                      |
| MCP                                                                     | Official SDK + Fastify adapter, OAuth PKCE, project scopes, tools                   | OAuth exchange/revocation and HTTP tool tests; remote mutations revision checked                                |
| MCP App                                                                 | Shared renderer, tool-mediated inspection and subset of edits                       | Protocol-host browser test; real host acceptance outstanding                                                    |
| Responsive workbench                                                    | Desktop panes, phone/tablet drawers, touch alternatives                             | Playwright desktop and phone; phone uses Chromium touch emulation, not real iOS hardware                        |
| Performance                                                             | Chromium render/edit benchmark up to 1,000 visible nodes                                          | See editor-benchmark.json; 1,000 nodes rendered in 4.69 s, edit/routing 3.66 s; no SLA claimed                             |

## Release acceptance still required

- Obtain authorized C226, link exact sections to concept/notation/relationship tests, and complete normative validation and derivation rules.
- Review the authored per-concept glyphs and relationship markers against authorized normative notation.
- Verify edited exports in Archi and representative BlueDolphin/Bizzdesign installations.
- Expand lossless preservation for images, vendor extensions and advanced styles.
- Exercise real Google/Microsoft accounts, Scaleway REST email delivery and a real MCP Apps host with production URLs.
- Verify physical touch devices and sustained large-model editing performance.

These items prevent claiming the entire first-release acceptance plan is complete.

See [current editor features](editor-feature-status.md) for implemented editing controls, interoperability limits and current verification results.

## Automatic layout

The web editor offers relationship flow (with direction), grid, and ArchiMate
layers in the Auto layout button’s options dropdown and the Tools layout preview.
The main button applies the chosen strategy; the attached arrow opens strategy
and direction settings. Escape and clicking outside dismiss the dropdown. All use shared core processing;
preview can target selected occurrences, and applying a layout supports undo.
Layer layout uses the canonical element classification, preserving occurrence IDs
and nesting. It stacks Strategy, Business, Application, Technology (including
physical elements), Implementation & Migration, then other objects. Motivation
is placed alongside the stack. Notes, frames, junctions and unknown types fall
in the other-objects band. Empty bands take no space. Locked siblings stay fixed;
movable objects are placed beside fixed siblings.
All three strategies fit expanded visual groups and Grouping occurrences from
the inside out. They shrink or grow to enclose their children, reserving room
for the title and 24 units at the sides and bottom. Empty, collapsed and locked
groups retain their dimensions. A selection layout can grow an unselected
parent to contain the selection but does not shrink it.

The browser and server workers use the connector router to compare up to five
placements for views with at most 100 nodes and 60 connections. Flow tries
ELK layered placement with both its default and network simplex strategies.
Grid and layer layouts also try Cuthill–McKee ordering to bring connected
siblings closer. Each strategy tests wider gaps for routing clearance.
The editor prefers fewer conflicts, then fewer crossings, then shorter paths
with a 100-unit penalty per bend. Larger views use one placement with wider
gaps to limit processing time. Fixed attachments, retained waypoints and
crowded regions can still cause red fallback routes.

Run `npx tsx scripts/benchmark-layout.ts` with and without `--baseline` to
compare single-pass and optimized placement on the example catalog and 12
dense fixtures. The benchmark uses automatic orthogonal routing and rightward
flow. It counts crossings, bends and conflicts after routing in Node.

Reference target: [ArchiMate 3.2, Chapter 3, Language Structure](https://pubs.opengroup.org/architecture/archimate32-doc/chap03.html),
Core and Full Frameworks. The official text could not be accessed on 2026-12-10.
Exact band order, spacing and the placement of non-core objects are editor
conventions, not verified normative layout requirements. This feature does not
establish formal specification conformance or vendor interoperability.

The twenty-model example catalog has 41 views with distinct opening architectures,
complete element/relationship view coverage, canonical validation and both XML
round-trip checks. Nineteen models pass pinned XSD validation; sustainable manufacturing uses
ValueStream, which the pinned schema rejects. Desktop and mobile gallery tests pass for opening all twenty models and their source context, routing persistence, search, reload and empty results;
see [examples](examples.md).

Local-file checks cover native-picker sequencing, cancellation, denied permission,
conversion failure, failed-write cleanup, input fallback and download behavior.
Browser tests exercise native API doubles for import and seven export formats,
and real file-input/download flows at desktop and mobile viewport sizes. Native
OS dialogs and filesystem permission prompts need manual checks on actual target
browsers; Chromium mobile emulation does not establish Safari or Firefox support.

Presentation checks cover per-view styling, undo and redo without rerouting,
conditional colors, wide and tall drawings and views far from the origin.
Desktop and mobile Chromium tests download a .pptx and check its slide size,
editable title and embedded PNG dimensions. These checks do not verify
rendering in Microsoft PowerPoint.

Connector routing correction (2026-12-10): shared libavoid solves now cover the
identity/access screenshot regression, endpoint direction, shape clearance and
parallel automatic attachments. Example opening saves accepted worker geometry.
Node grid timings were refreshed in `routing-benchmark.json`; prior browser
performance figures above predate this change. Crossing optimization is heuristic
and reduced above 200 connections; see `connector-routing.md`. No additional
ArchiMate conformance or external-tool interoperability claim is made.

Endpoint interaction: actual-route handles support drag and click/tap placement,
boundary previews, cancellation and atomic undo. Desktop/mobile browser coverage
includes touch taps and reload; the legacy reconnection test uses visible handles
and verifies unsupported relationship drops leave the original intact.

MCP agent workflows (2026-12-10): versioned compact patches compile to canonical
commands; focused reads, relationship options, schema resources, dry-run layout
and revision-checked writes have HTTP integration tests. Patch tests cover partial
field preservation, invalid references, atomic rejection and internal Archi XML
round trips. The app's host simulator covers write permissions, compact results,
selection context and stale responses. These tests do not establish compatibility
with a deployed ChatGPT/Claude host. No new ArchiMate semantics are introduced;
the existing matrix and command diagnostics remain authoritative for this editor.
The Open Group specification URLs were inaccessible during this review; C226
normative verification remains outstanding.

### Element notation

The shared glyph registry follows the figures in The Open Group’s
[ArchiMate 3.2 Specification Reference Cards, N221, pp. 2–13](https://barbierdarnal.com/Enterprise_Architect/Clinique/ArchiMate_3.2_Specification_notation.pdf).
Paths are hand-drawn for a 28 × 24 viewport. Stroke weights, spacing, colors and
the simplified details of small icons are Atlas rendering choices. This visual
comparison does not establish C226 conformance or validate relationship markers.

The palette, model navigator, connected-element picker, canvas and SVG export
use the same glyph definitions. All 60 elements support standalone symbols.
Containers retain the labeled frame to keep children visible. AND and OR
junctions remain filled and hollow circles. Dark mode adjusts palette colors
and unstyled standalone symbols on the web canvas. SVG export retains the
theme-independent presentation attributes.

Run `npx playwright test notation.spec.ts` against the shared preview after a
build. The test checks palette bounds on desktop and mobile. Each desktop
gallery row shows the palette icon, labeled figure and standalone symbol.
Review the [light](../tests/browser/notation.spec.ts-snapshots/notation-light-desktop-linux.png)
and [dark](../tests/browser/notation.spec.ts-snapshots/notation-dark-desktop-linux.png)
Chromium baselines before accepting snapshot changes.


OAuth flow verification: automated checks cover anonymous client details without
project disclosure, explicit account choice, login/consent cancellation, dynamic
registration metadata, form-encoded code exchange, refresh rotation/replay and
revocation, version-one database upgrade, editor-local return validation, email
continuation, and a provider callback with a locally signed test ID token. These
checks use a mocked provider and mail transport; real Google/Microsoft accounts,
Scaleway REST email delivery and remote MCP-client acceptance still need deployment checks.

Guided modeling update (2026-12-10): create-and-connect, eleven editorial viewpoint
profiles with starting patterns, bounded interactive dependency exploration and
previewed diagnostic repairs reuse canonical validation. Normative C226 review
remains outstanding; the official Chapter 5 and Chapter 14 pages were inaccessible
in this session. Reachability is not formal derivation. The temporary dependency
map includes element-to-element relationships only; ordinary model data retains
all supported endpoint kinds. See editor-feature-status.md for behavior and limits.

[Vendor imports](compatibility.md) use the existing concept catalog and
relationship diagnostics. Native stereotype, coordinate and inventory mappings
are interpretations based on samples. The C226 relationship chapter remained
inaccessible during this work. The pinned Exchange schemas govern XML ordering.

[Native package inspection and migration](bizzdesign.md) cover sampled
Bizzdesign XML structures, BPMN modeling and image references.
[Multi-notation modeling](multi-notation.md) covers the experimental UML
and generic editors, decision editing and mixed-project persistence.
Tests exercise MM_Document 2.0 serialization, internal reimport and exact
source recovery. No Enterprise Studio release has been verified.

## Project version 3

`tests/project-v3.test.ts` exercises the schema, structured documents, unsupported JSON and ZIP rejection, mixed graph round trips, shared occurrences, invalid containment and references, SQLite version checks, plugin lifecycle, ambiguous archive detection and package boundaries. The browser suites cover recovery from an existing IndexedDB store, process and decision edits, native recovery, local files and the embedded MCP editor. See the [format matrix](compatibility.md#project-version-3-conversion-matrix).

Run `node --expose-gc --import tsx scripts/benchmark-project.ts` for the median of 17 passes on the 1,000-element fixture. The comparison measures schema parsing alone against migration with derived indexes and structural validation. Heap deltas describe allocations at return and can vary with garbage collection. They do not measure peak RSS or compare with an earlier release.

The pinned BIAN benchmark uses a separately supplied archive and checks inspection, unchanged bytes, references and template generation. It does not open Enterprise Studio. Full external-tool behavior, every vendor extension, all archive size combinations and complete language conformance remain unverified.
