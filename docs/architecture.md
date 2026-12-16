# Architecture

Limosa Atlas uses one canonical model and command language across a local-first web editor, an embedded MCP editor and a Fastify API. Runtime-specific I/O stays in the applications; shared packages implement model behavior and rendering.

```mermaid
flowchart TD
  Web[Web editor] --> Diagram[Diagram projection and rendering]
  MCPApp[MCP editor] --> Diagram
  Web --> BrowserWorkers[Browser worker adapters]
  API[REST and MCP handlers] --> Projects[Project service]
  Projects --> Repository[SQLite repository]
  Projects --> NodeWorkers[Node worker adapter]
  BrowserWorkers --> Processing[Shared processing operations]
  NodeWorkers --> Processing
  Processing --> Adapters[Exchange and Archi adapters]
  Processing --> Core[Core model and commands]
  Adapters --> Core
  Diagram --> Core
```

## Ownership

- **Core:** schemas, command validation/execution, diagnostics, analysis, nesting, geometry and history. `model.ts` and `commands.ts` retain stable exports; their implementations are split into focused modules. Core has no UI, storage or transport dependencies. The clipboard computes the copy scope for both menu availability and command generation. A paste target translates root occurrences and absolute routing coordinates together. Nested coordinates and frame-relative pins stay local. The pinned relationship matrix remains data with its original provenance.
- **Adapters:** `index.ts` owns conversion orchestration and compatibility checks. Exchange and Archi modules own their respective XML mappings. Archive handling enforces extraction limits; source handling owns the fingerprint used for unchanged-source exports. Do not duplicate format rules in workers or handlers.
- **Processing:** typed requests and corresponding results for import, export, ZIP, analysis, layout and routing. Runtime adapters supply layout/router initialization and existing import-validation wording. Browser and Node workers retain their distinct deployment, timeout and scheduling policies.
- **Diagram:** common saved-node/edge projection, anchors, notation, label placement and SVG generation. Web interaction flags and previews are added by `useDiagramRendering`; the MCP host retains its smaller editing surface. The diagram package also computes the slide layout for preview and export. The web app measures title text, rasterizes the picture and loads the PowerPoint writer on demand. The setDiagramTheme command changes only the view setting and skips browser routing.
- **Web editor:** the Pinia store owns the model, active view, selection, edit queue and undo/redo. The canvas, keyboard, menus and inspector share the same node and edge IDs. The first selected edge drives connection inspection. Local storage, HTTP and cloud synchronization have separate modules. Feature composables own canvas edits, connections/picker positioning, nesting, clipboard, keyboard handling, file operations and workspace requests. Components own navigator filters, property editing, canvas rendering and dialogs.
- **API:** handlers enforce session/CSRF or OAuth grant authorization and retain their wire contracts. The project service prepares mutations; the repository atomically saves a prepared snapshot with expected-revision checking, assets, version history and mutation metadata. All queries use better-sqlite3 directly. Versioned SQL migrations define the schema. Grant persistence is separate from MCP tool registration.

### Editing and processing boundaries

The web and embedded editors use the same commands to add occurrences and
connect them. The language registry supplies initial sizes. Without an explicit
position, both editors use the same collision-aware placement algorithm.
Directional creation and sequence lifelines keep their own placement rules.
Each diagram projection shares one set of resolved paths between labels,
crossings, anchors and visible edges. The cache lasts only for that projection.

The processing dispatcher loads import review on demand. The review module
coordinates format adapters and archive inspection for browser and server
workers. The project service prepares the routed candidate for MCP diagram
previews and writes. The tool handler checks the grant, handles revision
conflicts and returns the presentation snapshot.

## State and asynchronous work

The web editor mounts after local recovery or initial sample routing. Session lookup starts after mounting so a slow server cannot delay local editing. Recovery, edits, undo and redo run on one queue. Geometry field updates read the most recently accepted occurrence when their turn starts, preserving earlier changes to other dimensions. The editor applies each command batch once, routes the resulting draft, checks the returned model against its schema and commits it as one history entry. Failed or cancelled routing leaves the saved model intact. Replacing a model invalidates pending edits and clears history. Generation checks prevent stale routing from being committed.

Local writes are serialized; recovery and project snapshots retain their existing IndexedDB representation. When signed in, starting a new model, accepting an import or opening an example copy creates a cloud project. Recovery and local copies never trigger an upload. Subsequent cloud saves are debounced and revision checked. Project switches flush pending edits. The design library loads visible previews from authorized project snapshots and uses the shared SVG renderer. Exporting a library model leaves the active workspace intact. A workspace epoch additionally prevents late responses from a previously opened project from affecting the active workspace, including when both copies share a model ID. Conflicts preserve local changes and allow reload or save-as-copy.

