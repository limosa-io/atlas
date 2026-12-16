# Multi-notation projects

Use **Views → Add view** to choose a notation. On a phone, open the navigation
drawer first. Existing architecture projects keep their IDs, history and
storage location. Atlas requires project schema version 3. Editor JSON and Atlas migration ZIP retain Atlas-specific data.
An existing local project stays local until explicitly uploaded.

## UML and generic views

Choose a family and use **Add elements**. The Model tab lists reusable objects.
Add another occurrence to show the same object on a different diagram.
Changing the name, attributes or operations updates every occurrence. Geometry
and rendering styles belong to each occurrence. Use the existing connection
controls and relationship selector. For classes, put one attribute or operation
on each line in Properties. Associations, aggregations and compositions show
each populated multiplicity beside its corresponding endpoint on the canvas
and in exported images. Resize the box to show additional members.

| Family | Available modeling tools |
| --- | --- |
| Class and object | Classifiers, interfaces, enumerations, compartments, instances, slots, generalization, association ends and links |
| Component and deployment | Components, ports, provided and required interfaces, execution environments, devices, artifacts and dependencies |
| Package, composite structure and profile | Packages, parts, collaboration, stereotypes, tagged values, imports and extension links |
| Use case | Actors, use cases, boundaries, include, extend and generalization |
| Sequence | Lifelines, activations, fragments, messages and replies. Select a message and use Earlier or Later to change the order |
| Activity and state machine | Partitions, action and object nodes, branches, fork/join bars, states, pseudostates, transitions, events and guards |
| Generic | C4, organization charts, customer journeys, business model canvases, capability maps, roadmaps, timelines and custom objects |

The UML subset draws on [UML 2.5.1](https://www.omg.org/spec/UML/2.5.1).
Palette families provide editing guidance. Some symbols use labeled rectangles.
Member text, multiplicities and behavior are simplified. Ownership, signatures,
stereotype application, interaction fragments, execution semantics and
containment are incomplete. XMI maps recognized classifiers, members,
relationships and UML Diagram Interchange geometry. An edited export
reconstructs the supported subset and uses Atlas extensions for additional
properties. Preserve the source. External tool conformance has not been tested.

## Decisions and processes

Create a **DMN decision** or import [DMN 1.3](https://www.omg.org/spec/DMN/1.3)
XML. Select a shape or requirement to inspect it. Shift-click to toggle a selection
or Shift-drag around shapes to select them together. Drag to move, use the corner
handles to resize, or adjust coordinates in Properties. F2 edits a name. Arrow
keys move one unit, or ten with Shift. Copy, paste and duplicate work within the
open diagram and include requirements between copied shapes. Delete removes
the selection and its dependent requirements. Unlink business rule tasks first.

Choose a decision, input data, business knowledge model or knowledge source
in the sidebar and click the canvas. You can also drag from the palette.
Click a directional arrow to add a related element, drag it to an existing
target or use **Connect** and choose the source and target. Atlas determines
the requirement type from the endpoints. Select the line to edit its path,
move its endpoints or change routing. **Auto layout** and **Reroute view**
operate on the requirements diagram.

Double-click a decision, choose **Edit logic**, or use the diagram selector.
**View DRD** returns to the selection and zoom level. Atlas preserves the
original XML and keeps compatible DMN 1.2 namespaces. It does not evaluate
expressions or generate invocations from knowledge requirements. New decisions on this
diagram start with a literal expression. New decision documents start with a
table. Edit rule cells directly and select the hit policy to change it. Other
expression types remain available in the original XML. Check extensions and older decision logic before sharing edits.

Use References to link a process to an architecture element or view. With a
BPMN business rule task selected, choose a decision in Properties and use
**Open decision**. The decision editor links back to the process. Links use
document and local XML identifiers. They travel in Atlas project files.
Standalone process and decision XML exports omit Atlas links. If another tool
renumbers task or decision IDs, review and recreate the affected links.

## Other source files

- CSV and spreadsheet catalogs use the inventory columns id, type, name,
  documentation, source, target and property fields. XLSX in Import uses the
  existing LeanIX mapping workflow. Use Inventory for a direct catalog update.
- SQL extraction recognizes single-line literal INSERT rows with named
  columns for objects, elements and relationships. Statements are never run.
- Visio reads top-level page shapes and simple connections as generic objects.
  Review coordinates, groups and meaning manually. Master shapes, advanced
  formulas and semantic inference are outside the converter.
- SVG, PNG and JPEG can be previewed. PDF, EMF, HTML, Word, RTF and PowerPoint
  are stored for download. Atlas does not execute macros or render imported
  HTML. Opening the original in another application retains its risks.

See [native package compatibility](bizzdesign.md) for recovery, review and
template handling. Changing the layout or generating an overview during
migration creates one undoable edit after opening the project. Excluded
diagrams are left in the original. Compare the approximate source reconstruction with the converted layout,
or clear the source comparison checkbox to compare the converted layout
before and after improvements. The grouping option uses explicit composition
links and fully enclosed boxes. Existing groups and ambiguous parents are
left alone. The preview does not use a vendor screenshot.
