# Diagram editing implementation

Implemented from the BlueDolphin / Bizzdesign editor comparison on 2026-12-09.
The existing Vue Flow canvas, canonical command engine, ELK layout, libavoid router,
local recovery, cloud revision checks and model/view identity are retained.

## Editing

**Edit view** contains current-view search (including relationship labels and annotations),
selection expansion, independent copying, whole-view duplication, geometry locks,
appearance controls, related-object insertion, layout preview, viewpoint guidance,
annotations, images and conditional presentation. **Arrange** retains alignment,
distribution, size matching, stacking and format copying. Multiple selections show
the alignment reference explicitly.

Ordinary copy/paste reuses model concepts. **Copy as new concepts** clones the selected
subtree and its internal relationships, remapping semantic nesting, connector endpoints,
ports and route frames. External relationships are excluded. **Duplicate view** reuses
concepts and preserves coordinates. Diagram operations remain atomic command batches.

Arrow keys move a selection by one unit; Shift uses ten units. Shortcuts do not capture
text editing. Double-click an object label to rename it; Enter commits and Escape cancels.
F2 focuses the name inspector. The inspector remains available for keyboard/touch editing.
Locks protect geometry through the shared command validator, including MCP commands.
Removing an occurrence or connector affects the view; model deletion remains separate.
Dependent visual connectors are removed with their visual endpoint, while model
relationships survive view-only deletion.

Grid spacing and snap spacing share a configurable interval. With grid snapping disabled,
smart guides align sibling edges and centers. Automatic layout processes nested sibling
groups bottom-up. Selected-region layout leaves unrelated and locked objects fixed;
it places the selected region beside fixed siblings. Preview can be applied or cancelled.
Manual connector points remain user-controlled. Container routing can allow body crossings
or avoid unrelated container bodies. Automatic label placement avoids node headers,
objects and previously placed labels when possible; explicit label offsets take precedence.
This is a deterministic heuristic, not a guarantee of zero crossings or overlaps.

## Notation and presentation

The web editor, MCP viewer and SVG/PNG export share the versioned node figure renderer.
All supported concepts have registry entries; AND/OR junctions render as filled/open circles.
Relationship markers distinguish the eleven types, Access modes and directed Association.
Influence strength is editable. Specialization nesting runs from child to parent, while
other supported semantic nesting runs from parent to child. Visual containment never
creates a model relationship by itself.

The shared validator and routing support permitted element-to-relationship connections.
Select an element and a relationship using Shift, then use **Annotations and links** to
choose the supported type. Annotation lines have no model relationship and cannot
silently become semantic connections. Cyclic visual references are rejected.

Layer-based viewpoint guidance profiles can filter the palette and dim other concepts.
The analysis report gives guidance warnings. These profiles are deliberately described
as guidance rather than exhaustive standard viewpoint definitions. Custom names remain
unrestricted. Viewpoint changes do not delete data.

Text, rectangle/ellipse shapes, image objects and linked-view objects are supported.
Raster images are embedded in canonical model data (PNG/JPEG/WebP, 5 MB per file).
View references open through double-click or the inspector button. Search reveals collapsed
ancestors. Container collapse is visual only: hidden elements and relationships remain in
the model, with no synthetic semantic relationships.

Conditional property colors and additional labels are saved per view. A generated legend
shows categories and missing values; clicking a category dims it without deleting anything.
Base styles remain intact. Presentation colors never replace relationship notation.

## Storage and interoperability

**Editor JSON** is the full-fidelity backup and restore format, including images, routing
intent, locks, collapsed state, conditional settings and view links. IndexedDB and cloud
JSON use the same schema; existing models load with optional additions absent.

Exchange XML supports annotation lines, supported typography, view references, Influence
modifiers and relationship endpoints. The pinned Exchange schema has no directed-Association
attribute; direction is retained as the documented `archimateai:isDirected` string property,
not an invalid XML attribute. Native Archi uses its directed/strength attributes.

XML export reports nonportable editor presentation features and requires acknowledgement.
Native export does not emit visual connectors whose source is another connector; use
Exchange or JSON for that case. Image data, editor locks, collapsed state, exact text layout,
and presentation rules are not claimed to survive third-party XML conversion.

## Validation results

