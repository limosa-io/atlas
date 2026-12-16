---
name: Limosa Atlas
description: A light architecture modeling workbench
colors:
  background: "#f6f7f8"
  panel: "#ffffff"
  canvas: "#f9fafb"
  ink: "#243443"
  muted: "#536477"
  border: "#d5dce2"
  accent: "#245c52"
  accent-hover: "#19483e"
  control-hover: "#edf2f2"
  control-active: "#e2eee9"
  control-active-ink: "#174e43"
  view-active: "#eaf1ee"
  field-border: "#bdc8d1"
  danger: "#a73535"
  error-background: "#fbeceb"
  error-ink: "#8e2d2d"
  notice-background: "#e8f0ed"
  business: "#fff2b3"
  application: "#bfe9f3"
  technology: "#c9e6c6"
  motivation: "#e2d3f0"
  strategy: "#f3d9b1"
  implementation: "#f5cad1"
  other: "#e4e9ed"
  note: "#fffcea"
  group: "#f3f5f799"
typography:
  body:
    fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "14px"
    fontWeight: 400
  brand-wordmark:
    fontSize: "25px"
    fontWeight: 650
  project-title:
    fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "18px"
    fontWeight: 600
  dialog-title:
    fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "23px"
    fontWeight: 600
  pane-title:
    fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "13px"
    fontWeight: 650
  label:
    fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "12px"
    fontWeight: 600
  metadata:
    fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "11px"
    fontWeight: 400
  node-label:
    fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "14px"
    fontWeight: 600
    lineHeight: 1.35
  node-type:
    fontFamily: 'ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    fontSize: "10px"
    fontWeight: 400
rounded:
  label: "3px"
  field: "5px"
  control: "6px"
  dialog-mobile: "10px"
  dialog: "12px"
  behavior-node: "16px"
spacing:
  compact: "4px"
  small: "8px"
  medium: "12px"
  large: "16px"
  section: "24px"
components:
  button-default:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "7px 11px"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.panel}"
    rounded: "{rounded.control}"
    padding: "7px 11px"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  button-quiet:
    backgroundColor: "transparent"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "7px 11px"
  input:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
    padding: "8px"
  view-row:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    padding: "10px 18px"
  dialog:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.dialog}"
    padding: "30px"
---

# Design System: Limosa Atlas

## Overview

**Creative North Star: "The Light Technical Workbench"**

A restrained workspace for sustained architecture editing. The diagram takes priority; compact controls, clear separators and neutral panels keep navigation and inspection nearby. Standard layer colors identify architecture concepts, while teal identifies actions and selection.

**Key Characteristics:**

- Diagram-first density with readable labels.
- Flat white panels and a cool canvas.
- Labeled actions, explicit local/cloud status and responsive drawers.

This is a code-derived refresh of the approved direction, not a new visual concept. Sources: `apps/web/src/style.css`, `apps/web/src/App.vue`, `packages/diagram/src` and the layer palette in `packages/core/src/model.ts`.

## Colors

### Primary

Deep teal is the action and selection accent. Its darker hover variant reinforces primary buttons; pale green active fills distinguish tools and selected views.

### Neutral

White panels sit against the cool background and canvas. Ink carries primary text; muted slate carries metadata and diagram strokes. Borders separate panes without adding decorative containers.

### Semantic palette

Business uses pale yellow, Application pale cyan, Technology pale green, Motivation lavender, Strategy sand, Implementation rose and Other cool gray. These are architecture layer roles, not status colors. Imported or edited node fills may override layer defaults. Notes use a pale yellow fill and dashed boundary; groups use a translucent neutral fill. Errors use a pale red banner with dark red text; ordinary notices use pale green.

**The Semantic Color Rule.** Keep architecture layer colors distinct from action, selection and error treatments.

## Typography

