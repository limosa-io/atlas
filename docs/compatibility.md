# File compatibility

| Format / behavior                     | Automated coverage                                                   | Limit                                                                                                    |
| ------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Model Exchange XML                    | Official XSD validation; semantic and supported layout round trips   | XSD does not validate Appendix B relationship legality                                                   |
| Native Archi XML                      | Local import/edit/export/re-import tests                             | Actual Archi application re-import remains unverified                                                    |
| Native Archi ZIP                      | Model XML and retained image assets; bounded extraction              | PNG, JPEG and WebP paths are mapped when assets are available. Other images may show placeholders                                |
| Repeated occurrences and nested nodes | Stable references, IDs, nesting relationships and translated absolute/relative geometry in fixtures                      | External tool verification remains; ambiguous nesting retains explicit lines (see grouping-and-nesting.md)                                      |
| Multilingual labels/documentation     | Canonical records and exchange XML                                   | Native export selects one display name and joins documentation                                           |
| Properties                            | Element/model/relationship key-value round trips                     | Typed or multilingual property values are simplified                                                     |
| Styles and bendpoints                 | Basic color and bendpoint fixtures                                   | Advanced fonts, router hints, target-relative native bendpoints need further verification                |
| Folders/organizations                 | Source retained; exchange organizations retained                     | Edited native exports preserve existing folder IDs and hierarchy; cross-format folder mapping incomplete |
| Unsupported extensions                | Original XML retained; unchanged same-format export preserves source | Edited exports may omit unsupported fields; acknowledgement required                                     |
| SVG and PNG                           | Browser download of escaped vector geometry                          | Simplified rendering; does not yet reproduce every notation marker and style                             |
| UML XMI | Recognized objects, relationships and UMLDI bounds | Experimental subset. Preserve the original and check ownership and behavior after conversion |
| Decision XML | DMN 1.3 requirements, tables and literal expressions | No simulation. Compatible 1.2 documents keep their namespaces. Other expression types are preserved in XML only |
| Native XML 2.0 | Original bytes, edited fixtures, template-based embedded packages | Experimental. Enterprise Studio opening, editing and saving are unverified |
| PDF and HTML | Single raster diagram in PDF and standalone HTML catalog report | Linked files are listed by name. No active document content is embedded |
| PowerPoint (.pptx) | Browser downloads, slide dimensions, title text and embedded PNG | One ArchiMate view per file. Individual shapes are part of the picture. Microsoft PowerPoint rendering remains unverified. |

The presentation theme is a view setting retained in Atlas and Editor JSON.
SVG and PNG use the saved theme. PowerPoint export lets you override it for
one slide. Exchange XML and native Archi exports omit the theme. Explicit fill
and font colors and conditional property colors take precedence over the theme.
Standalone symbols and junctions keep their existing notation.

## Vendor imports

Select **Import** to see supported tools and file extensions. Choose a file or
drop it in the dialog or on the diagram. Inspection and mapping run locally.
Open DMN 1.3 XML to edit decision diagrams and tables. See [multi-notation modeling](multi-notation.md).
Only **Open imported model** starts a project. When signed in, this saves a cloud
project including the retained source, which can contain skipped sheets, other
models and unrelated database records. Keep originals separately. The normal
file and expanded ZIP limit is 20 MiB with at most 500 entries. Encoded originals
can push projects beyond server or JSON import limits.

| Source | Inspection | Editable content | Visual fidelity | Live vendor round trip |
| --- | --- | --- | --- | --- |
| Archi XML or ZIP | Model review | Elements, relationships, views, folders | Nested offsets, supported images, colors and weighted bends. Font and label placement can differ | Unverified |
| BlueDolphin AMEFF XML or single-model ZIP | Model review and schema warnings | Standard concepts plus free shapes as decorations | Bounds, labels, basic colors and font size. Recognized shapes support approximate outlines, rotation and opacity. Unknown shapes fall back to rectangles. Text and alignment can differ | Unverified |
| [Bizzdesign XML packages](bizzdesign.md) | Partial inventory and diagram preview | Select architecture, UML, process or decision models. Other recognizable diagrams can become generic views. Native writing is experimental and leaves custom models unchanged. | Relative nesting, scaled rectangles, colors and connector points. Profiles, decorations and exact anchors are incomplete | Unverified |
| Sparx native package XML | Model review | ArchiMate stereotypes, package hierarchy and diagrams | Inverted Y, object bounds, path bends and repeated occurrences. Native offsets and styling can differ | Unverified |
| Sparx SQLite .qea or .qeax (experimental) | Local query-only reader | Same converter as native XML. A real FRAME database tested schema reading and rejection. Editable ArchiMate coverage uses a fictional database | Same as native XML. No representative ArchiMate database or independent .qeax sample verified | Unverified |
| SAP LeanIX .xlsx (experimental) | Editable mapping and mandatory review | Machine-header inventory rows, custom fields and relationship columns | Optional generated overview. No original diagram geometry | Unverified |

