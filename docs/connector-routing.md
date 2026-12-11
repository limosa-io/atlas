# Connector routing

Select a connector to edit its routing in Properties:

- **Automatic** chooses an obstacle-avoiding route. Fix an endpoint to a side or named connection point when its attachment matters.
- **Guided** routes through ordered points you control. Drag a segment to add constraints, or add, reorder and edit points in Properties.
- **Manual** preserves your polyline. A red route and an explanation identify collisions instead of silently moving your points.

The toolbar’s **Auto layout options** includes an optional **Set all connections to Automatic routing** checkbox, on by default. It applies to every connection in the current view, setting Orthogonal line style and clearing manual bends and guided points while retaining endpoint attachments and label settings. Layout and routing are saved together and undone in one step. With the checkbox off, routing modes and line styles are preserved.

Selected connectors expose square segment handles and round bend/point handles. Dragging an automatic bend pins it and switches to Guided mode. Drag to move; hold Alt to bypass the 10-unit snap. Arrow keys move a focused handle (Shift for larger steps); Enter on a segment inserts a point; Delete removes a focused routing point; Escape cancels a drag. A completed drag is one undo operation. The numeric inspector provides a touch and keyboard alternative.

For a selected shape, expand **Connection points**, enable **Edit points on canvas**, and double-click its boundary to add a point. Drag a point around the boundary, or edit its side and proportional position in Properties. Points follow shape resizing. Removing an attached point explicitly detaches its connections to automatic attachments.

Reroute selected/view preserves guided points and manual paths. Reset to automatic deliberately removes pins. Label position supports a distance along the actual path and horizontal/vertical offsets. Arrange offers alignment, equal distribution, matching dimensions, stacking order and copying formatting.

Removing a connector from a view keeps its model relationship and other views intact. The separate model deletion action previews its cross-view impact.

## Engine and storage

`libavoid-js` 0.5.0 supplies obstacle-aware orthogonal/polyline routing, checkpoints and endpoint directions. Automatic and guided connectors are solved together using libavoid’s orthogonal visibility graph, path search and segment centering/nudging. The former per-edge dogleg shortcut is removed so routes participate in shared-path spacing. All movable endpoints sharing a component side receive separate attachment positions, including incoming and outgoing connectors to different components. Positions are sorted by the opposite component’s location, with stable connection-ID tie-breaking, a preferred 24-unit gap and 16-unit corner margins. Explicit side attachments stay on their chosen side but participate in spacing. Named ports and manual routes remain fixed and reserve space. Crowded or small sides compress the gap rather than resize the component. Pure orthogonal scenes do not build the expensive polyline visibility graph. Views above 200 connections disable crossing/shared-path penalties and unifying preprocessing while retaining obstacle avoidance and nudging. ELK remains the node-layout engine; routing follows layout.

Canonical JSON stores attachment intent, ordered points, optional container-relative frames, label position, and accepted geometry. Undo includes the edited intent and accepted path together. Browser computation runs in a worker with cancellation and a ten-second limit; MCP command batches use a server worker with a thirty-second limit and revision checks. Timeouts reject the edit and retain the prior model.

SVG/PNG and the MCP viewer use the accepted path. Archi XML exports relative bendpoint offsets; Exchange XML exports attachment positions and bendpoints. XML round trips preserve geometry but do not preserve this application's routing modes, named point definitions or frame metadata. Imported bends become manual routes. External Archi application interoperability remains to be verified; internal round trips and Exchange XSD validation are covered.

## Validation and remaining work

Unit coverage includes obstacles, pinned points, manual routes, parallel edges, self-loops, container movement/copying, port validation, view-only deletion, arrange commands and XML/SVG geometry. Browser coverage includes creation/reconnection, point editing, undo/reload, keyboard gestures and cancelled drags on desktop, with inspector editing on mobile.

`scripts/benchmark-routing.ts` writes `docs/routing-benchmark.json`. The refreshed orthogonal benchmark measured 60/344/3952 ms for initial routing, with zero conflicts. These are Node measurements on clear grid scenes (50/300/1000 nodes), not browser latency guarantees or dense-diagram performance claims. The current engine rebuilds the libavoid scene for routes requiring a solve. Container bodies are treated as permeable with protected headers unless the connection requests avoidance. Crossing minimization is heuristic, excludes manual paths and separately solved connection/container-policy dependencies, and is disabled above 200 connections. Automatic label collision avoidance and dense browser benchmarks remain follow-ups. Cancellation bounds slow solves without accepting partial geometry.

## Third-party component

