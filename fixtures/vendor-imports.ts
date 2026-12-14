import { zipSync, strToU8 } from "fflate";
import Database from "better-sqlite3";
export const workbook = zipSync({
  "xl/workbook.xml": strToU8("<workbook/>"),
  "xl/worksheets/sheet1.xml": strToU8(
    "<worksheet><sheetData>" +
      [
        [
          "id",
          "type",
          "name",
          "owner",
          "relApplicationToProvider:displayName",
          "relApplicationToProvider:id",
          "relApplicationToProvider:description",
        ],
        ["a", "Application", "Library", "Alex", "Studio", "b", "Hosting"],
        ["b", "Provider", "Studio"],
        ["c", "Provider", "Studio"],
        ["d", "Application", "Index", "Sam", "Studio"],
      ]
        .map(
          (row) =>
            "<row>" +
            row
              .map(
                (v, i) =>
                  `<c r="${String.fromCharCode(65 + i)}1" t="inlineStr"><is><t>${v}</t></is></c>`,
              )
              .join("") +
            '<c r="H1"><f>1+2</f><v>3</v></c></row>',
        )
        .join("") +
      "</sheetData></worksheet>",
  ),
});
export const blue = zipSync({
  "view.xml": strToU8(
    `<model identifier="m" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><name>Map</name><views><diagrams><view identifier="v"><name>Map</name><node xmlns:b="http://bluedolphin.valueblue.nl/" xsi:type="b:Shape" identifier="s" x="30" y="40" w="180" h="90" nameinternal="BD_shapes_av_Circle"><label>Start</label><style><fillColor r="40" g="50" b="60"/></style></node></view></diagrams></views></model>`,
  ),
});
const tables = {
  t_package: [
    { Package_ID: "1", Name: "Library", Parent_ID: "0", ea_guid: "{pkg}" },
  ],
  t_object: ["BusinessActor", "BusinessProcess"].map((type, i) => ({
    Object_ID: String(i),
    Object_Type: "Class",
    Name: type,
    Note: "",
    Package_ID: "1",
    Stereotype: i ? "" : "ArchiMate_" + type,
    ea_guid: "{obj" + i + "}",
    ParentID: "0",
  })),
  t_xref: [
    {
      Name: "Stereotypes",
      Client: "{obj1}",
      Description: "Name=ArchiMate_BusinessProcess;",
    },
  ],
  t_connector: [
    {
      Connector_ID: "4",
      Connector_Type: "Association",
      Name: "Assigned",
      Direction: "Source -> Destination",
      Notes: "",
      Start_Object_ID: "0",
      End_Object_ID: "1",
      Stereotype: "ArchiMate_Assignment",
      ea_guid: "{rel}",
    },
  ],
  t_diagram: [
    {
      Diagram_ID: "5",
      Package_ID: "1",
      Name: "Staff",
      Notes: "",
      ea_guid: "{view}",
    },
  ],
  t_diagramobjects: [0, 1, 0].map((n, i) => ({
    Diagram_ID: "5",
    Object_ID: String(n),
    RectTop: "-80",
    RectLeft: String(200 * i),
    RectRight: String(200 * i + 110),
    RectBottom: "-130",
    ObjectStyle: "DUID=" + i + ";",
    Instance_ID: String(i),
  })),
  t_diagramlinks: [
    {
      DiagramID: "5",
      ConnectorID: "4",
      Geometry: "",
      Style: "SOID=2;EOID=1;",
      Hidden: "FALSE",
      Path: "370:-160;",
      Instance_ID: "2",
    },
  ],
};
export const sparx = strToU8(
  '<Package name="Library">' +
    Object.entries(tables)
      .map(
        ([name, rows]) =>
          `<Table name="${name}">` +
          rows
            .map(
              (row) =>
                "<Row>" +
                Object.entries(row)
                  .map(([k, v]) => `<Column name="${k}" value="${v}"/>`)
                  .join("") +
                "</Row>",
            )
            .join("") +
          "</Table>",
      )
      .join("") +
    "</Package>",
);
export function qea() {
  const db = new Database(":memory:");
  try {
    for (const [name, rows] of Object.entries(tables)) {
      db.exec(
        "CREATE TABLE " + name + "(" + Object.keys(rows[0]).join(",") + ")",
      );
      for (const row of rows)
        db.prepare(
          "INSERT INTO " +
            name +
            " VALUES(" +
            Object.keys(row)
              .map(() => "?")
              .join(",") +
            ")",
        ).run(...Object.values(row));
    }
    return db.serialize();
  } finally {
    db.close();
  }
}