Signed-in editors subscribe to `GET /api/projects/:id/events` for the active cloud project. The API checks ownership on entry and rechecks sessions before broadcasting. Server-sent events carry the revision, other browser connection count and remaining time for recent MCP activity. Authorized project reads and writes through MCP count as activity for 30 seconds. Presence is local to one API process and covers the project across all views.

Committed writes trigger an immediate notification. A 15-second heartbeat checks SQLite for missed changes. The browser fetches newer snapshots through the existing project endpoint, defers refresh during edits and preserves the active view and surviving selections. Accepting a replacement resets undo history. Concurrent local changes use the existing conflict flow. If streaming fails, the editor retries the stream and checks for changes every ten seconds. Local projects never subscribe.

Worker clients correlate requests and clean up timers on success, failure and cancellation. Routing uses a separately terminable worker. Store disposal closes the event stream and stops cloud timers, terminates workers and closes local storage after queued persistence completes.

## Dependency and compatibility rules

Shared packages must not import application modules. Core does not depend on adapters, processing or diagram code. Use direct imports from focused modules within a package to avoid introducing implementation cycles through compatibility facades. Add abstractions only for repeated behavior or a concrete runtime boundary; no service container or generic repository framework is needed.

REST project routes, serialized models and browser storage retain their existing formats. OAuth database additions are described below. MCP extensions are described below and in docs/mcp.md. Existing differences between the embedded and desktop rendering policies are intentional compatibility boundaries. Authentication and deployment configuration remain unchanged.

## Verification

Run `npm run typecheck`, `npm test`, `npm run build`, then `npm run test:browser`. The MCP browser test consumes the built single-file app, so build it before running browser tests. Playwright covers desktop and mobile against port 5183; confirm any reused preview serves this checkout.

Regression tests cover processing parity, worker lifecycle, projection, edit/routing atomicity, recovery and stale cloud/project writes. Existing fixture tests cover format conversions, source passthrough, ZIP limits and independent XSD validation. Tests pass generated XML directly to the validator and leave tracked fixtures unchanged. These checks do not establish third-party ArchiMate conformance, live identity-provider behavior or production deployment health.

Each directional + button opens Create and connect on click, tap or keyboard
activation. Moving 5 CSS pixels with a mouse or pen, or 9 with touch, starts a
connector from that side. The button keeps pointer capture while the controls
are hidden. Cancelling the gesture clears the preview without editing the model.
On touch screens, selecting a box pans the canvas just enough to expose its
controls when they fit at the current zoom.

Container figures use the same bounds as their connection handles. During
creation and reconnection, a drag up to 10 screen pixels outside a nested
element can snap to its outline within the parent. The nearer border wins
when the parent and child outlines are close together.

Connector drags dropped on an element body use automatic attachment for that
endpoint. Explicit handle drops retain their side or port attachment. Reconnecting
an endpoint onto a box preserves the opposite endpoint's attachment.

New connectors are saved immediately as Association relationships. The type
picker changes that existing relationship. Clicking outside the picker, pressing
Escape or closing it keeps Association. Reversing direction updates the saved
endpoints. In the inspector, reversing a supported relationship swaps its
occurrences across all views in one edit. Attachments follow their endpoints,
route points reverse order and label positions are measured from the new source.
Undoing a type choice restores Association. Undoing creation
removes the connector.

Resize controls appear on hover without changing selection. Selected nodes
keep their controls when the pointer leaves, and touch users can tap to select.
Corner grips have zoom-aware
hit areas (larger on touch devices); edge strips provide directional cursors and
hover feedback while side-center connection handles remain accessible. During a
drag, the figure and size readout use temporary dimensions. On release, the
readout disappears and the figure keeps its preview size until routing finishes.
The committed model then supplies the dimensions, including the original size
if routing failed or was cancelled. Port editing hides resize
controls to avoid competing drag targets.

Selected canvas boxes move by one model unit with an arrow key, or ten with
Shift+Arrow. The editor captures arrow movement before Vue Flow's node handler
so moves use canonical commands, routing, undo and local persistence. Inputs,
dialogs and context menus retain their own keyboard behavior.

