# Bizzdesign migration

## Inspect a package

Use **Import** to open an XML-based .xma or .xmam file locally. Atlas reads
MM_Document 2.0 packages up to 128 MiB in a worker. You can inspect model names,
source IDs and approximate diagrams or download a partial inventory. The file
stays outside the active project, recovery history and cloud during inspection.
Inventory downloads can include sensitive object names and attributes.

The reader counts embedded metamodel definitions and resource records. It
recognizes ArchiMate3.0 and UML objects, explicit from/to relationships, Ref
targets, canvas nodes, directed connectors, bounds, colors and points. An
occurrence's mm_semanticObject can identify a reference whose to attribute
identifies the underlying object. Inventory counts include structural objects
and canvases. They are unsuitable as counts of editable concepts. No embedded
code, metamodel rules or images run. The preview uses rectangles, labels and
center lines. It omits decorations, most styles, precise anchors and some
connectors. Nested coordinate systems and other metamodels remain unverified.

## Create an editable project

Choose **ArchiMate model → Preview editable import**. Check the counts and
warnings, then choose **Open imported model**. Atlas follows native references,
prefixes source IDs with `biz-`, maps supported relationship suffixes (including
Use to Serving) and divides native coordinates by three based on the paired
[relationships sample](import-samples.md). Nested offsets are interpreted as
parent-relative. These are sample-based interpretations. Check the results.
Atlas recognizes StrategyCapability, CompositeGrouping, implementation and
migration aliases and the Realisation spelling. It follows allViewRef targets
through canvases and converts supported AbstractFolder records into [inventory
folders](model-inventory.md). Review composition conflicts and unresolved
cross-model references. ViewGraphic and ViewHyperlink records can be omitted.

The entire package is retained for recovery up to 20 MiB. Keep larger packages
yourself. If signed in, accepting a project also saves the retained package in
the cloud, including its other models.

For an Exchange-based migration with attachments, follow these steps.

1. Export one ArchiMate model from Enterprise Studio as ArchiMate Model Exchange
   XML, including the desired views. Open that file in Atlas and review the
   reported concepts, diagrams, conversion warnings and schema checks.
