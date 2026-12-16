import {
  compileDiagramPatch,
  type DiagramPatch,
} from "../../../packages/core/src/agent-diagram.js";
import type { Model } from "../../../packages/core/src/model.js";
import type { ProcessingRequest } from "../../../packages/processing/src/index.js";
import {
  applyCommands,
  type Command,
} from "../../../packages/core/src/commands.js";
import { emptyModel } from "../../../packages/core/src/model.js";
import { RepositoryError, type Repository } from "./db.js";
import { processModel } from "./processing.js";

/** Owns project use cases; transports enforce their session/grant permissions. */
export function projectService(
  repo: Repository,
  process: (
    request: Extract<ProcessingRequest, { type: "routeCommands" }>,
  ) => Promise<Model> = processModel,
) {
  function current(owner: string, id: string, revision: number) {
    const project = repo.get(owner, id);
    if (project.revision !== revision)
      throw new RepositoryError(
        409,
        "revision-conflict",
        "A newer revision exists. Reload the model before editing.",
      );
    return project;
  }
  return {
    create: repo.create,
    replace: repo.save,
    async apply(
      owner: string,
      id: string,
      revision: number,
      commands: Command[],
      actor: string,
    ) {
      const project = current(owner, id, revision);
      const routed = await process({
        type: "routeCommands",
        model: project.model,
        commands,
      });
      // The repository rechecks revision inside the final write transaction.
      // Preserve the existing audit payload for this tool.
      return repo.save(owner, id, revision, routed, { actor });
    },
    createView(
      owner: string,
      id: string,
      revision: number,
      name: string,
      actor: string,
    ) {
      const project = current(owner, id, revision);
      const view = emptyModel().views[0];
      view.labels.en = name;
      const commands: Command[] = [{ type: "putView", view }];
      return repo.save(
        owner,
        id,
        revision,
        applyCommands(project.model, commands),
        { actor, payload: commands },
      );
    },
  };
}

/** The preview and persisted paths use the same validated, routed candidate. */
export async function prepareDiagram(
  model: Model,
  diagram: DiagramPatch,
  layout = false,
) {
  const commands = compileDiagramPatch(model, diagram);
  if (layout) {
    const draft = applyCommands(model, commands);
    const view = await processModel({
      type: "layout",
      view: draft.views.find((v) => v.id === diagram.view.id)!,
      elements: draft.elements,
      strategy: "archimate",
    });
    commands.push({ type: "putView", view });
  }
  return {
    commands,
    candidate: await processModel({ type: "routeCommands", model, commands }),
  };
}
