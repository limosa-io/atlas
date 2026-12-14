# Connector routing

Select a connector to edit its routing in Properties:

- **Automatic** chooses an obstacle-avoiding route. Fix an endpoint to a side or named connection point when its attachment matters.
- **Guided** routes through ordered points you control. Drag a segment to add constraints, or add, reorder and edit points in Properties.
- **Manual** preserves your polyline. A red route and an explanation identify collisions instead of silently moving your points.

**Reroute selected** affects the selected connection. **Reroute view**, next to **Auto layout**, affects every connection in the current view without moving elements. On small screens, open the project menu to find both actions. Both set source and target attachments to Automatic, clear manual bends and guided points, and keep the line style. Named ports remain available on the shapes.

**Auto layout options** and **Preview layout** share the automatic routing setting, on by default. It resets both attachments and uses automatic orthogonal routing throughout the view, even when only selected objects move. Turn the setting off to leave attachment choices, routing modes, styles and points unchanged.

In **Auto layout options** or the selected connection’s properties, select **Keep manual bends and guided points** to retain those points and their routing modes and styles while letting the router choose both ends. This checkbox applies to rerouting and automatic layout until you uncheck it or reload the editor. It starts unchecked. Label settings stay in place. Undo restores the previous routing and any layout changes in one step.

Selected connectors expose square segment handles and round bend/point handles. Dragging an automatic bend pins it and switches to Guided mode. Drag to move; hold Alt to bypass the 10-unit snap. Arrow keys move a focused handle (Shift for larger steps); Enter on a segment inserts a point; Delete removes a focused routing point; Escape cancels a drag. A completed drag is one undo operation. The numeric inspector provides a touch and keyboard alternative.

For a selected shape, expand **Connection points**, enable **Edit points on canvas**, and double-click its boundary to add a point. Drag a point around the boundary, or edit its side and proportional position in Properties. Points follow shape resizing. Removing an attached point explicitly detaches its connections to automatic attachments.

**Reset to automatic** always removes routing points. Label position supports a distance along the actual path and horizontal/vertical offsets. Arrange offers alignment, equal distribution, matching dimensions, stacking order and copying formatting.

Removing a connector from a view keeps its model relationship and other views intact. The separate model deletion action previews its cross-view impact.

## Choosing a target point

Drag from a boundary dot or an arrow button, or use **Connect** and select a source.
Choose where the new line meets the target in one of three ways.

- Choose the interior to let the router choose the side and position.
- Aim near the middle of an edge. A square marks the snap. The line stays on that side and can shift along it to make room for other lines.
- Choose another spot on the outline. A round marker shows the precise point. The editor reuses a nearby connection point or saves a new one on this occurrence when you finish. Undo removes the line and any point created with it.

The outline responds within 10 screen pixels, with a smaller band inside small boxes so the interior remains available. Midpoints snap within 8 screen pixels and release at 11 to prevent flicker.

## Live routing

When you drag an endpoint, the highlighted box and attachment dot follow the pointer.
Near a corner, the current side stays selected until another side is clearly closer.
The preview worker finishes one solve at a time and keeps only the newest waiting
position. The canvas discards superseded results. On a busy diagram, the last
finished route can remain visible briefly while the pointer moves along the box.
Dragging a segment or bend keeps the validated path visible through release.

For facing automatic attachments, the router looks for the nearest clear straight
lane within both sides’ spacing limits, even when the center line is blocked.
The search allows 32 units for marker clearance and respects fixed ports. A solve
indexes incident connectors by node and reuses their attachment positions during
validation. Changes to the view start a new solve with fresh positions.

After crossing reduction, automatic orthogonal connectors between the same
two facing sides share a set of horizontal or vertical positions. This works
in either direction, including when another connection occupies part of one
side. The router tries a 24-unit gap first and can reduce it to 12 units
to fit the overlapping span. Named ports stay fixed. It accepts a group
only when every line can run straight without crowding other connectors,
entering shape clearance or increasing crossings. Otherwise it keeps the
existing routes available for individual simplification. Use **Reroute view**
to refresh previously saved geometry.