2. Use **Import** again to attach a [BPMN 2.0](https://www.omg.org/spec/BPMN/2.0.2/)
   XML file with diagram interchange, an SVG or a PNG. Choose linked elements
   and views. **References** reopens attachments and lets you change the links.
   For BPMN choose **Attach and edit** or open the process from **Views**. For DMN and other notations use SVG or PNG.
   SVG previews strip active content, external graphics and some styling.
   Original downloads retain all bytes, including any unsafe content.
3. Choose **Export → Atlas migration ZIP** to package Exchange XML, metadata,
   current BPMN diagrams, image files and links. Use **Editor JSON** for Atlas-specific
   settings and retained sources. **Original source** recovers an imported
   XML or ZIP even after edits. Removing a reference leaves the original ZIP
   and earlier backups intact.

The normal 20 MiB file and expanded ZIP limits apply. The limit includes the
manifest. A ZIP can contain at most 500 entries. Encoded attachments, retained
archives and editor data increase project size. Large projects can exceed the
server request limit or the JSON reimport limit. Keep the individual sources.
Attaching a reference to a cloud project saves its original with that project.

## Model BPMN processes in Atlas

Choose **Views → Add view**, select **BPMN process**, enter a name and choose
**Create view**. On a phone, open **Model** to reach Views. Each new process
starts with a start event. Hover over a directional arrow to see three common
types and click one to add it together with its flow. For an end event the
suggested flow points into the event. Click or tap the arrow itself to open
**Create and connect**. Choose a task, gateway or event, optionally enter a
name and choose **Create connection**. Undo removes both additions together.
To connect existing steps, drag an arrow to another step, or choose **Connect**
and select the source and target. Drop inside a shape for automatic placement
or near its outline for a fixed point. BPMN rules determine which flows are valid.

Right-click the process canvas and choose **Add element…** or drag a shape
from the palette. On touchscreens choose a shape and tap the canvas. Select a shape
or connector to edit its name or documentation in **Properties**. Use **Change
type** for BPMN variants. Select a flow to drag a segment, bend or endpoint,
or double-click the line to pin a point. Use **Connector routing** for the same
routing modes and attachment settings as ArchiMate. **Reroute view** recalculates
connections without moving steps. **Auto layout** supports flat processes.
Arrange pools, lanes, nested steps and attached events manually.
The process view name is a project label.
Renaming the view leaves the underlying process ID and name intact.

Use the view menu to rename, duplicate, link or remove a document. The
**References** dialog also provides access to links and the original source.
Atlas tracks edits in the same project history as ArchiMate. Switching views
keeps the active project and its storage location. No login is needed locally.

With the process open, **Export** defaults to BPMN XML. A document can contain
several diagrams. The diagram selector changes which one is visible and the
BPMN XML export includes them all. You can also choose a BPMN document from
**Export** while viewing an ArchiMate diagram. For a picture of one process,
open that diagram and choose SVG or PNG to download or copy it.
Editor JSON keeps both imported bytes and the latest
revision. BPMN XML and migration ZIP contain the latest revision. Review
warnings when opening third-party XML. Custom extensions and vendor-specific
styles may change when bpmn-js serializes a document.

## Optional Enterprise Studio metadata export

The [Enterprise Studio 3.0 scripting reference](https://manualzz.com/doc/38071863/bizzdesign-scripting-reference)
documents text output, modelobjects, modelviews, id, type and name. The
[export script](../scripts/enterprise-studio.script) uses these to create a
tab-separated inventory. It has not been run in Enterprise Studio. Confirm the
columns against a small sample in your installed version before migrating.

1. Create a folder. Save the Exchange file as `model.xml` there and put any
   additional .bpmn, .svg and .png files in a `references` subfolder.
2. Set the script's file parameter to a fresh absolute path ending in
   `objects.tsv` in this folder. Escape Windows backslashes. Enterprise Studio
   can overwrite existing output without asking. Run with text file output in
   the source model. Verify the UTF-8 header and exported IDs.
3. Run `python3 scripts/bizzdesign-package.py /path/to/folder migration.zip`.
   Import the resulting ZIP in Atlas. Link references in the editor and export
   the updated migration ZIP. Enterprise Studio IDs and Exchange IDs can differ.
   The packager stores the source inventory separately and never joins by name.

## Atlas migration ZIP v1

The root manifest.json uses UTF-8. All referenced files must be present once,
with safe relative paths. Additional entries are rejected. For example, with
model.xml and references/orders.bpmn present, use the following manifest.
Replace element and view IDs with identifiers from the Exchange file.

```json
{
  "format": "limosa-atlas-migration",
  "version": 1,
  "model": "model.xml",
  "metadata": {"source-3": {"type": "BusinessActor", "name": "Clerk"}},
  "references": [{
    "id": "ref-1",
    "name": "Orders.bpmn",
    "path": "references/orders.bpmn",
    "elementIds": ["actor-1"],
    "viewIds": ["view-1"]
  }]
}
```

Metadata is a snapshot keyed by source ID with string-valued fields. In the
absence of imported metadata Atlas uses element and relationship properties.
Reference IDs belong to the documents. Links target underlying elements and
views. Occurrence IDs stay in XML. Atlas validates Exchange exports with its
pinned XSD. ZIP v1 is an Atlas convention. Enterprise Studio re-import and
direct Horizzon synchronization have not been verified.

## Sample evidence

The following public files were checked locally. Neither vendor release numbers
nor permission to redistribute the packages were established. The committed
[fixtures](../fixtures/bizzdesign/) are fictional reductions.

| Source | Model records | Diagram records |
| --- | ---: | ---: |
| [BIAN .xmam](https://github.com/renedv2980/BIAN_BIZZDESIGN_XMAM/tree/5428cf8908ba8f8857ff5d1f8d77e83fb4a511e0) | 200 | 1369 |
| [Agile manifesto .xma](https://github.com/Continuous-DrivenArchitecture/adapter-xma/tree/cf722821e732ead499116d03b91931f693002812/tests/fixtures/agile-manifesto) | 1 | 3 |
| [Catalog .xma](https://github.com/Continuous-DrivenArchitecture/adapter-xma/tree/cf722821e732ead499116d03b91931f693002812/tests/fixtures/catalog) | 1 | 1 |
| [Relationships .xma](https://github.com/Continuous-DrivenArchitecture/adapter-xma/tree/cf722821e732ead499116d03b91931f693002812/tests/fixtures/relationships) | 1 | 1 |
| [SABSA .xma](https://github.com/Continuous-DrivenArchitecture/adapter-xma/tree/cf722821e732ead499116d03b91931f693002812/tests/fixtures/sabsa) | 1 | 38 |

The BIAN file is named 8.0 and internally labeled 9.0. It has nine embedded
metamodels, including DMN. A metamodel definition alone gives no evidence about
DMN XML export. The relationships sample showed five shapes and three lines
consistent with its XML. A [public BPMN example](https://github.com/dean-johnston-bzy/BizzDesign/blob/792d458e81aa0781ca854ac66858ffa8e048116f/UKROW_Underwriting/BPMN/UCO/exampleprocess_toreview.bpmn)
rendered in Chromium. Its producing tool is unconfirmed. No original vendor
screenshots or live vendor round trips were available for comparison.