Frontend loading: file and workspace dialogs are async Vue components, fetched
when the modal host first opens. Shared processing dynamically imports format
adapters for import/export/ZIP and XSD schemas only for exchange validation.
Analysis and layout therefore do not fetch those format-specific chunks. Vite
retains its default production tree shaking; workers remain created on demand.
The measured processing worker entry fell from 404 kB to 199 kB (uncompressed).
These bundle measurements do not establish loading-time or Core Web Vitals gains
on real devices; the first use of a deferred feature incurs its chunk fetch.

Local file I/O lives in `apps/web/src/local-files.ts`. Import uses a native open
picker when available, otherwise the existing file input. Export selects a save
location before starting worker conversion or PNG rendering, preserving transient
user activation. Conversion finishes before opening a writable stream; success
requires closing the stream. Failed writes attempt to abort the stream and surface
the original error. Picker cancellation does not trigger a download or dismiss the
export dialog. Each export selects its destination explicitly; file handles are
not retained, and local recovery continues to use IndexedDB.

Connector routing solves automatic and guided paths together in the shared core
router, using orthogonal-only visibility graphs unless polyline paths are present.
Example opening awaits worker routing before replacing the workspace. Large
views (over 200 connections) omit libavoid’s crossing penalties and unifying
preprocessing. A bounded pass over the solved view tests alternative automatic
attachments and orthogonal paths to reduce crossings before returning geometry
to the preview or saved view. See `connector-routing.md` for limits and timings.

Boundary attachment allocation is shared core geometry. All movable endpoints on
each component side are ordered by the opposite component and spaced together,
including explicit-side endpoints. Named ports and manual routes reserve their
positions. Routing sub-scenes retain the full view's attachment context so saved
paths and diagram handles agree.

`EndpointControls` renders screen-sized attachment handles at accepted route
endpoints and emits a boundary location after drag or click/tap placement. It
keeps previews local and cancels without mutation. The web connection composable
uses canonical occurrence/connection commands and relationship reconnection;
new port creation follows reconnection's view snapshots in the same history entry
so those snapshots cannot overwrite the port. The opposite attachment is retained.

Automatic endpoint geometry includes a pair-alignment step after side spacing.
Facing sides with overlapping usable spans can share a coordinate for a straight
horizontal or vertical route. The step respects neighbouring attachments, fixed
ports, container policy and obstacle clearance; manual/guided geometry is excluded.
It is shared by routing, projection and export and does not change layout positions.

Agent diagram editing: `packages/core/src/agent-diagram.ts` defines the versioned
additive patch and compiles it into canonical commands. It owns partial-update
preservation and focused diagram projections. `apps/api/src/mcp-modeling.ts`
registers guidance/schema resources and inspection/editing tools, authorizes each
project access, runs optional layout/routing in the Node worker and commits with
the repository's revision check. The Node runtime supplies ELK for layout.
Dry runs use the same commands and processing without saving. Existing command
and model formats remain supported; MCP search now returns bounded summaries
and pagination metadata, and project responses add explicit write permission.

The web Connect tool shows persistent source/target instructions above the canvas.
The chosen source is outlined and named in the second step; eligible elements
have a crosshair and hover outline. Node dragging is disabled while choosing
endpoints. Change source restarts selection; Cancel, Escape or toggling Connect
off exits without creating a relationship. Context-menu “Connect from here”
enters the same target step. Relationship creation and the type picker retain
the existing canonical command path.

While the relationship picker is open, its highlighted connector uses the saved
connection's accepted route and attachment handles. Hovering a type changes only
notation. Dismissing the picker keeps that geometry; choosing a type preserves
the existing connection rather than replacing it with fresh routing intent.
Before the creation command finishes routing, no fallback preview route is drawn.


OAuth login continuation is separate from project consent. The client request is
validated before redirecting to the editor. Public consent metadata reveals the
client name and scopes; project lists require a session. The login screen always
lets the user choose an account or cancel, and all dismissal paths use the
server-validated denial endpoint. Provider and email token payloads retain only
an editor-local return location, validated by `login-return.ts`.

Migration 0002 adds client grant metadata and hashed rotating refresh tokens.
Existing client records remain intact. Refresh rotation and replay revocation run
in a SQLite transaction; the grant is the shared revocation boundary for access
and refresh tokens. Scope changes require fresh consent. Migration files are
applied in order on startup and by the migration command.

Current-view PNG and SVG exports share the diagram package's SVG renderer.
The Export dialog also copies PNG as an image and SVG as plain-text markup.
PNG clipboard writes start in the click handler with a promised Blob to preserve
user activation during decoding. Clipboard failures leave download available and
show an actionable error. These actions run locally without login. PNG output
uses up to 2x resolution, capped at 8192 pixels on its longest side.

