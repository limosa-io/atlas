# Diagram editing implementation

Implemented from the BlueDolphin / Bizzdesign editor comparison on 2026-12-09.
The existing Vue Flow canvas, canonical command engine, ELK layout, libavoid router,
local recovery, cloud revision checks and model/view identity are retained.

## Editing

At widths up to 1100 CSS pixels, the header shows the view name, save status,
Undo, Redo and Connect. The bottom bar opens the model, element palette,
view tools, canvas actions, arrangement tools and properties. Fit resets the
viewport. Zoom buttons are in Edit view. The project menu holds file actions,
examples, layout, analysis, grouping, account and theme settings.

**Edit view** contains current-view search (including relationship labels and annotations),
selection expansion, independent copying, whole-view duplication, geometry locks,
appearance controls, related-object insertion, layout preview, viewpoint guidance,
annotations, images and conditional presentation. **Arrange** retains alignment,
distribution, size matching, stacking and format copying. Multiple selections show
the alignment reference explicitly.

**Use presentation theme** is available when adding an ArchiMate view and in
**Edit view** or **View settings**. The setting affects that view alone.
**Export PowerPoint slide** opens a 16∶9 preview with an optional editable
title and a choice of theme. The picture fits the full visible drawing,
including offscreen objects and the conditional legend. Collapsed children
stay hidden. The web editor creates the file locally.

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

Grid spacing and snap spacing share a configurable interval. Drag one component to see dashed
guides where its edges or center line up with siblings. At a row and column intersection,
both guides appear together. With grid snapping on, guides
show exact matches and the grid controls placement. With it off, dropping within six
screen pixels snaps the component to the guide. Automatic layout processes nested sibling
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

The [Chromium benchmark](editor-benchmark.json) compares the working tree before
and after the diagram refactor. Each timing comes from one local run in
milliseconds. The edit includes routing and rendering.

| Visible nodes | Connections | Render before | Render after | Edit before | Edit after |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 50 | 91 | 378 | 217 | 411 | 314 |
| 300 | 581 | 3,059 | 1,550 | 1,120 | 869 |
| 1,000 | 1,967 | 14,898 | 9,076 | 4,905 | 4,240 |

Machine load and development-server caching affect these measurements.
Dense 1,000-node editing still has noticeable latency.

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

## Guided modeling and exploration (2026-12-10)

- **Directional quick-add** shows four outward-pointing arrows when a model element is hovered or
  selected. After hovering, the buttons stay visible inside the rectangle
  enclosing the element and its buttons until the pointer reaches another node
  or leaves the area. The gaps remain available for canvas interaction.
  Hover over an arrow to see three common compatible types with the proposed
  relationship. Choose one to create and connect immediately. With keyboard
  focus on the arrow, press Down to reach these choices or Escape to dismiss.
  Choose **Other…** below the suggestions or click the arrow itself to open
  the full element and relationship picker in either notation.
  The chosen side is shown in the heading; new or reused elements are placed on
  that side, center-aligned, moving farther outward when space is occupied.
  Connectors attach to the facing sides. Reversing the relationship preserves
  placement. Creation preserves the current zoom while centering the connected
  pair with a short eased pan (instant with reduced motion). The new occurrence is selected so creation can continue from it.
  Cancel leaves the model unchanged; one Undo removes the complete addition.
- **Connect to existing** appears above a selected element and starts target
  selection directly. Add buttons disappear while choosing a target. Boundary
  dots remain a separate drag-to-connect control with explanatory tooltips.
  When choosing a target or dragging from a dot or arrow button, an outline
  and checkmark identify the compatible element under the pointer.
  Choose the target outline for a precise point, snap to a side midpoint
  to allow spacing along that side, or choose the interior for automatic placement.
  The editor shows completed routes only. While sliding along a box, the
  previous solution stays visible until the next is ready. Nearby lines
  slide when corresponding segments are parallel. A change in bend pattern
  takes effect immediately. Leaving the box restores the saved geometry.
  Reduced motion skips the transition. Hovering leaves the model and undo
  history unchanged.
  Moving either end of an existing connector previews the same routing changes.
  The checkmark appears only when the existing relationship type is permitted.
  Releasing on a different box switches the connector to automatic routing.
