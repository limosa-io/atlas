# Import sample evidence

Checked locally on 14 December 2026. Redistribution permission for these
specific files has not been established. No vendor files are included.
[Reduced fixtures](../fixtures/vendor-imports.ts) and the [Orders package](../fixtures/bizzdesign/orders.xma)
are fictional. Hashes identify the downloaded bytes, including ZIP wrappers.

| Source and provenance | SHA-256 | Observed conversion |
| --- | --- | --- |
| [Community paired Archi model](https://github.com/Continuous-DrivenArchitecture/adapter-xma/blob/cf722821e732ead499116d03b91931f693002812/tests/fixtures/relationships/relaciones.archimate) | `9acc5534d2412df004a28c36aa46cb80909ac21dbd5c66847e8ec6f64ff566cc` | 5 elements, 3 relationships, 1 view |
| [Community paired Bizzdesign package](https://github.com/Continuous-DrivenArchitecture/adapter-xma/blob/cf722821e732ead499116d03b91931f693002812/tests/fixtures/relationships/relaciones.xma) | `a555a2d2f0ffc8ada7caff9c224696853581bd88423c5618fb4f9875bbd6a7f2` | Same counts, all five rectangles and the bend at (96, 300) match Archi after scaling |
| [BIAN community package](https://github.com/renedv2980/BIAN_BIZZDESIGN_XMAM/tree/5428cf8908ba8f8857ff5d1f8d77e83fb4a511e0) | `f35c96d12d4f282a6dafda9d24b7b81afc321b0b30b84e503440d7c741edc9ef` | 200 models, 1,369 diagrams. First of two ArchiMate models produced 8,813 elements, 18,444 relationships and 592 views with conversion and validation warnings |
| [Zero Trust community Sparx XML](https://github.com/brusselsdude/zerotrustarchitecture/blob/main/ZeroTrustArchitecture.xml) | `82416a3b5260ca864aab3236a7bd57efaa1ee4c650fc6affd0a250632e0b9152` | 38 elements, 4 typed relationships, 15 views. 64 other connectors lacked recognized stereotypes |
| [NAPCORE FRAME repository](https://github.com/NAPCORE/NAP-Reference-Architecture/blob/991290f823b29b283a30080efc0c884fe8deb3c4/releases/2.0.0/model/NRA.qea) | `f92cf18b9f5a66b870834946de12b97edecbcb4e733f65e3e31842ee249364a0` | Read repository tables, rejected unsupported stereotypes |
| [BlueDolphin ISO 27001 ZIP](https://help.bluedolphin.io/en/articles/11967582-iso27001-management-system-template) | `dba2a4f0a8a8bbb5d916e215673190740a1c3bdf4983b4bae1f1b13d56847910` | 63 elements, 79 relationships, 88 nodes. Review reported relationship errors |
| [BlueDolphin Roadmap ZIP](https://help.bluedolphin.io/en/articles/11967586-roadmap) | `cea88c4561b6f5b463ca227b504f0633c612f2494b9e883476e742e944489ca2` | 76 nodes, no semantic elements |
| [BlueDolphin Business Model Canvas ZIP](https://help.bluedolphin.io/en/articles/11967587-business-model-canvas) | `40dc04b0a9c4dc94db9013e39172a8f4e282783e93573448603d77dd00d35141` | 60 nodes, no semantic elements |
| [SAP LeanIX relationship template](https://github.com/SAP-samples/leanix-scripts/blob/master/importRelationsAndAttributesFromLeanIXExcel/run_files/Template.xlsx) | `e3f667224fb711dd4d01dcb86c5518e73ba0c7e2746be1d434abb71fe3dc4b0f` | Default mapping gave 1 repeated project, 14 inferred target applications and 39 links |

Each converted sample above passed the pinned Exchange XSD after changing the
model name and rebuilding Exchange XML. These checks cover adapter output.
They do not establish original layout equivalence, semantic validity, full
workspace compatibility or successful import by any vendor application.
