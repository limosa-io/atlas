# Bizzdesign migration

## Inspect a package

Use **Import → Migrate from BizzDesign** to open an XML-based .xma or
.xmam file locally. XML recovery files (.bk1 and .autosave) use the same
content checks. ZIP discovery recognizes one native package and optional
companions within the normal archive limits. Atlas reads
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

Choose a **Primary model** and optionally include other models. Select
**Choose diagrams** to restrict the visible diagrams while keeping semantic
dependencies. Atlas follows recognized links between diagrams in the selected
models, including links between UML and ArchiMate. The review explains when
linked diagrams are included automatically or a target model is missing.
The folder selector includes diagrams in nested folders. Leave
every diagram unchecked to include all diagrams. **Review ArchiMate type
mappings** lets you override interpretations for this migration and save
named profiles on this device. Native updates keep the original classes.
New packages use the mapped classes.

For other metamodels with recognizable diagram geometry, Atlas can create
generic objects for visible semantic records and generic associations for
recognized links. The original type stays in the object properties. This
conversion does not interpret custom metamodel rules. Keep generic edits in
the Atlas project. Native updates leave these source models unchanged.

Add BPMN, DMN, images or supporting documents under **Companion
files**. The report lists each selected or excluded model and diagram and
the outcome for each companion. Choose **Preview editable import**. Check the counts and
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

Atlas retains packages up to 20 MiB in the project for recovery. Signed-in
imports upload those sources, including other models and attachments. Larger
packages stay in a separate IndexedDB database on the importing device.
Moving the project to another device does not transfer a large native
original. Keep a separate backup.

## Export a native package

Choose **Export → BizzDesign Enterprise Studio**. Update is the default
action for imported packages. Original returns the retained bytes independently
of model edits. Update compares the project with its import, keeps native
IDs and replaces only the selected model fragments. The serializer can
normalize whitespace, namespace declarations and attribute quoting inside
edited fragments. Structural conflicts such as duplicate IDs and unresolved
local references block edited output. Unchanged packages can still be recovered.

Create writes an experimental MM_Document 2.0 package using external
metamodels (.xma) or supplied definitions (.xmam). For an embedded package,
select **Use Enterprise Studio template** or reuse a retained .xmam.
Atlas replaces the template model package, including its models and user
settings. Other storage units and definitions can remain in the file.
Check permissions and inspect the template for confidential data before
sharing it. Atlas does not supply or execute vendor definitions. New downloads
have distinct names. Do not select the original as the save destination.

The sample-based profile supports common ArchiMate structures, class
diagrams, and experimental process and decision graphs. It maps semantic
objects separately from view references and graphics. Atlas can create links
between UML and ArchiMate views and update links targeting existing views.
For links to a newly added view in another model, use Create. The profile uses
integer record IDs, SemanticModule and GraphicalModule, the ArchiMate3.0
namespace and a 3:1 coordinate scale. See [sample evidence](import-samples.md).
The native BPMN and DMN graph mappings use type and field names observed
in BIAN definitions and fictional test graphs. No populated vendor BPMN
or DMN package was available. Task variants, lane membership, extension
values, decision tables, services and executable expressions can be lost.
Use the BPMN and DMN XML exports to exchange these documents separately.

Review the reported changes and omissions before downloading. The counts
refer to records identified by the adapter. Profiles, typed members,
advanced labels, exact anchor geometry, unsupported relationship classes,
folder membership, native cross-model references and custom metamodels are
incomplete. The checker cannot establish every vendor-specific invariant.
A successful internal round trip does not verify Enterprise Studio. Test
a disposable copy by opening, editing, saving and reopening it in the target
version before operational use.

## Enterprise Studio acceptance checks

All MM_Document 2.0 output is experimental. Record results separately for
each Enterprise Studio build, installed metamodel version and notation.
Use disposable test packages and preserve the original files and digests.

| Workflow | Check in Atlas | Check in the target Enterprise Studio build |
| --- | --- | --- |
| Unchanged import | Compare the download digest with the input after saving and reopening the project | Open a copy to confirm the source is supported |
| Update | Rename a shared object, edit its documentation, add and remove a relationship and move a shape | Check both occurrences, the relationship endpoints, diagram geometry, unrelated models, profiles and attachments |
| Create | Generate a new .xma and a separate .xmam using a matching template | Open each package and check diagrams, folders and metamodel resolution |
| Return | Reimport the files saved by Enterprise Studio | Edit and save each package under a new name, then close and reopen it before returning it to Atlas |