Sparx imports retain GUIDs and use start and end object IDs in source order.
Recognized stereotypes can come from the object or stereotype cross-reference.
Review untyped connectors with known endpoints, choose a supported type and direction, then validate the revised import. Unmapped links with resolvable diagram endpoints remain annotations. Check
direction, ambiguous links and any reported relationship errors before use.
For Access .eap/.eapx or generic XMI, export native package XML or AMEFF instead.
The SQLite reader uses fixed columns from seven repository tables and accepts
up to 150,000 rows. Close the source project before copying its database.

LeanIX sheets need `id`, `type` and `name` headers. Relationship columns such as
`relProjectToApplication:displayName` use semicolon-separated targets. A matching
`:id` takes precedence. Ambiguous names are skipped. Missing targets become fact
sheets. Atlas uses the first row for repeated IDs and retains relationship fields
on each link. Formulas and cached formula values are ignored. Association is a
suggestion. Check all mappings, especially Business Context and Project. The
overview uses the Atlas layout engine for up to 1,500 combined elements and links.
The importer limits mappings to 500 and links to 20,000. A complete production
workspace export remains unverified.

See [sample evidence](import-samples.md). The converters preserve source
direction even when validation flags a relationship. Schema checks and internal
round trips cannot establish formal conformance or live vendor compatibility.

Recover the original source through Export → Original source. For ZIP imports, retained assets are included in Archi ZIP export. Keep the original file as well when archival fidelity matters.

Bundled examples use the existing Exchange and native Archi export paths. Catalog
round-trip checks are internal checks, not vendor interoperability certification.
See [catalog limitations](examples.md).

The sustainable manufacturing example contains ValueStream. The pinned Exchange
schema rejects that concept; its Exchange export does not pass XSD validation.
Internal round-trip support does not remove this compatibility limitation.

## Local file APIs (reviewed 10 December 2026)

Import and export progressively enhance the standard file input, File/Blob APIs,
object URLs and anchor downloads with `showOpenFilePicker`, `showSaveFilePicker`
and `FileSystemFileHandle.createWritable`. Native pickers require a secure,
top-level context and a user gesture. They remain limited availability, mainly
desktop Chromium; Firefox, Safari, unsupported mobile browsers, insecure contexts
and embedded editors use input/download fallback. Feature detection decides the
path rather than browser-name checks. Browser settings control fallback download
locations and whether a save prompt appears.

`createWritable` is Baseline 2025, but that does not make the user-visible file
pickers cross-browser. OPFS is broadly available and private to a website; it does
not open or save documents in user-selected folders. Existing IndexedDB recovery
therefore remains unchanged. No deprecated sandboxed FileSystem API is used.

All export formats, including PNG and original source XML, use the same save path.
Each export asks for a destination; there is no retained handle, automatic disk
save, or external-file conflict tracking. Import still previews and validates the
model before replacement. Existing conversion-loss acknowledgements still apply.