After solving an automatic orthogonal route, the router tries to remove sideways
steps of up to 12 model units by extending one straight run to the next turn.
It keeps the attachment points fixed and checks box clearance, nearby connector
lanes and space for markers. Guided and manual routes retain their bends.
Use **Reroute selected** or **Reroute view** to update previously saved paths.

## Engine and storage

`libavoid-js` 0.5.0 supplies obstacle-aware orthogonal/polyline routing, checkpoints and endpoint directions. Automatic and guided connectors are solved together using libavoid’s orthogonal visibility graph, path search and segment centering/nudging. The former per-edge dogleg shortcut is removed so routes participate in shared-path spacing. All movable endpoints sharing a component side receive separate attachment positions, including incoming and outgoing connectors to different components. Positions are sorted by the opposite component’s location, with stable connection-ID tie-breaking, a preferred 24-unit gap and 16-unit corner margins. Explicit side attachments stay on their chosen side but participate in spacing. Named ports and manual routes remain fixed and reserve space. Crowded or small sides compress the gap rather than resize the component. Pure orthogonal scenes do not build the expensive polyline visibility graph. In views above 200 connections the initial libavoid solve disables crossing/shared-path penalties and unifying preprocessing while retaining obstacle avoidance and nudging. ELK remains the node-layout engine; routing follows layout.

After solving the view, the router looks for intersections with other visible
connectors, including manual and guided paths. Where multiple automatic routes
turn into the same side from the same direction, it first orders the occupied
attachment positions by the distance of each turn from the box. It accepts
the group together only if the changed segments stay clear and crossings decrease.
Incoming and outgoing lines share this ordering. A crowded side can reuse
its compressed attachment spacing. A tight crossing near an existing bend
can remain if it stays at the same location and keeps its clearance. This
lets the router untangle the opposite end of the line without introducing
a new overlap. After individual reroutes the
router checks the groups again because a line can approach from a new direction.
For individual reroutes it tries longer routes first, testing free positions
on all four sides and paths around nearby obstacles. It ranks solutions by
crossing count, then by length plus a penalty of 20 units per bend.

If crossings remain, a bounded rip-up and reroute pass considers two connectors
at a time. It starts with the most crossed lines and keeps promising paths
blocked by one movable neighbour. It places each proposed path in a temporary
scene and searches for a compatible route for that neighbour, even if the
neighbour currently crosses nothing. Both paths are accepted together only
when their combined crossing count drops and visible crossings do not increase.
If the pairwise search leaves intersections, the router considers up to 16
automatic connectors together, starting with the crossed lines. It builds a
grid from box boundaries, connector lanes and potential endpoint positions.
It searches horizontally and vertically through free space, treating other
connectors as obstacles. Different routing orders and temporarily vacating
nearby lanes produce alternatives. Each original path remains available.

A branch-and-bound search chooses one path per connector. It precomputes the
crossings and incompatibilities of every pair of options. Crossings between
assigned routes give a lower bound for each partial solution. The router
discards combinations that cannot improve the current layout, increase the
number of visible bridges, or claim the same lane. It prefers fewer total
intersections, then fewer visible bridges, then lower length and bend cost.
Only a complete improvement is published to the preview or saved view.

Zero intersections is an absolute minimum. Exhausting the combination search
proves a minimum only among the generated options under these constraints.
The router limits grid size, detours and search work (8,000 combination search
nodes per solve). When a limit is reached it keeps the best complete layout
found so far. A positive crossing count can still have a better solution.

After crossing reduction, the router checks automatic orthogonal paths for
avoidable bends, including isolated connections and views with no crossings.
Reroute view and Auto Layout use this same pass. It tests free attachment
positions on all permitted sides, first looking for a straight line or a
single turn. For longer paths it also searches channels around obstacles.
Named ports, chosen sides, manual and guided paths, and connections used as
anchors stay constrained. The pass favours existing or centred positions
and accepts a change only if it removes bends without increasing crossings
or visible bridges. Each bend saved allows up to 100 extra units of route
length, matching Auto Layout's bend cost. It checks up to 800 candidates per
connection within a shared budget that decreases for large views. This is a
bounded search, so another arrangement may still have fewer bends.

