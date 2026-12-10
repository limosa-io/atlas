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