- **Create connected element…** is available from the node context menu,
  selected-element properties and the Connect tool's source step. Dragging a
  connection handle to empty canvas opens the same form. Choose a new concept or
  reuse an existing one, choose the relationship direction and review the preselected
  permitted type. Creation uses one canonical command batch and one undo entry.
  Cancellation creates nothing. Reuse adds a fresh occurrence of the existing
  concept. Outside directional quick-add, the new connection uses automatic attachment; dropping onto an existing
  element retains the established connection picker behavior.
- **Viewpoint guidance** includes eleven practical profiles with audience, purpose,
  concept-level palette guidance, relationship explanations and insertable starting
  patterns. Patterns create new concepts below existing content and undo together.
  Profiles are editor guidance, not exhaustive standard viewpoint definitions.
  Existing custom names remain unrestricted; profile changes never delete content.
- **Analyze → Explore dependencies** provides a temporary, keyboard-accessible
  dependency map with incoming/outgoing/both directions, depth from one to six,
  relationship filtering, collapsible expansion and highlighted paths. Maps show
  up to 100 elements and report truncation. Selecting an element allows restarting
  exploration there. The map uses simple labeled boxes; it is an analytical map,
  not a substitute for the shared ArchiMate diagram renderer. Model relationship
  direction is preserved. Element-to-relationship connections are excluded from
  this map and retained in the source model. **Create view from exploration**
  creates normal diagram occurrences referencing the existing concepts and
  relationships. Exploration alone never changes a saved view.
- **Analyze → Validation and guidance** explains diagnostics, lists affected
  occurrences across views, and previews supported repairs. Invalid relationship
  types and Access modes can be explicitly changed; missing named ports can be
  reset to automatic attachment. Every offered repair is checked using canonical
  commands, and can be undone. Missing semantic information is never guessed or
  deleted automatically. The properties inspector and create-and-connect form
  provide short hints for commonly confused concepts.

The authoritative ArchiMate 3.2 Chapter 5 and Chapter 14 pages could not be read
in this session. These additions reuse the pinned relationship matrix and command
validator. The profiles, hints and patterns are editorial guidance pending
normative review, and do not establish formal conformance or vendor interoperability.

Verification for this update: `npm run typecheck` and the complete web/server/MCP
build passed. The full unit suite passed 161 tests before the final traversal
hardening; the focused workflow suite then passed all 18 tests, including the new
prototype-like imported-ID regression. Browser checks passed 11 desktop/mobile
cases across modeling workflows and existing Connect guidance; the desktop-only
handle-drag case is intentionally skipped on mobile, where the tap-based Connect
workflow is covered. Local-preview screenshots were inspected at desktop and
phone sizes. These are Chromium checks, with emulated mobile input, not physical
mobile-device or external-modeling-tool acceptance. The design detector reported
no findings in the four new workflow components.


Create-and-connect refinement: the dialog uses searchable, layer-grouped icon
choices matching the main palette, plus searchable existing-element rows. New
names follow the chosen concept type until the user edits them. Known source/target
pairs receive an editorial default (for example Application Component to Application
Function selects Assignment); other pairs prefer Association when permitted.
Defaults are always intersected with the canonical validator's permitted choices.
Explicit relationship choices remain selected while valid. Each option and the
From/To summary use the shared edge notation for line and marker previews.
Direction reversal updates the named endpoints and valid choices. Desktop uses a
palette/settings split; phone layouts stack them with bounded palette scrolling
and persistent Cancel/Create actions. No model or exchange schema changed.

Refinement verification: type checking and the complete production build passed;
20 focused unit tests passed. Thirteen desktop/mobile browser cases passed across
the workflow suite and targeted default-selection checks, with the existing
pointer-only drag case intentionally skipped on mobile. Checked custom-name
preservation, valid relation defaults, explicit-choice preservation, reversal,
search/no-results, existing-concept reuse, cancellation, undo and local persistence.
Desktop and phone preview screenshots were inspected. The new selector SVG test
was corrected to distinguish concept glyphs from selection checkmarks. The design
detector reported no findings. Mobile checks use Chromium touch emulation.
