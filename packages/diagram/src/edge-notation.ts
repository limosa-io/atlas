export function edgeNotation(
  concept?: string,
  accessType?: string,
  isDirected?: boolean,
) {
  return {
    dash: ["Realization", "Flow", "Influence"].includes(concept ?? "")
      ? "6 4"
      : concept === "Access"
        ? "2 3"
        : undefined,
    end:
      concept !== "Annotation" &&
      !["Composition", "Aggregation"].includes(concept ?? "") &&
      (concept !== "Association" || isDirected) &&
      (concept !== "Access" ||
        ["Write", "ReadWrite"].includes(accessType ?? "")),
    start:
      ["Composition", "Aggregation", "Assignment"].includes(concept ?? "") ||
      (concept === "Access" &&
        ["Read", "ReadWrite"].includes(accessType ?? "")),
    endShape: ["Realization", "Specialization"].includes(concept ?? "")
      ? "openTriangle"
      : ["Assignment", "Triggering", "Flow"].includes(concept ?? "")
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