Record any repair prompts, missing objects, renumbered references and layout
changes. Compare object names, properties, endpoints, view links, occurrence
counts, bounds and connector points with the expected changes. Keep the
profile experimental until the target build completes the open, edit, save
and reopen checks. The command-line benchmark covers Atlas only.

## Benchmark

Run `npx tsx scripts/benchmark-bizzdesign.ts /path/to/BIAN.xmam` with the
pinned public package listed in [sample evidence](import-samples.md).
The script checks its digest, model and diagram counts, the ArchiMate
inventory, a UML link to an ArchiMate view, unchanged bytes, refusal of edited output with pre-existing
unresolved references and a new embedded UML package using the retained
metamodels. It also checks generation and re-import of a mixed architecture,
process and decision package from fictional content. No third-party package
is included in this repository.

For the desktop browser regression, start the shared development server and run

```sh
ATLAS_BIAN_FILE=/path/to/BIAN.xmam npm run test:browser -- multi-notation.spec.ts --project=desktop -g 'BIAN original'
```

This imports the first architecture model with 8,813 elements, 18,444
relationships and 592 views. It reloads the project immediately, checks the
recovered view count and compares the SHA-256 digest of the downloaded
original with the pinned file. The sidebar loads objects in batches of 60
per layer. Search covers all objects. This benchmark does not exercise editing
all 200 models at once.

## Exchange with attachments

For an Exchange-based migration with attachments, follow these steps.

1. Export one ArchiMate model from Enterprise Studio as ArchiMate Model Exchange
   XML, including the desired views. Open that file in Atlas and review the
   reported concepts, diagrams, conversion warnings and schema checks.
2. Use **Import** again to attach a [BPMN 2.0](https://www.omg.org/spec/BPMN/2.0.2/)
   XML file with diagram interchange, an SVG or a PNG. Choose linked elements
   and views. **References** reopens attachments and lets you change the links.
   For BPMN choose **Attach and edit** or open the process from **Views**. For decisions choose **Attach and edit** on a DMN 1.3 XML file.
   SVG previews strip active content, external graphics and some styling.
   Original downloads retain all bytes, including any unsafe content.
3. Choose **Export → Atlas migration ZIP** to package the project, metadata,
   original documents, current edits and links. **Editor JSON** also keeps Atlas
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
or near its outline for a fixed point. Atlas checks sequence flow direction and process ownership.

Right-click the process canvas and choose **Add element…** or drag a shape
from the palette. On touchscreens choose a shape and tap the canvas. Select a shape
or connector to edit its name or documentation in **Properties**. Use **Change
type** for BPMN variants. Select a flow to drag a segment, bend or endpoint,
or double-click the line to pin a point. Use **Connector routing** for the same
routing modes and attachment settings as ArchiMate. **Reroute view** recalculates
connections without moving steps. **Auto layout** supports flat processes.
Use the source tool for pools, lanes, nested steps and attached events.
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
styles may display differently in Atlas. Keep the original file for comparison.

## Optional Enterprise Studio metadata export

The [Enterprise Studio 3.0 scripting reference](https://manualzz.com/doc/38071863/bizzdesign-scripting-reference)
documents text output, modelobjects, modelviews, id, type and name. The
[export script](../scripts/enterprise-studio.script) uses these to create a
tab-separated inventory. It has not been run in Enterprise Studio. Confirm the
columns against a small sample in your installed version before migrating.

Save the inventory as a separate record for comparison. Enterprise Studio IDs
and Exchange IDs can differ.

## Atlas migration ZIP v3

Atlas migration ZIPs require a version 3 manifest pointing to `project.json`. This file contains current document trees, model memberships, semantic IDs, occurrences, views, links and embedded source metadata. Original reference bytes live under `documents/`. The 20 MiB and 500-entry limits apply. Oversized native originals stay on the importing device. Save those originals separately.

Atlas validates Exchange exports with its pinned XSD. Enterprise Studio
re-import and direct Horizzon synchronization have not been verified.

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
