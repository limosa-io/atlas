# Grouping and nesting

Use **Group selection** to wrap selected occurrences. Shift-click selects several objects; the dialog's checkboxes also work on touch devices. Choose a visual frame, or an ArchiMate **Grouping** with Aggregation or Composition. A visual frame is a view object; a Grouping is a model element with explicit membership relationships. Aggregation permits shared members. Composition enforces a single whole per part and rejects cycles.

Use the **Container** selector or drag an object completely into a larger container's content area. The nesting dialog offers Composition, Aggregation, Assignment, Realization and Access only when the parent-to-child combination is permitted by the pinned relationship rules. The chosen relationship is created or reused in the model. **Visual containment only** changes geometry without creating a relationship. Existing relationships are never silently retyped.

The selected nesting relationship's line is hidden in that view. **Show nested relationship lines** reveals it. **Move out of container** retains the relationship and restores its line. Reparenting also retains old model relationships, so a change of Composition ownership must be made explicitly. Containers move with their descendants; nesting expands containers, and resize handles respect their contents. Copying a container includes its subtree. **Dissolve container in view** releases its children and retains the underlying model elements and relationships. Removing an occurrence normally removes its displayed subtree; it does not delete model elements.

**Analyze → Grouping relationship implications** reports compatible member-level combinations for relationships to or from a Grouping. Membership comes from explicit Composition/Aggregation relationships, not visual proximity. Nested group memberships are traversed with cycle protection. Unsupported combinations are marked as not applicable; no implied relationships are saved automatically. The report is bounded at 5,000 combinations, with the first 100 displayed. This is Grouping shorthand, not a general Appendix B derivation engine.

## Interchange

Exchange XML coordinates are absolute relative to the diagram (pinned `archimate3_Diagram.xsd`, `LocationGroup`); canonical and native Archi nested coordinates are relative to the parent. Conversion now translates between them. Exchange export translates diagrams with negative positions to the nonnegative coordinate space required by the XSD and rounds coordinates to integers.

Both formats retain nested structure and explicit model relationships. On import, one eligible relationship from parent to child can be identified as the nesting relationship; if several qualify, the importer reports the ambiguity and leaves their lines explicit. The editor's precise per-occurrence hidden-line preference is not a portable interchange feature: a visual-only choice with an eligible model relationship may be interpreted as semantic nesting after re-import. Original source recovery remains available. Actual vendor re-import remains an external acceptance check.

## References and scope

- [Open Group ArchiMate 101](https://archimate-community.pages.opengroup.org/workgroups/archimate-101/): examples of Composition, Assignment and Realization expressed with nesting, and the need to identify nonstandard nesting conventions.
- [Archi user guide](https://www.archimatetool.com/downloads/archi/Archi%20User%20Guide.pdf): container editing and automatic relationship management retain semantic relationships while hiding or restoring their visual connections.
- [Marc Lankhorst on Grouping and Junctions](https://bizzdesign.com/blog/archimater-30-grouping-and-junctions): Grouping membership, Composition versus Aggregation, and member-level shorthand only where the relationship is valid.
- [Pinned Archi 3.2 rules](../fixtures/archi-rules/README.md): permitted concept pairs and junction checks.

These references were checked on 2026-12-09. Authorized C226 full-text review remains outstanding. This editor supports parent-to-child semantic nesting; it does not automatically infer reversed relationships, associate relationships with other relationships, or implement arbitrary viewpoint-specific nesting conventions. General relationship derivation and full notation conformance remain separate release gates.