libavoid-js is LGPL-2.1-or-later. The license is included at [licenses/libavoid-js-LGPL-2.1.txt](licenses/libavoid-js-LGPL-2.1.txt). The unmodified wrapper and build instructions are available from [Aksem/libavoid-js](https://github.com/Aksem/libavoid-js); upstream routing source is [adaptagrams/libavoid](https://github.com/mjwybrow/adaptagrams/tree/master/cola/libavoid). The exact npm version is locked in `package-lock.json`. The browser build emits the WASM as a separate asset. To replace/rebuild it, build the wrapper from source, replace `node_modules/libavoid-js` with that build, and run `npm run build`; deployments must retain the notices and corresponding source access.

Validation on 2026-12-09: 58 unit/backend tests passed. The desktop/mobile browser suite passed 30 scenarios with five intentional skips before a mobile test navigation fix; the corrected routing scenarios passed on both viewport projects, and desktop pointer/keyboard routing passed. Production web/server/MCP builds passed. Visual inspection covered desktop and mobile; the focused UI detector reported no anti-pattern failures (one advisory about the small route-handle corner radius).

Drag regression fix: elevated the route-handle layer above selected edge hit paths and separated preview geometry from the drag baseline. Browser regressions now perform complete multi-step mouse drags of segments, newly pinned points and automatic bends, including undo.

## Routing correction (2026-12-10)

Examples are routed in the worker before replacing and persisting the current model. Unsolved gallery previews now leave and enter perpendicular to their chosen sides; previews alone are not obstacle-validated. Existing saved examples can use **Reroute view** to replace their old geometry.

Regression tests cover the identity/access example from the reported screenshot, perpendicular endpoints, clearance, deterministic rerouting and distinct parallel paths. Desktop/mobile browser checks cover opening, saving and recovering its accepted routes. Manual points, guided checkpoints and explicit ports retain their existing contract. This change affects geometry, not ArchiMate relationship semantics.

Algorithm references: [libavoid routing parameters and options](https://www.adaptagrams.org/documentation/namespaceAvoid.html) and [Orthogonal Connector Routing](https://users.monash.edu/~mwybrow/papers/wybrow-gd-2009.pdf). These algorithms optimize route length, bends and spacing; they do not guarantee a globally crossing-free diagram.

Validation for this correction: 110 unit/backend tests, typecheck and production
web/server/MCP builds passed. Focused routing/example browser tests passed 10
scenarios with four intentional mobile gesture skips; desktop/mobile previews
were inspected. The full browser run passed 68 scenarios, skipped nine and failed
five interaction cases (connector picker visibility/placement and mobile Edit
view panel interception). These broader failures are not a clean-suite result.
Focused single-worker reruns passed four of those failed cases. The mobile
annotation scenario still fails because the Edit view panel intercepts its own
summary's click; that interaction remains outside this connector correction.

Attachment spacing regression coverage includes mixed incoming/outgoing connectors,
different destinations, fixed sides, reserved named ports, crowded sides, stable
ordering after connection-array changes, and desktop/mobile save/reload behavior.
The same attachment calculation is used by routing, diagram projection and export;
separately routed container-policy connections use the full attachment context.

Validation after shared-side attachment spacing: 112 unit/backend tests,
typecheck and web/server/MCP builds passed. Eight focused browser scenarios
passed with four intentional mobile gesture skips.

## Moving an attachment point

Select a connector to reveal round handles at its actual line endpoints. Drag a
handle to any component edge, or click/tap the handle and then the destination.
The preview snaps to the nearest boundary, leaves corner clearance and snaps near
the side centre. Properties also offers **Move connection points on canvas** to
close the mobile drawer while keeping the connector selected. Handles retain
screen-sized hit areas as the diagram zooms.

Releasing on empty canvas, pressing Escape or cancelling the pointer gesture
leaves the model unchanged. A successful move reuses a nearby named point or adds
one at the chosen position, then attaches the connector to it. Moving within the
same component preserves the opposite endpoint and relationship. Moving to a
different component uses the existing relationship validation and cross-view
reconnection rules. Point creation and reconnection are one undoable routed edit.
Inspector attachment selectors remain available for keyboard editing.

Endpoint interaction validation: 112 unit/backend tests, typecheck and production
web/server/MCP builds passed. Desktop/mobile endpoint tests cover drag placement,
touch tap placement, Escape, undo, opposite-end preservation and reload. Six
existing routing scenarios and the updated desktop reconnection/unsupported-drop
scenario passed; mouse-only mobile scenarios remain intentionally skipped. The
reconnection test now drops onto the component, rather than a hidden legacy
Vue Flow target handle.

## Straight connections after layout

Automatic attachments prefer facing sides whose usable edge spans overlap. Before
routing, the endpoint pair looks for a shared horizontal or vertical coordinate.
The search keeps corner margins, reserves neighbouring connector spacing and
checks shape clearance; it tries nearby free coordinates if the preferred line
is blocked. Each movable endpoint uses only half of the spare space beside a
neighbour, preventing independent alignments from consuming the same gap.

This changes attachment positions, not node positions. Named ports remain fixed;
one automatic endpoint may align to the other endpoint's named port when space
permits. Manual and guided routes retain their intent. If no shared clear
coordinate fits, the normal obstacle-aware router keeps the necessary bends.
Regression tests cover small offsets in both axes, unequal sizes after ELK layout,
parallel spacing, blocked paths, and fixed-port constraints.

Straight-route validation: 116 unit/backend tests, typecheck and production builds passed. Six desktop/mobile browser scenarios passed for straightening, shared-side spacing, endpoint movement and persistence. The 1,000-node Node grid benchmark completed with zero conflicts; dense browser timing remains unverified.

Relationship and annotation labels can be dragged independently of the connector
route. Focus a label and use arrow keys to move one model unit, or Shift+Arrow
for ten. Escape or pointer cancellation discards a drag. A completed move is one
undoable edit, stored on that connection occurrence as an along-route anchor and
X/Y offsets. In the connector inspector, **Label position** shows Manual or
Automatic; **Reset label to automatic** removes the override and restores shared
collision-aware placement. Numeric controls remain available. Local recovery,
canonical JSON and SVG/PNG rendering retain the position. This presentation
change does not change relationship semantics or establish vendor interoperability.

Typing in **Relationship label** immediately previews the text on every visible
occurrence of that relationship, including clearing the label. Leaving the input
commits the rename as one undoable command; preview keystrokes do not reroute the
model or add history entries.

Reattaching a connection endpoint to another component occurrence resets that
connection to Automatic routing and removes guided/manual routing points and
stale accepted geometry. The line style, label position and opposite attachment
are retained. Relationship reconnection applies this reset to affected occurrences
across views. Moving an attachment on the same component retains its routing
mode. Undo restores the previous endpoint and routing together.

### Crossing display

Visible connectors use a curved bridge and a transparent underpass gap at interior crossings.
The earlier connection in view order receives the gap; the later connection
curves over it. The bridge is six model units high, with an eight-unit gap radius
so dashed strokes also remain distinguishable. This shared display treatment is used in both editors and
SVG/PNG exports. It leaves saved routes, exchange data and relationship semantics
unchanged. Parallel overlaps and crossings within 10 model units of segment
ends are left intact to preserve corners, endpoint markers and junctions.
Gaps are hidden on a connector during its route-handle preview and recomputed
from accepted geometry after editing. This is a readability convention, not a
new ArchiMate relationship or a conformance claim.

## Marker clearance at bends

Automatic and guided routing uses a 32-model-unit shape buffer. This reserves
space for the largest endpoint marker at the selected stroke width (12 × 2.5 =
30 units), with a visible tail before the line turns. The shared router applies
this to every side, including fixed ports, so web, embedded editing and exports
use the same saved geometry. The wider buffer also moves obstacle detours farther
from boxes; tightly packed shapes or guided points can require more space.
Manual paths and existing saved routes are preserved. Use **Reroute selected** or
**Reroute view** to update existing automatic/guided geometry.

### Conflicted routes after moving elements

Red connectors indicate relaxed routing constraints, not deleted relationships.
When the preferred route fails, the router computes fresh best-effort geometry:
it first drops the marker/shape clearance buffer while retaining routing points,
then bypasses points inside shapes, and finally drops remaining checkpoints,
relaxes endpoint directions and ignores unrelated shapes covering an endpoint.
If no obstacle-free route exists, it ranks a bounded set of orthogonal detours
by the number of shapes crossed, then length and bend count. Endpoints remain
attached throughout; old bends are not used as the failed-solve fallback.

Manual routes that conflict use the same fallback. Original mode, attachments
and routing points remain saved, so future rerouting retries the original
preferences. The inspector explains the compromise and the connector remains
red until those preferences can be met. Best-effort routes may cross shapes,
crowd markers, bypass points or change the requested line style to orthogonal.
The fallback uses at most three additional solver attempts per conflicted
connection; it does not promise a globally optimal route.

Shared projection and export also refresh endpoints for conflicts recovered
from older files. Use **Reroute view** to replace their old geometry with the new
fallback. **Reset to automatic** explicitly clears the saved routing points.