Run `npx tsx scripts/benchmark-crossings.ts` to measure the built-in views and
two reproducible sets of dense diagrams. The benchmark counts interior segment crossings
separately from visible bridges, since rendering suppresses bridges near
bends. It reports route length, bends, conflicts and elapsed Node routing time. It does not measure browser input latency.

This pass preserves explicit sides, named ports, checkpoints, manual and guided
geometry, self-loops, container endpoints and routes used as attachment points.
It rejects alternatives that overlap adjacent lanes, touch bends or leave less
than 32 units for an endpoint marker. The selected positions stay automatic
and can change on the next solve. Use **Reroute view** to update saved routes.

Canonical JSON stores attachment intent, ordered points, optional container-relative frames, label position, and accepted geometry. Undo includes the edited intent and accepted path together. Browser computation runs in a worker with cancellation and a ten-second limit; MCP command batches use a server worker with a thirty-second limit and revision checks. Timeouts reject the edit and retain the prior model.

SVG/PNG and the MCP viewer use the accepted path. Archi XML exports relative bendpoint offsets; Exchange XML exports attachment positions and bendpoints. XML round trips preserve geometry but do not preserve this application's routing modes, named point definitions or frame metadata. Imported bends become manual routes. External Archi application interoperability remains to be verified; internal round trips and Exchange XSD validation are covered.

## Validation and remaining work

Unit coverage includes obstacles, pinned points, manual routes, parallel edges, self-loops, container movement/copying, port validation, view-only deletion, arrange commands and XML/SVG geometry. Browser coverage includes creation/reconnection, point editing, undo/reload, keyboard gestures and cancelled drags on desktop, with inspector editing on mobile.

`scripts/benchmark-routing.ts` writes `docs/routing-benchmark.json`. The refreshed orthogonal benchmark measured 60/344/3952 ms for initial routing, with zero conflicts. These are Node measurements on clear grid scenes (50/300/1000 nodes), not browser latency guarantees or dense-diagram performance claims. The current engine rebuilds the libavoid scene for routes requiring a solve. Container bodies are treated as permeable with protected headers unless the connection requests avoidance. The crossing reduction pass also runs on large views with a smaller search budget. Automatic label collision avoidance and dense browser benchmarks remain follow-ups. Cancellation bounds slow solves without accepting partial geometry.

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

## Separate overlapping lines

After straightening and simplifying routes, the router checks horizontal and
vertical runs that share a stretch of the canvas. For eligible automatic
orthogonal routes less than four model units apart, it tries nearby lanes
at eight-unit intervals. It checks adjacent bends, shape clearance and
attachment positions, preferring fewer crossings and room for bridges.
When a segment cannot slide, it tries another path. A crossing can be
preferable to hiding one line behind another.

Red automatic orthogonal routes are solved individually when normal clearance
is unavailable. The router separates their interior runs first, using
four-unit steps in tight gaps. Endpoints stay fixed and the shifted segments
must stay outside shapes. These routes remain red because normal marker and
shape clearance may still be unavailable.

Use **Reroute view** to refresh saved geometry. Select **Keep manual bends
and guided points** first to preserve authored paths. The separation pass
leaves manual and guided routes, named ports and lines used as attachment
targets in place. Shared fixed endpoints, corridors too narrow for separate lanes
and the search limit on large views can still leave overlaps.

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
For new connections, Auto Layout and reroutes, the router retries failed
automatic orthogonal paths before showing a conflict. It checks for a clear
straight run of at least 32 units between facing sides. If that fails, it
searches nearby lanes and free attachment positions, keeping fixed sides
and named ports in place. The search reserves 32 units for each end segment
and 16 units around obstacles. It has a work limit for large views.

When these checks fail, the router computes fresh best-effort geometry:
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
