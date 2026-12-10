# ArchiMate 3.2 relationship rules

Retrieved 2026-12-09 from the MIT-licensed [Archi project](https://github.com/archimatetool/archi). The XML explicitly declares version 3.2. Files are pinned locally (normalized LF); SHA256SUMS records their contents. License.txt contains the upstream license.

| File | Upstream path | Git blob SHA |
| --- | --- | --- |
| relationships.xml | com.archimatetool.model/model/relationships.xml | 5ec8c5f52a1de982f93838a28dcf1766c5e4f7ca |
| relationships-keys.xml | com.archimatetool.model/model/relationships-keys.xml | 599cef0c2f7642eb32d9774dfe8e040467acfd66 |
| ArchimateModelUtils.java | com.archimatetool.model/src/com/archimatetool/model/util/ArchimateModelUtils.java | 5bd0666641b4efafa1ecb1e779e2211d730caaac |
| RelationshipsMatrix.java | com.archimatetool.model/src/com/archimatetool/model/util/RelationshipsMatrix.java | 795547d24fafa5f81b29296466b2c852071b321d |
| LICENSE.txt | License.txt | 251f6d8bb3ffd4ead9d6ead885d67310cad6e458 |

Run `node scripts/generate-relationship-rules.mjs` to regenerate the TypeScript matrix. Tests compare all element pairs to the pinned XML and exercise all eleven types. And/Or junctions share the Junction row. Junction connections must share a type and permit the concrete directed endpoints, including chains; incoming Grouping/Location composition and aggregation are containment exceptions.

The picker, reconnect controls and atomic command engine use these rules. Notes, view groups and unknown types cannot be endpoints. Existing invalid imports remain editable without adding new violations; analysis reports them. Relationship-to-relationship connections are outside this element-connection editor. The matrix includes permitted combinations, not proofs of derived relationships. This is implementation parity with Archi's 3.2 rules, not a claim of independent C226 certification or complete formal derivation.

Native Access encoding is verified against [IAccessRelationship.java](https://github.com/archimatetool/archi/blob/master/com.archimatetool.model/src/com/archimatetool/model/IAccessRelationship.java): 0 = Write (default), 1 = Read, 2 = unspecified Access, 3 = ReadWrite. The canonical model uses exchange-format names.
