export function edgeNotation(
  concept?: string,
  accessType?: string,
  isDirected?: boolean,
) {
  return {
    dash: [
      "Realization",
      "Flow",
      "Influence",
      "Include",
      "Extend",
      "Dependency",
      "ReturnMessage",
      "InterfaceRealization",
    ].includes(concept ?? "")
      ? "6 4"
      : concept === "Access"
        ? "2 3"
        : undefined,
    end:
      concept !== "Annotation" &&
      ![
        "Composition",
        "Aggregation",
        "Link",
        "CommunicationPath",
        "Connector",
      ].includes(concept ?? "") &&
      (concept !== "Association" || isDirected) &&
      (concept !== "Access" ||
        ["Write", "ReadWrite"].includes(accessType ?? "")),
    start:
      ["Composition", "Aggregation", "Assignment"].includes(concept ?? "") ||
      (concept === "Access" &&
        ["Read", "ReadWrite"].includes(accessType ?? "")),
    endShape: [
      "Realization",
      "Specialization",
      "Generalization",
      "InterfaceRealization",
    ].includes(concept ?? "")
      ? "openTriangle"
      : ["Assignment", "Triggering", "Flow", "Message"].includes(concept ?? "")
        ? "triangle"
        : "arrow",
    startShape: ["Composition", "Aggregation"].includes(concept ?? "")
      ? "diamond"
      : concept === "Assignment"
        ? "circle"
        : "arrow",
    filledDiamond: concept === "Composition",
  };
}
