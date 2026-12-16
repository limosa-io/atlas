# Model inventory

Open **Inventory** in the workspace sidebar. On a small screen, open navigation first. Changes use the project’s undo history. Save an Editor JSON copy to retain field definitions, saved filters, detail links and template settings across projects.

The tabs group model records and views, folders and fields, then matrix, roadmap and comparison tools. When the tabs extend beyond the dialog, swipe or use the chevrons to reveal more. With a tab focused, use Left and Right to switch sections, Home for Elements or End for Compare.

## Edit records and relationships

- **Elements** and **Relationships** let you edit records across views. Choose columns, sort, filter or group rows and save the filter for reuse. Apply a property to up to 5,000 selected records at a time. Create a diagram from up to 500 selected elements.
- **Fields** defines text, number, currency, date, choice and Boolean properties by type. Set a default for new records or mark a value required. Review existing values here after changing a definition. Values remain strings in the model.
- **Matrix** shows directed relationships between the chosen row and column types. Inspect the links in a cell before deleting one. A deletion affects the model and all its views. Matrix export supports up to 250,000 cells.

## Organize and navigate

Use **Folders** to build a hierarchy and move records. A move changes where the record is listed. Its occurrences keep their positions. Imported folder structures are normalized. Check mixed content, ordering, root items and Archi folder categories after XML export.

Select an element and open **Detail view** in the inspector to link or create a diagram. Double-click a linked occurrence to follow it. Use Back, Forward or the desktop breadcrumbs to retrace your steps. **Views** lists incoming and outgoing links. Mark the current diagram as a template to reuse its latest layout. Copies have their own occurrences and share the original model records.

Use **Annotations and links** in the view editor for decorative shapes and icons. Rotation and opacity affect the drawing. Selection bounds remain rectangular.

## Plan changes

In **Roadmap**, select properties for start, end and phase. The defaults are `Start`, `End` and `Lifecycle`. Enter dates as `YYYY-MM-DD`. Leave the end empty for a milestone. Choose month, quarter or year and compare two dates to see what starts or ends. Check dependencies before saving a diagram snapshot. The timeline recalculates from properties. Saved diagrams retain their original bars. Snapshots support 500 rows and 240 periods.

## Review a new file

Use **Compare** with another model or an Atlas CSV or Excel inventory. For custom LeanIX or Bizzdesign mappings, import into a separate project first and compare its Editor JSON. Match on stable IDs. Include `id`, `type`, `name`, optional `documentation` and `property.*` columns. Relationships also need `source` and `target` IDs. Blank IDs create new records. CSV export escapes formula-like values and Excel export writes text cells.

Select up to 5,000 additions and updates per batch. Include new endpoints before adding their relationships. Updates cover names, documentation and properties. Review type and endpoint conflicts manually. Missing records stay in the model, and comparison leaves diagram geometry alone. A partial inventory can list many records as missing.
