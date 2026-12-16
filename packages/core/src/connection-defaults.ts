/** Editorial starting choices; callers must supply the fully validated permitted types. */
export function defaultConnectionType(source: string) {
  return (
    (
      {
        BusinessActor: "BusinessRole",
        BusinessRole: "BusinessProcess",
        BusinessProcess: "BusinessService",
        BusinessFunction: "BusinessService",
        ApplicationComponent: "ApplicationService",
        ApplicationFunction: "ApplicationService",
        Node: "TechnologyService",
        TechnologyFunction: "TechnologyService",
      } as Record<string, string>
    )[source] ?? source
  );
}
export function defaultRelationship(
  source: string,
  target: string,
  permitted: string[],
) {
  const pair = `${source}:${target}`;
  const assignments = [
    "BusinessActor:BusinessRole",
    "BusinessRole:BusinessProcess",
    "BusinessRole:BusinessFunction",
    "ApplicationComponent:ApplicationFunction",
    "ApplicationComponent:ApplicationProcess",
    "Node:TechnologyFunction",
  ];
  const realizations = [
    "ApplicationComponent:ApplicationService",
    "ApplicationFunction:ApplicationService",
    "ApplicationProcess:ApplicationService",
    "BusinessProcess:BusinessService",
    "BusinessFunction:BusinessService",
    "Node:TechnologyService",
    "TechnologyFunction:TechnologyService",
    "Artifact:DataObject",
    "DataObject:BusinessObject",
  ];
  const preferred = assignments.includes(pair)
    ? "Assignment"
    : realizations.includes(pair)
      ? "Realization"
      : source.endsWith("Service") && permitted.includes("Serving")
        ? "Serving"
        : "Association";
  return permitted.includes(preferred)
    ? preferred
    : permitted.includes("Association")
      ? "Association"
      : (permitted[0] ?? "");
}
export const defaultElementName = (type: string) =>
  `New ${type
    .split(".")
    .pop()!
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .toLowerCase()}`;