Use the native system sans stack in the frontmatter. There is no display face or decorative type scale. The project title and general headings are compact; dialogs use the largest heading. Form labels are small and semibold, with quieter metadata below the main content. Diagram names wrap at arbitrary word boundaries when needed; their concept labels are smaller. Geometry inputs and model counts use tabular numerals.

The project title reduces to 15px and dialog headings to 20px on phones. Small captions and counts range from 9px to 11px; do not extend these sizes to primary actions or diagram names.

## Layout

The workbench fills the dynamic viewport. Desktop layouts have a 400px minimum height. A top identity bar and command bar sit above the editor; a status bar sits below it. The center canvas flexes between a 252px navigator and 264px inspector. Pane content scrolls independently.

- At 1400px and wider, navigator/inspector widths become 270px/284px.
- At 1100px and narrower, both panes become dismissible drawers, 290px wide with an 88vw cap. The header shows the view name and save status alongside the project menu, history and Connect. Project, file and account actions live in the menu.
- A single bar below the diagram provides model navigation, Add, Edit view, Actions, Arrange, Fit and Properties. Its labels collapse to icons below 420px. Edit view includes zoom controls. Phone dialogs stack provider actions vertically.

Controls normally have a 36px minimum height, with compact row-specific exceptions. Drawer buttons and inline add controls become at least 44px high at the drawer breakpoint; inline add, account and canvas-heading controls also have a 44px minimum width. Toolbar controls become 44px high on phones. These are implementation facts, not a claim that every touch target has been audited.

Use the recurring spacing steps in the frontmatter; local values support compact pane geometry. Dialogs cap at 600px wide and 90dvh, or 93dvh on phones.

## Elevation & Depth

Borders and surface tones provide most separation. Shadows are reserved for floating canvas controls, open drawers and modal dialogs; their exact tokens live in the sidecar. Dialog and drawer scrims establish the interaction layer. Avoid decorative card shadows in persistent panes.

Dialog entry animates for 160ms with ease-out, moving upward by 8px and fading from 0.85 opacity. This animation runs only when reduced motion is not requested.

## Shapes

Controls have gently curved corners; inputs use a slightly tighter radius. Rows and pane boundaries remain square. Dialogs have the largest surface radius, reduced on phones. Diagram nodes remain rectangular except behavior concepts, which have rounded corners. Notes and groups retain their distinct boundary treatments.

## Components

### Buttons

Default buttons are white with a thin neutral border; primary buttons are teal with white text. Quiet buttons remove the resting border and fill. Hover adds a pale fill and stronger border, while primary hover darkens the fill. Active tools use a pale green fill and dark green text. Disabled buttons use 0.42 opacity and a default cursor. Destructive actions use red text rather than a new filled button style.

All keyboard focus uses a 2px teal outline with 3px offset. Icon-only controls require accessible names.

### Inputs / Fields

White fields use a thin field border, compact padding and the shared focus outline. Labels sit above fields; textareas resize vertically. Placeholder text is muted and regular weight. Checkboxes use teal. No custom per-field invalid treatment is implemented; operational errors appear in an alert banner.

### Navigation

Views are full-width square rows with a pale selected fill. Pane tabs indicate selection using a teal underline. Model elements pair a layer-colored symbol with their name, and the palette groups creation actions by layer. Search and filters remain inside the navigator. Drawers close through their controls or scrim. Escape dismisses an open dialog first, preserving the underlying drawer; without a dialog it closes drawers and exits connection mode.

### Containers and dialogs

Persistent panes use white surfaces and dividing borders. Dialogs use a dimmed overlay, close control, contained scrolling and prominent action labels. Dialog focus is moved inside, trapped while open and restored after the closing render completes. Destructive model actions disclose affected relationships, occurrences and views; imports and exports retain explicit replacement or information-loss explanations.

### Diagram and feedback

