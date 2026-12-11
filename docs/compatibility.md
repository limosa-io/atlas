# File compatibility

| Format / behavior                     | Automated coverage                                                   | Limit                                                                                                    |
| ------------------------------------- | -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Model Exchange XML                    | Official XSD validation; semantic and supported layout round trips   | XSD does not validate Appendix B relationship legality                                                   |
| Native Archi XML                      | Local import/edit/export/re-import tests                             | Actual Archi application re-import remains unverified                                                    |
| Native Archi ZIP                      | Model XML and retained image assets; bounded extraction              | Images use canvas placeholders; edited image semantics need more coverage                                |
| Repeated occurrences and nested nodes | Stable references, IDs, nesting relationships and translated absolute/relative geometry in fixtures                      | External tool verification remains; ambiguous nesting retains explicit lines (see grouping-and-nesting.md)                                      |
| Multilingual labels/documentation     | Canonical records and exchange XML                                   | Native export selects one display name and joins documentation                                           |
| Properties                            | Element/model/relationship key-value round trips                     | Typed or multilingual property values are simplified                                                     |
| Styles and bendpoints                 | Basic color and bendpoint fixtures                                   | Advanced fonts, router hints, target-relative native bendpoints need further verification                |
| Folders/organizations                 | Source retained; exchange organizations retained                     | Edited native exports preserve existing folder IDs and hierarchy; cross-format folder mapping incomplete |
| Unsupported extensions                | Original XML retained; unchanged same-format export preserves source | Edited exports may omit unsupported fields; acknowledgement required                                     |
| SVG and PNG                           | Browser download of escaped vector geometry                          | Simplified rendering; does not yet reproduce every notation marker and style                             |
| BlueDolphin                           | Exchange files only                                                  | No representative live import/export verification                                                        |
| Bizzdesign                            | Exchange files only                                                  | No representative live import/export verification                                                        |

Do not label vendor compatibility as verified until an actual export has been imported into that vendor's tool and inspected. Proprietary vendor-native formats are outside scope.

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