Sources: [MDN open picker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showOpenFilePicker),
[MDN save picker](https://developer.mozilla.org/en-US/docs/Web/API/Window/showSaveFilePicker),
[MDN writable streams](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createWritable),
[web.dev progressive file saving](https://web.dev/articles/files/save-a-file),
[Chrome user activation guidance](https://developer.chrome.com/docs/capabilities/web-apis/file-system-access),
[MDN OPFS](https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system).

`atlas-diagram/1` JSON is an additive MCP editing patch, not an interchange or
archive format. It preserves omitted canonical fields and uses explicit model,
occurrence and connection IDs. Its supported subset covers elements, model
relationships and element occurrences/connections. Advanced notation and deletion
use canonical commands. Archi XML and Exchange XML remain the export formats;
the same conversion-loss and vendor-validation limits apply to agent edits.

The Export dialog offers clipboard copying for the current view: PNG uses the
browser image clipboard API; SVG copies markup as plain text, suitable for code
editors (not a native vector clipboard format). Clipboard access requires a
secure context such as HTTPS or localhost and browser permission. Download/save
remains available when clipboard access is unsupported or denied. Images use
the same simplified shared renderer as SVG/PNG downloads.

Manual relationship-label positions are retained in canonical JSON and image
exports. The current Exchange XML and native Archi adapters do not map these
position overrides to vendor label-placement fields; do not rely on XML exports
to retain them.

Guided modeling and exploration save ordinary concepts, relationships and views
through existing commands. Exploration settings and highlighted paths are transient;
only explicitly created views persist. No schema migration is introduced. Expanded
built-in guidance profiles can now flag specific concepts that earlier layer-only
profiles accepted; this is a non-destructive advisory change. Custom viewpoint
names remain unrestricted. Starting patterns and generated views have internal
command coverage, not new external-vendor re-import certification.

## BPMN

[Process modeling](bizzdesign.md#model-bpmn-processes-in-atlas) supports
creating diagrams and importing BPMN 2.0 XML with diagram interchange.
Atlas supports flat process editing for common tasks, events, gateways and sequence
flows. The renderer simplifies pools, lanes, nested processes, specialized event
symbols and non-sequence connectors. Extensions stay in the document during
unrelated edits. Review complex documents in their original tool. The shared Atlas
router writes the resulting waypoints into BPMN DI. Standalone BPMN files
preserve the path geometry. Keep the Atlas project to retain routing modes,
pinned points and attachment choices. Browser tests cover creation, connection,
routing, undo and file recovery. Process execution, full BPMN conformance,
vendor-specific extension fidelity and external engine round trips are
unverified. ArchiMate XML excludes BPMN documents and their links.

Import a BPMN document (.bpmn, .bpmn2 or .xml) into a new project or attach
it to the current project. Selecting a diagram in the preview opens that page
in the editor. Exporting BPMN XML includes the whole selected document.
SVG and PNG capture only the open BPMN diagram, including offscreen content.
You can also select an ArchiMate view for an image or a single-view XML export
without leaving the current ArchiMate view. Images reopen as read-only
references. PNG output is capped at 8192 pixels per side and 50 megapixels.

Single-view exports from multi-view models omit the original folder tree,
which can reference content outside the selected view. Use a whole-model
export to retain supported folder information.

## Project version 3 conversion matrix

| Format | Read | Write | Representative checks and limits |
| --- | --- | --- | --- |
| Atlas JSON | 3 | 3 | Mixed graphs, typed fields, extensions, resources, routing and linked documents |
| Atlas migration ZIP | 3 | 3 | Linked files, original bytes, structured edits, manifest and path checks. Local-only native files remain on the device |
| ArchiMate Exchange | XML | XML | XSD, selected views, edited semantics and layout. Typed fields become text |
| Archi | XML and ZIP | XML and ZIP | Folders, nesting, images, edited fixture reimport |
| BizzDesign | Native package and backups | XMA, XMAM with template, original | Selection, recognized models, update, unchanged bytes. Inconsistent visual associations become annotations with a warning |
| BlueDolphin | AMEFF dialect | Standard Exchange only | Custom outlines and rotation may simplify |
| Sparx Enterprise Architect | Package XML and QEA | No | Connector mapping, SQLite conversion and diagnostic review |
| LeanIX | XLSX | No | Column mapping and inventory conversion |
| UML | XMI | XMI | Supported classifier and diagram subset, signatures, multiplicities and sequence ordering |
| BPMN | XML with DI | XML | Process edits, ports, routing, undo, extension preservation and recovery |
| DMN | XML | XML | Requirements and supported decision table edits. Expressions remain language-tagged text |
| Visio | VSDX | No | Approximate diagram conversion |
| Inventory | Delimited text, workbook mapping and literal SQL inserts | CSV and XLSX | Catalog tools handle spreadsheet output. SQL statements never execute |
| Attachments | Images, PDF, Office, RTF, HTML and EMF | Original bytes | Sanitized SVG previews, other documents may be download-only |
| Presentation | No | SVG, PNG, PDF, HTML and PowerPoint | Browser rendering, download and slide checks. These are presentation outputs |

A successful internal reimport does not establish external vendor interoperability. Reopen edited exports in the corresponding applications before relying on them for vendor handoff.
