# Connector routing

Select a connector to edit its routing in Properties:

- **Automatic** chooses an obstacle-avoiding route. Fix an endpoint to a side or named connection point when its attachment matters.
- **Guided** routes through ordered points you control. Drag a segment to add constraints, or add, reorder and edit points in Properties.
- **Manual** preserves your polyline. A red route and an explanation identify collisions instead of silently moving your points.

Selected connectors expose square segment handles and round bend/point handles. Dragging an automatic bend pins it and switches to Guided mode. Drag to move; hold Alt to bypass the 10-unit snap. Arrow keys move a focused handle (Shift for larger steps); Enter on a segment inserts a point; Delete removes a focused routing point; Escape cancels a drag. A completed drag is one undo operation. The numeric inspector provides a touch and keyboard alternative.

For a selected shape, expand **Connection points**, enable **Edit points on canvas**, and double-click its boundary to add a point. Drag a point around the boundary, or edit its side and proportional position in Properties. Points follow shape resizing. Removing an attached point explicitly detaches its connections to automatic attachments.

Reroute selected/view preserves guided points and manual paths. Reset to automatic deliberately removes pins. Label position supports a distance along the actual path and horizontal/vertical offsets. Arrange offers alignment, equal distribution, matching dimensions, stacking order and copying formatting.

Removing a connector from a view keeps its model relationship and other views intact. The separate model deletion action previews its cross-view impact.

## Engine and storage

`libavoid-js` 0.5.0 supplies obstacle-aware orthogonal/polyline routing, checkpoints and endpoint directions. Clear orthogonal doglegs use a validated fast path with spatial obstacle queries. Existing valid paths are reused to reduce visual movement. ELK remains the node-layout engine; routing follows layout.

Canonical JSON stores attachment intent, ordered points, optional container-relative frames, label position, and accepted geometry. Undo includes the edited intent and accepted path together. Browser computation runs in a worker with cancellation and a ten-second limit; MCP command batches use a server worker with a thirty-second limit and revision checks. Timeouts reject the edit and retain the prior model.

SVG/PNG and the MCP viewer use the accepted path. Archi XML exports relative bendpoint offsets; Exchange XML exports attachment positions and bendpoints. XML round trips preserve geometry but do not preserve this application's routing modes, named point definitions or frame metadata. Imported bends become manual routes. External Archi application interoperability remains to be verified; internal round trips and Exchange XSD validation are covered.

## Validation and remaining work

Unit coverage includes obstacles, pinned points, manual routes, parallel edges, self-loops, container movement/copying, port validation, view-only deletion, arrange commands and XML/SVG geometry. Browser coverage includes creation/reconnection, point editing, undo/reload, keyboard gestures and cancelled drags on desktop, with inspector editing on mobile.

`scripts/benchmark-routing.ts` writes `docs/routing-benchmark.json`. These are Node measurements on clear grid scenes (50/300/1000 nodes), not browser latency guarantees or dense-diagram performance claims. The current engine rebuilds the libavoid scene for routes requiring a solve. Container bodies are treated as permeable with protected headers; per-connection container boundary policy, automatic label collision avoidance, crossing minimization across all routes, and dense browser benchmarks remain follow-ups. Cancellation bounds slow solves without accepting partial geometry.

## Third-party component

libavoid-js is LGPL-2.1-or-later. The license is included at [licenses/libavoid-js-LGPL-2.1.txt](licenses/libavoid-js-LGPL-2.1.txt). The unmodified wrapper and build instructions are available from [Aksem/libavoid-js](https://github.com/Aksem/libavoid-js); upstream routing source is [adaptagrams/libavoid](https://github.com/mjwybrow/adaptagrams/tree/master/cola/libavoid). The exact npm version is locked in `package-lock.json`. The browser build emits the WASM as a separate asset. To replace/rebuild it, build the wrapper from source, replace `node_modules/libavoid-js` with that build, and run `npm run build`; deployments must retain the notices and corresponding source access.

Validation on 2026-12-09: 58 unit/backend tests passed. The desktop/mobile browser suite passed 30 scenarios with five intentional skips before a mobile test navigation fix; the corrected routing scenarios passed on both viewport projects, and desktop pointer/keyboard routing passed. Production web/server/MCP builds passed. Visual inspection covered desktop and mobile; the focused UI detector reported no anti-pattern failures (one advisory about the small route-handle corner radius).

Drag regression fix: elevated the route-handle layer above selected edge hit paths and separated preview geometry from the drag baseline. Browser regressions now perform complete multi-step mouse drags of segments, newly pinned points and automatic bends, including undo.