On 2026-12-09, `npm test` passed 71 tests and `npm run test:browser` passed
41 desktop/mobile tests, with seven pointer-only cases intentionally skipped on mobile.
`npm run build` passed TypeScript checks and the web, server and MCP builds.
Desktop and mobile screenshots were inspected; the editing panel fits both viewports.

The [repeatable Chromium benchmark](editor-benchmark.json) measured 50, 300 and
1,000 visible nodes with 91, 581 and 1,967 connections. Initial renders took
233 ms, 1,240 ms and 4,687 ms; a geometry edit including routing/rendering took
168 ms, 626 ms and 3,663 ms. This local development-server measurement is not a
production SLA; dense 1,000-node editing still has noticeable latency.
Run `node scripts/benchmark-editor.mjs` with the development server available at
`http://localhost:5183` to repeat the scenario.

## Verification boundaries

The concept glyph registry and relationship rules still require authorized C226 review.
No ArchiMate certification is claimed. General derived-relationship suggestions remain
disabled until normative derivation rules and proof fixtures have been reviewed.
Actual BlueDolphin, Bizzdesign and Archi re-import acceptance requires those applications;
internal round trips and XSD validation do not establish vendor interoperability.

Editor-facing sources:
- [BlueDolphin view tools](https://help.bluedolphin.io/en/articles/11967483-views-button-explanation)
- [BlueDolphin conditional layout](https://help.bluedolphin.io/en/articles/11967693-conditional-layout)
- [Bizzdesign object editing](https://help.bizzdesign.com/article/horizzon-help/handling-and-editing-objects?cm=1&ds=1&gc=1)
- [Bizzdesign selection](https://help.bizzdesign.com/article/horizzon-help/ways-of-selecting-elements-in-a-diagram-or-view?cm=1&ds=1&gc=1)
- [Horizzon view filters](https://help.bizzdesign.com/article/horizzon-help/working-with-viewpoints-in-a-site?cm=1&ds=1&gc=1)

## Manual routing interaction update

Canvas routing now edits the displayed path locally. A segment grip moves perpendicular
to the segment; corner movement adjusts adjacent segments to preserve right angles.
First and last segments split with short escape stubs so attachment points stay fixed.
The edited path replaces old bend constraints, and zero-length/collinear segments are
removed. Valid previews are retained exactly at commit, rather than asking the automatic
router to reinterpret a second, different set of constraints. Later geometry changes
can still trigger Guided routing around obstacles.

The drag uses the configured grid (Alt bypasses snapping), a small movement threshold,
and pointer capture. Escape or pointer cancellation discards the preview. Other grips
hide during a drag so they do not misleadingly remain on the old path. Invalid paths
are shown in red with an explanation; releasing them leaves the existing route unchanged.
Each accepted gesture is one undoable command. Endpoint reconnection retains invisible
hit targets; the interaction does not add endpoint circles or alter relationship types.

This follows the local orthogonal editing patterns described in
[yFiles interaction guidance](https://docs.yworks.com/yfileshtml/dguide/interaction-support)
and its [orthogonal editing demo](https://www.yfiles.com/demos/input/orthogonal-edge-editing-customization/).
The distinction between ordered routing constraints and a fixed displayed path is
supported by [libavoid's connector API](https://www.adaptagrams.org/documentation/classAvoid_1_1ConnRef.html).
The implementation uses our own geometry code, not yFiles code or a new dependency.

Routing-update verification: 77 unit tests passed, including six geometry regressions.
The desktop routing tests and endpoint reconnection test passed; the mobile inspector
flow passed. The full browser run had 39 passes, seven intentional mobile skips and two
failures in unrelated annotation/appearance cases; both passed isolated reruns (four
cases across desktop/mobile). Type checking and web, server and MCP builds were checked
separately after the combined build process was terminated following the web build.

Double-click anywhere on a connector line to insert a routing point at that position.
Insertion preserves the displayed path. Click a filled routing point to select it,
then press Delete (or Backspace) to remove that constraint without deleting the connector.
The selection has a visible outline. Dragging an inserted point on a straight section
creates a local dogleg, and other inserted points remain constraints where they still
lie on the route. Segment grips also support Enter to insert a point. Adding, moving
and deleting points participate in undo/redo.