Text edits grow affected occurrence boxes through canonical commands, before
routing and within the same undo entry. Wrapping and font size use shared core
metrics also consumed by the SVG renderer. Existing width and height are retained
when sufficient; narrow boxes widen to reserve notation/caption space, then grow
vertically for wrapped names. Element renames fit occurrences in every view;
notes and text boxes fit on label edits. Manual geometry changes override fitting
until the next changed label. Imports, view snapshots, images and junctions are
not automatically fitted. Metrics are deterministic estimates, not browser font
measurements; font substitution can still affect exact glyph bounds.

Web appearance is a browser-local preference (`atlas-theme` in localStorage).
The header switches between light and dark. Without a saved choice, the editor
follows the system color scheme, including changes while open. Storage failures
leave the switch usable for the current session. Theme tokens cover the editor,
dialogs and canvas chrome; model fills, text styles and exported artifacts are
independent of this preference. The embedded MCP app retains its host surface.

Guided modeling uses shared `modeling.ts` command planners and bounded dependency
traversal. New connected concepts and reused occurrences are validated as one
atomic batch. `viewpoints.ts` owns editorial profiles and starting-pattern command
planning; `modeling-help.ts` owns diagnostic locations, explanations and validated
repair choices. Browser components own transient forms and exploration selection.
Explorer maps are temporary projections; saving one creates a normal view with
new occurrence IDs and existing model concept IDs. No persistent schema or API
wire-format changes are required. Existing command/MCP callers use the same
validator and can apply the generated command batches.


Create-and-connect starting choices live in `connection-defaults.ts`; they are
editorial preferences filtered through `permittedRelationships`, not new validity
rules. `ConceptIcon` consumes the existing concept glyph registry, while
`RelationshipPreview` consumes `edgeNotation` for the same line/marker choices as
the diagram. Form drafts preserve user-entered names and valid explicit
relationship choices across type and direction changes.

Failed connector solves use `core/routing-fallback.ts` for bounded best-effort
routing. It relaxes clearance, checkpoints and endpoint directions in stages,
then ranks orthogonal paths permitting unavoidable shape crossings. Saved route
intent remains intact; resolved geometry and an explanatory conflict message are
committed through the same command/history path as strict routes. Future solves
retry the original intent.

GitHub login uses the existing provider state, PKCE, linking and session flow.
`github-auth.ts` reads the authenticated GitHub user and verified primary email
from fixed API endpoints; numeric user IDs provide stable provider subjects.
Access tokens remain transient and are never saved. Google/Microsoft retain
OIDC ID-token verification. Production credentials are runtime-only; explicit
release configuration transfer is documented in `production-setup.md`.

Email delivery is runtime I/O in `apps/api/src/mail.ts`, using Scaleway
Transactional Email REST with a dedicated project-scoped secret. Auth owns token
creation/expiry and deletes failed-send tokens. Provider bodies and credentials
are not included in delivery errors. No SMTP transport or dependency remains.

The production web worker marks the dynamic adapter module as non-tree-shakeable.
Without this boundary the bundler specialized `exportFile` to the static Archi ZIP
call and removed Exchange export, despite dynamic worker calls still requesting
it. A browser smoke test runs against the built Docker image before publication,
covering Exchange export and XSD-validated import, with native pickers disabled
for headless download testing. This is a build-preservation fix, not a change to
modeling semantics or exchange mappings.

## Project schema 3

The project envelope retains the public TypeScript name `Model`. The unqualified graph belongs to the project’s primary model. Explicit model descriptors and `modelId` assign objects in multi-model packages. Document models use their own ID scope. A model can contain zero views. The web editor uses an empty display view in this case without adding it to the saved graph.

`projectIndex` builds object, model, incidence and reverse-reference maps in memory. An additional relationship endpoint has a role and target. A property can hold JSON, including localized records, ordered lists and object references written as `{"$ref":"element-id"}`. Explicit project links can also target a document fragment or external URI. Extensions use qualified keys. Provenance records pair a document and format with an external identifier. Some vendor importers use source IDs for many internal graph IDs.

Atlas requires project version 3 across Editor JSON, Atlas ZIPs, local storage, cloud storage and MCP. `readProject` validates a detached copy and checks graph structure. Unsupported projects are excluded from project lists and automatic recovery. IndexedDB saves the project and active recovery snapshot in one transaction. SQLite checks the expected revision inside its write transaction.

