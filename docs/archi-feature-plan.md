# Archi guide comparison and implementation plan

> Historical comparison. Connection removal, arrangement, routing and additional editor features have since been implemented. Consult [current editor status](editor-feature-status.md) before treating items below as outstanding.

Reviewed 2026-12-09. This is a source-based gap analysis and proposed implementation backlog for Limosa Atlas. It does not claim runtime parity with Archi or formal ArchiMate conformance.

## Reference and scope

The official [Archi User Guide](https://www.archimatetool.com/downloads/archi/Archi%20User%20Guide.pdf) retrieved for this review identifies itself as **5.12.0**, with 176 PDF pages. SHA-256 of the downloaded PDF: `b359b4dd1468f190d5e951447b06fe385a2c2184d230a17a5b61f0da41484994`. The [download page](https://www.archimatetool.com/download/) listed 5.10.0 during the review. The PDF version, rather than a claim about the latest released application, anchors the references below. Page numbers are printed page numbers; PDF page indices are one higher.

The guide's contents and relevant workflow sections were compared with the current core model, commands, adapters, editor, renderer, exports, and tests. Existing [coverage](coverage.md), [compatibility](compatibility.md), and [grouping documentation](grouping-and-nesting.md) provide additional boundaries. Priorities reflect this product's local modeling and interoperability goals in [PRODUCT.md](../PRODUCT.md), rather than a requirement to reproduce every desktop feature.

## Current coverage and gaps

“Present” means source and relevant tests exist, not that every edge case or external application has been verified. “Partial” distinguishes stored data or a limited implementation from a usable complete workflow.

| Area | Guide pages | Current evidence | Assessment |
| --- | --- | --- | --- |
| Concepts, views, undo/redo | 9–17, 24–26 | `model.ts`, `commands.ts`, `store.ts`; shared identity and history tests in `core.test.ts` | Present foundation; avoid rebuilding it. |
| Model tree and search | 12–23 | `App.vue:filtered/groupElements`; `model.ts:modelSchema.folders`; adapter folder preservation | Partial: layer lists and element filters exist; editable folders and relationship/view search do not. |
| Connections and deletion | 35–39, 52–53 | `App.vue:remove/keydown`, `commands.ts:deleteRelationship` | Critical gap: keyboard deletion of an edge removes the model relationship across views. No `removeConnection` command exists. |
| Copying and view duplication | 16, 51–52 | `App.vue:copy/paste/duplicate`; `commands.ts:copyOccurrences` | Partial: occurrence copies reuse concepts. UI exposes no independent concept-copy mode or whole-view duplicate action. The helper's `duplicateElements=true` branch does not copy relationships. |
| Nesting and groups | 41, 47–50 | `nesting.ts`, `relationships.ts`, `tests/nesting.test.ts`, browser nesting tests | Substantial support already exists; preserve subtree and semantic nesting behavior in subsequent work. |
| Alignment and appearance | 33, 44–46, 50, 53–54, 64–70 | `App.vue` geometry inspector and fixed 10-pixel snapping; `ArchiEdge.vue` path and marker rendering | Partial: no alignment/distribution actions, user stacking controls, format painter, or selectable router. Imported style coverage is limited. |
| Viewpoints | 57–60 | `viewSchema.viewpoint`, free-text Viewpoint input, adapter attributes | Metadata only: no registry, palette filtering, ghosting, or membership diagnostics. |
| Notes, view references, legends, images | 40–43, 72–89, 143–150 | `occurrenceSchema.kind` supports element/note/group; native importer emits image placeholders; connections require `relationshipId` | Notes/groups exist; other objects need explicit representation. Non-semantic note connections cannot be represented by the current connection schema. |
| Navigator, visualiser, generated views | 90–98 | `model.ts:analyze`, `App.vue:analysis/locate/elementViews` | Partial: usage, incoming/outgoing lists and reachability exist; no interactive neighborhood graph or generated-view action. |
| Properties and specialization | 85–89, 99–101 | String property maps and per-object property input | Partial: no model-wide key manager or explicit specialization definition/reference model. |
| Validator | 102–103 | `diagnostics`, `relationshipDiagnostics`, analysis dialog | Structural and relationship checks exist. Empty views, unused relationships, duplicate names and viewpoint diagnostics need additional rules. “Orphans” currently means no relationships, not absence from views. |
| CSV and model merge | 106–114 | `importFile/exportFile`; `App.vue:acceptImport` calls `store.replace` | XML/ZIP support exists; CSV and previewed merge into the current model are absent. |
| Image export and reporting | 55–56, 104–105, 115–124 | `export.ts:viewSvg/exportPng` | SVG/PNG exist but rebuild simplified figures and omit connection markers/labels. HTML reports and reusable model templates are absent. |
| Sketch and Canvas | 125–142 | Only ArchiMate view schemas and editor | Separate modeling modes absent; defer until core workflows are reliable. |

Paths in the table are under `packages/core/src`, `packages/adapters/src`, `packages/diagram/src`, or `apps/web/src` unless qualified. This inventory also covers the guide's remaining desktop configuration/help areas through the deferrals below.

## Prioritized implementation backlog

Sizes are relative engineering scope: S is a focused command/UI change, M spans several layers, L requires representation or interoperability work. They are not calendar commitments. Each item must ship with meaningful behavior tests and updated compatibility documentation.

### P0 — safe editing and faithful communication

**F01. Separate connection removal from model deletion (S).**

Add `removeConnection { viewId, id }` to the canonical command schema. Delete/Backspace and “Remove from view” should remove only the chosen occurrence. Keep “Delete relationship from model…” as an explicit action with an impact preview listing affected views and connection counts. Add relationship deletion impact alongside element deletion impact. Route all actions through the same validated history used by MCP.

Acceptance: a relationship displayed in two views survives removal from either; its other occurrence survives; undo/redo restores/removes exactly the selected connection. Explicit model deletion removes all occurrences only after the user sees the scope. Test direct commands, keyboard behavior and the remote command API. Check selected-view export when a relationship remains in the model without a visible occurrence.

Evidence: a two-view command probe on the current checkout produced connection counts `[1,1] → [0,0]` and zero remaining relationships for the action currently dispatched by `remove()`. This is a verified command behavior and source-traced keyboard path, not a browser reproduction.

**F02. Unify diagram rendering and exported images (L).**

Extract shared shape, marker, path, text-layout and style resolution into `packages/diagram`. Use these primitives for the Vue renderer and `apps/web/src/export.ts`; preserve interactive handles as editor-only controls. Normalize styles at adapter boundaries. Implement explicit per-concept figures incrementally with a coverage list; resolve marker direction, access modes, labels, bendpoints, self-loops and bounds consistently. Preserve the existing nesting visibility policy.

Acceptance: a fixture gallery exercises every supported concept type and all eleven relationship types, including access direction, directed association, nested objects, multiline text and negative coordinates. Exported SVG/PNG must retain the same meaning and supported visual appearance as the editor. Add render assertions and browser image checks. Actual Archi re-import remains a separate release check; formal notation claims still require authorized C226 review.

### P1 — everyday modeling workflows

**F03. Typed folders and a complete model browser (L).**

Replace opaque operational use of `folders: unknown[]` with canonical folder records containing stable ID, parent, category, labels, documentation, properties and member references. Retain original format data separately for preservation. Add a migration for existing IndexedDB/cloud documents before changing persisted representation. Add create, rename, move and delete-folder commands with cycle/category checks. Default folder deletion should move contents to its parent, with model-object deletion kept explicit.

Show elements, relationships and views in the browser. Enable inspection and creation without requiring a canvas occurrence. Search names, documentation and properties, with type/layer filters and a clear search scope. Use a selection union for model objects, occurrences and connections instead of deriving all inspector state from `selectedNode`.

Acceptance: nested imported folders remain editable and round-trip with stable IDs; moving an object changes no concept IDs or diagram references. Native/exchange conversion maps supported organization structures deliberately. Search can reveal a relationship or an element used in no views. Reload and remote edits retain the organization. Verify representative exports in Archi before claiming compatibility.

**F04. Viewpoint behavior and actionable validation (M).**

Introduce a versioned viewpoint registry with stable identifiers and pinned provenance. Preserve unknown imported identifiers without guessing their meaning. Replace the free-text-only field with a picker plus an unknown/custom state. Filter creation choices and visually dim out-of-scope occurrences without deleting content. Treat viewpoint membership as advisory, separate from relationship legality.

Extend diagnostics with stable codes for empty views, elements/relationships unused by views, duplicate name/type combinations, and viewpoint mismatches. Keep graph isolation separate from view usage. Support rule filters and reveal actions for objects that have no occurrence. Reuse diagnostics in the browser worker, API worker and MCP tools.

Acceptance: switching viewpoints preserves model data and undo restores the prior selection; every creation entry point uses the same registry. Unknown viewpoints produce an explanatory state. Tests distinguish a connected but undisplayed concept from an isolated displayed concept. Existing imported-invalid-content preservation must remain intact.

Dependencies: F03's selection model for revealing undisplayed objects; registry provenance must be reviewed before publishing viewpoint coverage.

**F05. Alignment, distribution, styles and connector routing (L).**

Add selection-based alignment, equal spacing, matching size, snapping toggle, stacking order and format-copy actions. Calculate changes in absolute view coordinates, then convert to parent-relative coordinates. Operate on selection roots so selecting a parent and child cannot move the child twice. Preserve containment bounds and apply each operation in one history batch. Implement the routing algorithm, connection-point editor and manual-routing workflow specified below as required parts of this milestone. Routing is a substantial workstream, not just a path-style selector.

Acceptance: nested and mixed-parent selections align predictably; undo restores coordinates, sizes and stacking; manual bendpoints and saved router preferences survive reload/export. Keyboard and touch users can access the same actions. Reuse F02 primitives so exported output matches the edited layout.

#### F05 routing research and implementation decisions

Research checked 2026-12-09. These are engineering recommendations and documented interaction precedents; no comparative user study or router benchmark has yet been performed for this application.

Current implementation: `ArchiEdge.vue` calls `getSmoothStepPath` without obstacle geometry, or connects stored bendpoints directly. `ArchiNode.vue` exposes left/right handles only. `worker.ts` runs ELK Layered on top-level nodes; `App.vue:layout` applies node positions but does not apply returned edge sections. An orthogonal-looking path therefore does not currently imply obstacle avoidance or a persisted route.

| Candidate / reference | Evidence and proposed role | Decision gate |
| --- | --- | --- |
| [Orthogonal Connector Routing, Wybrow, Marriott and Stuckey](https://users.monash.edu/~mwybrow/papers/wybrow-gd-2009.pdf) | Describes orthogonal visibility graphs, A* route search, and subsequent centering/nudging. Use as the algorithmic foundation for obstacle-aware routing. | Evaluate readable, stable paths on our fixtures; shortest length alone is insufficient. |
| [libavoid](https://www.adaptagrams.org/documentation/libavoid.html), [connector API](https://www.adaptagrams.org/documentation/classAvoid_1_1ConnRef.html), [libavoid-js](https://github.com/Aksem/libavoid-js) | libavoid supports interactive obstacle-avoiding paths; the C++ API includes routing checkpoints and fixed routes. A WebAssembly wrapper exists and lists LGPL-2.1. Preferred candidate for incremental routing with stationary nodes. | Pin and inspect the actual wrapper version, exposed checkpoints/pins/fixed-route APIs, disposal, worker loading, bundle cost and license obligations. C++ features must not be assumed available through JS bindings. |
| [ELK Layered](https://eclipse.dev/elk/reference/algorithms/org-eclipse-elk-layered.html), [elkjs](https://github.com/kieler/elkjs) | Layered layout supports orthogonal routing, ports and compound graphs. Retain the existing dependency for explicit layout; consume its edge sections as well as node positions. | Validate nested coordinate conversion and the algorithms actually included in the installed elkjs build. Do not equate whole-graph layout with incremental fixed-node routing, or assume ELK's native libavoid integration ships in elkjs. |
| [yFiles routing costs](https://docs.yworks.com/yfiles-html/api/EdgeRouterCosts/), [port placement](https://docs.yworks.com/yfiles-html/dguide/port_placement/) | Useful reference for balancing bends, length, crossings, label clearance, prior paths and endpoint constraints. | Use as design guidance; no commercial-library adoption is implied. Tune our own scoring through fixtures rather than copying numeric defaults. |
| [draw.io waypoint editing](https://www.drawio.com/docs/manual/connectors/waypoints-connectors/), [fixed/floating endpoints](https://www.drawio.com/docs/manual/connectors/connector-fixed-vs-floating/), [custom connection points](https://www.drawio.com/docs/tutorials/custom-polygons/) | Interaction precedents include dragging segments/waypoints, menu-based editing, exact coordinates, fixed or floating attachment, and editable shape connection points. | Adapt to this editor's keyboard/touch controls. Make automatic/manual mode changes explicit and preserve user intent. |

**Algorithm contract.** Prototype libavoid in a dedicated routing worker first. Compare against the current path helper as a baseline, not as an obstacle-aware candidate. If the wrapper fails required capabilities, evaluate extending its bindings or a TypeScript implementation of orthogonal visibility-graph A*. A grid-based A* router is an alternative only after measuring zoom-independent precision, corridor handling and grid-size cost; do not silently substitute a coarse grid to pass simple fixtures.

The routing pipeline must:

1. Resolve endpoint candidates and exit directions on actual shape boundaries. Inflate unrelated shape obstacles by configurable clearance, including enough space for arrowheads and labels. Keep short outward terminal segments so paths do not immediately reverse through the source/target.
2. Find an orthogonal path satisfying fixed ports and ordered pinned routing points. For a custom search, include incoming direction in the state so bend penalties work correctly. Prefer fewer crossings, bends and unnecessary detours while penalizing changes to the previous route. Use deterministic tie-breaking; do not promise a globally optimal multi-edge drawing.
3. Center routes in available corridors and separate parallel/shared segments where space allows. Preserve pinned constraints during nudging. Avoid accidental visual merging of distinct relationships; crossings must never create semantic junctions. Optional crossing bridges are a rendering aid, not a substitute for useful routing.
4. Handle self-loops, parallel/reverse edges, narrow corridors and nested containers explicitly. A container holding an endpoint cannot be treated as an impermeable rectangle: route within the relevant containment region and across its boundary as needed, while avoiding unrelated child shapes and container titles. Preserve existing hidden nesting-line behavior.
5. Recompute affected routes after node move/resize, port changes, obstacle changes and manual edits. Use a spatial index to include non-incident edges whose paths encounter moved obstacles. Keep unaffected paths stable; reserve broader optimization for an explicit reroute action. Detect when an old detour can be improved without forcing global reflow on every drag.
6. Return a route plus status/diagnostics. If constraints make a route impossible, retain the pinned intent and display the conflict; never silently remove pins or present an obstacle-crossing fallback as a successful automatic route. Let the user move a point, change attachment or explicitly relax constraints.

**Connection points and persisted intent.** Extend the canonical occurrence/connection schemas before implementing gestures. Connection points belong to a particular view occurrence, not automatically to every occurrence of its model concept. Give each point a stable ID, boundary-relative position, permitted exit direction and optional name. Allow adding, moving and deleting points on all sides; resizing recomputes their boundary positions. A point is a visual anchor, not an ArchiMate interface or junction.

Each connection end should independently support automatic boundary attachment, a fixed side, or a fixed connection point. Store endpoint attachment separately from the semantic relationship's source/target. Moving an attachment on the same occurrence must not reconnect the model relationship. Reconnecting to a different concept continues to use the existing relationship-validation and cross-view update rules. Deleting a point in use must offer an explicit replacement/automatic attachment and preview affected connections.

Separate `routingMode`, ordered user constraints, and resolved path geometry. Provide three modes: **Automatic**, **Guided** (automatic avoidance through pinned points/segments), and **Manual** (user-owned polyline). Preserve route style independently, initially orthogonal or straight/polyline. Store stable IDs for editable points and define whether each pin is view-relative or container-relative; show its frame in the inspector. Use a single absolute-coordinate routing boundary and convert in adapters. Translating a common container should translate its internal route and pins once; moving only one endpoint should repair automatic terminal sections without shifting unrelated pins.

Persist user constraints and the last accepted resolved route with its geometry revision, so reload, undo, MCP and export reproduce the accepted drawing. Imported bendpoints must initially retain their original route as manual intent, rather than being rerouted on import. Map native source/target-relative bendpoints explicitly. Export supported geometry even where a format cannot retain routing intent, and disclose that intent limitation. F02's shared renderer must consume these same resolved paths, labels and markers.

**Manual-routing experience.** Keep controls contextual to the selected connector and use distinct shapes plus text descriptions for endpoint, waypoint and segment handles.

- Drag an endpoint to change attachment, with visible candidate points, a preview and an explanation for invalid targets. Offer “Edit connection points” on a selected shape, plus inspector controls for fixed/automatic attachment.
- Drag a horizontal segment vertically or a vertical segment horizontally. Insert the necessary elbows and pin the moved segment without unexpectedly moving adjacent shapes. Dragging a bend changes its routing point. Double-click or an explicit “Add routing point” action inserts a point on the selected segment; allow coordinate editing, reorder and removal in the inspector.
- First manual adjustment of an automatic route enters Guided mode and visibly shows that state. **Reroute** respects pins; **Reset to automatic** explicitly clears constraints. **Keep route manual** preserves the authored polyline. “Reroute selected” and “Reroute view” must not move nodes; **Auto layout** remains a separate action with a preview of effects on pinned routes.
- Show a lightweight preview during a gesture and commit once on release. Escape restores the prior route; one undo reverses the complete gesture. Use pointer capture and prevent accidental canvas panning or model deletion while editing a point. Delete removes a focused routing point; only a selected connection invokes F01's view-only removal.
- Keep snapping and hit areas stable in screen pixels across zoom, with a temporary snap override. Give touch handles sufficiently large hit areas (target 44 CSS pixels) and resolve overlapping candidates through a selectable list. Provide tap/select/move and keyboard alternatives; do not require hover, right-click or double-click. Arrow keys move the selected point, with a larger-step modifier and numeric fields for precision.
- Anchor labels along the resolved path by relative distance plus offset, not the midpoint between endpoint coordinates. Preserve manual label positions through reroutes, prevent labels covering terminal markers, and show selected route handles clearly against dense diagrams.

**Implementation slices and acceptance gates.** F05 depends on F01 for deletion semantics and F02 for shared geometry; it supplies routing to F07 annotation connectors and F08 generated views. Implement: (a) engine spike and benchmark, (b) schemas/migrations and port commands, (c) worker routing and layout edge-section integration, (d) manual editing and accessibility, (e) adapters/export and interoperability checks. Every slice must preserve existing nesting and command validation.

Required verification includes:

- Geometry fixtures for blocked direct paths, narrow corridors, no feasible route, all endpoint sides, resized custom points, self-loops, parallel/reverse edges, pinned segments, labels, and nested/cross-container edges. Assert obstacle clearance and orthogonality where applicable, endpoint attachment, pin preservation, deterministic output and unchanged unrelated routes.
- Gesture tests for add/move/delete point, segment dragging, both endpoint reconnections, snapping, pan/zoom, cancellation, one-step undo/redo and keyboard/touch alternatives. Replay the same route commands through MCP. Test an invalid endpoint without changing either geometry or model semantics.
- Reload/copy/duplicate/container-move and stale-worker-result tests. Include geometry revision plus request identity in worker replies; reject results for older revisions, switched views or replaced models. Cancel superseded work without destroying the last accepted path.
- Browser benchmarks at 50, 300 and 1,000 visible nodes with recorded edge density, hardware and cold/warm runs. Initial targets on the agreed reference desktop: drag feedback within 16 ms/frame, p95 final affected-route update within 100 ms on the 300-node fixture, and a cancellable 1,000-node full reroute within 2 seconds. These are proposed acceptance targets, not measured performance. Keep expensive optimization off the main thread; report failures instead of weakening routing behavior silently.
- A task-based usability check with representative modelers: attach to a chosen side, add a custom point, route around a note, preserve that route after moving a node, remove one bend, and reset routing. Record task completion, mis-selections and unexpected reroutes. Adjust controls using observed friction; documentation examples alone do not prove the best experience.
- Edited Archi/native and exchange round trips with inspected endpoint attachment and bends, and matching screen/SVG/PNG output. Record geometry-preservation limits separately from routing-intent preservation.

**F06. Explicit reuse, independent copies, view duplication and type changes (M).**

Offer “Paste references” and “Paste independent copies.” Build a full ID-remapping helper for elements, relationships, occurrences and nesting relationships. Decide external connections explicitly: copy only internal relationships by default, leaving originals intact. Duplicate a whole view with new occurrence/connection IDs and shared concepts by default. Allow cross-model copies only through a validated import/remapping path; the current clipboard simply retargets commands to a view and is insufficient for this.

Expose concept-type changes with an impact preview of relationships that would become invalid; reject invalid changes without silently deleting relationships. Reuse the existing matrix and atomic command validation.

Acceptance: independent copies retain internal relationships and nested semantics with no shared concept IDs; reference copies propagate renames; view copies preserve layout while sharing concepts. Cross-model ID collisions are handled deterministically. Invalid type changes leave the entire model unchanged. Undo each operation in one step.

### P2 — analysis, interoperability and stakeholder output

**F07. View references, note connections and images (L).**

Add explicit occurrence kinds for view references and images, and a discriminated connection schema for semantic versus diagram-only connections. Migrate existing connections as semantic. Make reference navigation keyboard accessible; handle missing target views visibly. Resolve retained ZIP assets to bounded local image resources and use the same assets in exports. Preserve unimplemented visual objects as opaque content with a visible unsupported state rather than silently treating them as editable notes.

Acceptance: annotation connectors never create model relationships; deleting a referenced view presents incoming-reference impact; embedded images render offline and survive an edited ZIP round trip. Test schemas, diagnostics, copy/delete operations, both adapters and MCP rendering. Depends on F01 and F02; update all consumers of mandatory `relationshipId` together.

**F08. Interactive impact exploration and generated views (M).**

Extend `analyze` with bounded depth, direction (including both), element/relationship filters and deterministic cycle handling. Display the result as a temporary graph. Creating a view from it must be an explicit command using existing concepts and fresh occurrence IDs; exploring must not mutate the model. Reuse layout workers with result-size limits and cancellation.

Acceptance: traversal works on cycles, disconnected models and parallel edges; filters produce reproducible results. Generated views contain only chosen concepts/relationships, undo atomically, and export normally. Keep the existing statement that reachability does not imply formally derived relationships. Depends on F04 for viewpoint filtering.

**F09. CSV import/export and previewed model merge (L).**

Build CSV adapters with explicit encoding, quoting, ID and special-field mappings. Parse all files before mutation. Add a merge planner that returns additions, updates, conflicts, unsupported fields and affected views; apply an accepted plan atomically. Start with exact ID/type matches and no implicit target deletions. Require a deliberate conflict choice for mismatched types, renamed property keys, endpoint changes and conflicting assets. Keep “Open as separate model” distinct from merge.

Acceptance: quoted commas/newlines, Unicode, duplicate IDs, missing endpoints and formula-like text have tested behavior. Re-importing an unchanged export is idempotent. Updates preserve unaffected views and local properties according to the displayed policy. A rejected row/conflict leaves the model unchanged. Preserve specialization fields even before their UI exists, or report that limitation before import. Test real exported CSV fixtures and actual Archi ingestion before asserting CSV compatibility.

Dependencies: F03 folder mapping, F06 ID remapping; F07 for merging models containing supported visual content. Large plans must respect the current 5,000-command batch limit without splitting one user operation into partially committed edits; add a bounded atomic bulk path if needed.

**F10. Offline HTML reports and reusable model templates (M).**

Generate a downloadable report with model navigation, search, concept details and linked diagrams, using F02 rendering and F07 assets/references. Include an explicit content-selection step for documentation/properties. Keep output local by default. Add save-as-template/create-from-template using validated ID remapping and no inherited cloud project identity or source baseline.

Acceptance: reports open without a backend, navigation resolves correctly, imported text cannot become executable markup, and chosen omissions are respected. Template instances share no identity with their source and remain editable/exportable. Depends on F02, F06 and F07.

## Deferred work and boundaries

- Dynamic legends, model-wide property-key management and specialization editing follow F02/F03/F07. Preserve imported data first; add management UI once representation and round trips are dependable.
- Concept hints, minimap, presentation mode, Markdown preview and additional export formats are useful follow-ups after the editing milestones. Sanitize Markdown and keep plain source editable.
- Sketch/Canvas modes require separate schemas, tools and compatibility fixtures; adding them now would compete with core ArchiMate reliability.
- Desktop window management, OS integration, Eclipse preferences, Jasper/SQL report tooling and plugin installation are not direct web-product requirements. HTML reporting addresses the initial sharing need.
- Formal derivation, complete notation conformance and relationships whose endpoints are relationships require separate metamodel/specification review. Current `diagnostics` requires element endpoints; do not broaden it based solely on a user guide.
- Collaboration, billing and built-in chat remain excluded by PRODUCT.md. No new cloud requirement should be introduced for local editing, analysis or export.

## Delivery order and verification

1. **Safe-editing release:** F01, with its regression test first.
2. **Foundation release:** F02 and F03 as bounded changes, with persisted-data migration fixtures and compatibility updates.
3. **Modeling release:** F04, F05 and F06, preserving existing relationship/nesting tests.
4. **Analysis and interchange release:** F07, F08 and F09 in dependency order.
5. **Communication release:** F10, followed by deferred features according to actual model usage.

All mutations belong in canonical commands/shared services. Browser controls and MCP must not implement different validity rules. New schemas must handle existing stored models, source fingerprints, revision conflicts and undo history. Split the large `App.vue` along the browser/inspector/diagram boundaries as each feature touches it; a standalone rewrite is unnecessary.

For each implementation release run `npm run typecheck`, `npm test`, `npm run build`, and the relevant `npm run test:browser` scenarios. Add fixtures that expose the particular gap rather than tests that only mirror helper output. Run external Archi edit/export/re-import checks for affected adapters and record the actual Archi version and inspected results. Internal round trips and XSD validation alone cannot prove vendor compatibility.

Review validation: `npm test` passed 49 tests across five test files on 2026-12-09. The F01 command probe independently confirmed cross-view deletion. Browser tests and external Archi verification were not run for this documentation change. No application behavior was changed.

## Implementation update — 2026-12-09

The connector-routing implementation adds Automatic/Guided/Manual modes, obstacle-aware routing, manual segment/point editing, custom attachment points, worker cancellation, persisted geometry, undo, arrange controls and shared export/MCP rendering. F01 view-only connector removal is also implemented. See [Connector routing](connector-routing.md) for usage, verification and explicit remaining F05 work. Other feature packages in this plan remain planned; this update does not mark the entire roadmap complete.