Nodes combine a concept icon, name and type label. Selection adds the shared teal outline and resize handles; connection handles appear on opposing sides. Edges use muted strokes, becoming thicker teal when selected. Relationship kinds determine dashed strokes and markers; do not interpret this rendering as verified formal notation conformance.

The Properties inspector groups fields under section headings with full-width dividers. Labels sit 4px above their fields, with 12px between fields. Each checkbox and its clickable caption share one row. With no selection, view settings and canvas options come first. For elements, keep model details separate from position, appearance and nesting in the current view. For connections, distinguish model endpoints from visual attachments and routing points.

Empty canvas and inspector states explain the next action. Error banners use alert semantics; notices use status semantics. Busy text appears in the desktop footer or compact header. Local recovery and cloud state remain visible in the header and relevant dialogs. No standalone chip component is currently implemented.

## Do's and Don'ts

### Do:

- Do keep the diagram central and pane controls compact.
- Do preserve architecture layer colors and explicit selected states.
- Do retain visible focus, accessible names and direct action labels.
- Do describe local storage, cloud actions and potential information loss explicitly.

### Don't:

- Don't add decorative shadows to persistent panes.
- Don't replace semantic diagram colors with branding accents.
- Don't claim formal conformance or vendor interoperability from visual rendering or internal tests.

## Brand

The full product name is Limosa Atlas; Atlas is the short name. The shared `packages/brand/AtlasBrand.vue` lockup pairs a deep teal, swept-wing A with a muted green central feather. Its geometry evokes a bird in flight and converging architecture views. Use the standalone `apps/web/public/brand/atlas-mark.svg` for small icons. The wordmark stacks Limosa above Atlas; compact screens retain the accessible full name with the symbol. Preserve the existing architecture layer palette.

Arrange actions pair their text labels with compact 16px line icons for alignment, spacing, sizing, stacking and formatting. Icons inherit the button state and remain decorative for assistive technology.

Add elements pairs each label with a 28 × 24px icon from the shared diagram notation and its layer color. Junctions retain their filled or hollow distinction. Note and Visual frame use distinct line icons. All palette icons are decorative; labels name the creation actions.

Element category headers show a right-facing chevron when collapsed and a downward chevron when expanded, with hover and keyboard-focus feedback. Native details/summary controls retain keyboard interaction and accessible expanded state.

Model element rows use the shared concept icons in a 24px slot, retaining layer colors and filled or hollow junctions. Icons are decorative; the element name and row type tooltip identify the item.

## Dark appearance

The web header offers light and dark modes. The first visit follows the system
preference; an explicit choice is saved on this browser. Dark mode uses slate
panels on a deeper canvas, pale teal actions, and lighter text and connectors.
Shared tokens live in `apps/web/src/theme.css`. Architecture layer fills and
model text colors retain their authored values; visual frames use a legible
neutral backdrop. Menus, dialogs, fields and native controls follow the theme.

Create-and-connect reuses the main palette's concept glyphs and layer colors in
searchable selection rows. Desktop places the palette beside connection settings;
phones stack these with persistent actions. Relationship choices use the shared
line notation, selection checkmarks and a named From/To preview. Editable defaults
reduce setup while retaining visible choices and direction control.

Directional quick-add uses four square buttons with outward-pointing arrows outside the element boundary,
visible on hover, selection and keyboard focus. Existing connector handles and
resize grips retain priority. Add buttons reuse the visual create-and-connect picker
and carry the chosen placement side through both new and existing element flows.

A selected element offers a separate labeled Connect to existing action above the
add controls. Round boundary dots are emphasized for drag-to-connect; add controls
hide during target selection so the two workflows do not compete.

Directional add buttons sit 42 screen pixels beyond the box boundary, leaving
clear space around the connector dots at every zoom. The labeled connection
action sits above them with its own gap; narrow hover bridges keep add controls
reachable without widening their hit area around the dots.
Active non-container elements rise above neighboring boxes while hovered or selected,
so their outward controls remain clickable in dense diagrams.