See [format authoring](format-plugins.md) for registry boundaries and [compatibility](compatibility.md) for supported directions.

## Reference diagrams and import review

The processing worker distinguishes editable imports, package inventories,
LeanIX mapping reviews and reference attachments. The browser retains the File
during review. A selected Bizzdesign model ID or reviewed workbook mapping
starts another worker conversion. Sparx XML and the query-only SQLite WASM
reader share one table converter. The browser supplies the WASM URL and layout
engine. Adapters return provenance, diagnostics and the canonical model.
Only accepting a preview starts a project. Optional reference documents and migration reports travel with the
existing JSON model. Commands maintain element and view links through deletion
and undo. XML source fingerprints exclude these separate fields. The browser
loads BPMN rendering and SVG sanitization on demand. See the [migration format
and limits](bizzdesign.md).

## Process and decision editing

BPMN and DMN documents share a Vue Flow viewport and an SVG renderer. The reference
preview and BPMN image export reuse that renderer. Core indexes semantic document parts separately from presentation parts. An edit changes a private ordered tree of canonical parts. The same operations work without a DOM or XML parser.
Language definitions provide palette types, default sizes and connection rules.
The web application loads DocumentEditor for both formats. DmnLogic edits
the selected decision without unmounting the graph. The useDocument composable
projects the latest structured revision, applies geometry and routing together and
commits one putReference command per gesture. Selection and clipboard state
stay local to the editor.
The Atlas shell supplies the palette, inspector, shortcuts, view actions and
file dialogs. ArchiMate, BPMN and DMN use QuickConnectArrows, connectedPosition,
RouteControls, EndpointControls and RoutingInspector. The core document routing module
projects the visible plane into a temporary View for layout and routing.
This projection creates no ArchiMate concepts. Imported DI edges keep their
paths until edited or rerouted. The optional bpmnRoutes and dmnRoutes maps store Atlas
routing settings by diagram edge ID, including any fixed attachment slots.

The BPMN editor and reference viewer apply a display palette to uncoloured
shapes. The palette is absent from exported XML. Automatic and guided BPMN
routes use temporary ports at gateway tips in both previews and committed
solves. Explicit sides take priority. Remaining branches use the closest
available directions, with ordinary boundary slots for overflow or blocked
tips. The solver drops temporary ports before saving routing intent so a
later move can choose another direction.

Each gesture enters the project edit queue. It loads the latest reference,
applies a document edit and returns one putReference command. Geometry edits
send the current plane to the routing worker and update the affected waypoints
before committing the snapshot. The store discards stale results. Document-only edits skip routing
the project's ArchiMate views. Undo, redo, project
recovery and remote replacements use the saved structured content.
The local snapshot stores the active BPMN document ID separately from the last
ArchiMate view ID.

BPMN and DMN documents require an ordered tree in `content`, including namespace information, attributes, text, comments and unknown children. The adapter compares content with a fresh parse of the original before returning original bytes. A changed document is serialized and parsed again. Expressions are language-tagged text. Atlas does not evaluate FEEL.

## Modeling languages and mixed projects

The registry in `packages/core/src/languages.ts` supplies family palettes,
default sizes, property fields and connection choices. UML and generic objects
use qualified type names and the canonical element, relationship and occurrence
commands. The shared SVG projection renders class compartments in the browser,
thumbnails and exports. Sequence views assign ordered message heights during
edits. The regular routing projection respects these heights.

BPMN and DMN documents share the existing active-document recovery slot.
A saved revision uses putReference.
The original remains in data. XML IDs are scoped to a document. Process to
decision links are stored on the process document. MCP summaries and search
return document IDs and links without returning the content bytes.
Dependency analysis indexes element occurrences by view and follows directed
relationships. It lists linked documents and task-to-decision references
separately so these links do not affect semantic reachability.
The MCP export_model tool supports documentId for BPMN and DMN. For UML XMI
and experimental native exports, review warnings before setting acknowledgeLoss.
Native exports from a cloud project require its retained source for updates
and original downloads. Local-only sources remain on the importing device.

Browser and API workers share the native reader, graph projections and writer.
The writer indexes package identifiers before editing and checks references
again after replacing selected model fragments. Large original packages are
stored locally in atlas-native-sources, independently of project history.
The mapping and source fingerprint remain on the model. Project archive v3
stores the editable tree separately from original bytes and enforces the existing archive limits.
