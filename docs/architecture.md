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

- **Core:** schemas, command validation/execution, diagnostics, analysis, nesting, geometry and history. `model.ts` and `commands.ts` retain stable exports; their implementations are split into focused modules. Core has no UI, storage or transport dependencies. The pinned relationship matrix remains data with its original provenance.
- **Adapters:** `index.ts` owns conversion orchestration and compatibility checks. Exchange and Archi modules own their respective XML mappings. Archive handling enforces extraction limits; source handling owns the fingerprint used for unchanged-source exports. Do not duplicate format rules in workers or handlers.
- **Processing:** typed requests and corresponding results for import, export, ZIP, analysis, layout and routing. Runtime adapters supply layout/router initialization and existing import-validation wording. Browser and Node workers retain their distinct deployment, timeout and scheduling policies.
- **Diagram:** common saved-node/edge projection, anchors, notation, label placement and SVG generation. Web interaction flags and previews are added by `useDiagramRendering`; the MCP host retains its smaller editing surface. PNG conversion and downloads need browser APIs and stay in the web app.
- **Web editor:** the Pinia store owns the model, active view, selection, edit queue and undo/redo. Local storage, HTTP and cloud synchronization have separate modules. Feature composables own canvas edits, connections/picker positioning, nesting, clipboard, keyboard handling, file operations and workspace requests. Components own navigator filters, property editing, canvas rendering and dialogs.
- **API:** handlers enforce session/CSRF or OAuth grant authorization and retain their wire contracts. The project service prepares mutations; the repository atomically saves a prepared snapshot with expected-revision checking, assets, version history and mutation metadata. Grant persistence is separate from MCP tool registration.

## State and asynchronous work

A successful local edit and its accepted routed geometry form one history entry. Failed or cancelled routing leaves the saved model intact. Replacing a model invalidates pending edits and clears history. Generation checks prevent stale routing from being committed.

Local writes are serialized; recovery and project snapshots retain their existing IndexedDB representation. Cloud saves remain debounced and revision checked. A workspace epoch additionally prevents late responses from a previously opened project from affecting the active workspace, including when both copies share a model ID. Conflicts preserve local changes and allow reload or save-as-copy.

Worker clients correlate requests and clean up timers on success, failure and cancellation. Routing uses a separately terminable worker. Store disposal stops cloud timers and polling, terminates workers and closes local storage after queued persistence completes.

## Dependency and compatibility rules

Shared packages must not import application modules. Core does not depend on adapters, processing or diagram code. Use direct imports from focused modules within a package to avoid introducing implementation cycles through compatibility facades. Add abstractions only for repeated behavior or a concrete runtime boundary; no service container or generic repository framework is needed.

REST routes, MCP tools, serialized models, database schema and browser storage schema are unchanged. Existing differences between the embedded and desktop rendering policies are intentional compatibility boundaries. Authentication and deployment configuration remain unchanged.

## Verification

Run `npm run typecheck`, `npm test`, `npm run build`, then `npm run test:browser`. The MCP browser test consumes the built single-file app, so build it before running browser tests. Playwright covers desktop and mobile against port 5183; confirm any reused preview serves this checkout.

Regression tests cover processing parity, worker lifecycle, projection, edit/routing atomicity, recovery and stale cloud/project writes. Existing fixture tests cover format conversions, source passthrough, ZIP limits and independent XSD validation. These checks do not establish third-party ArchiMate conformance, live identity-provider behavior or production deployment health.

Connector drags dropped on an element body use automatic attachment for that
endpoint. Explicit handle drops retain their side or port attachment. Reconnecting
an endpoint onto a box preserves the opposite endpoint's attachment.
