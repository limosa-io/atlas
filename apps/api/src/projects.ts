import type { Model } from "../../../packages/core/src/model.js";
import type { ProcessingRequest } from "../../../packages/processing/src/index.js";
import {
  applyCommands,
  type Command,
} from "../../../packages/core/src/commands.js";
import { emptyModel } from "../../../packages/core/src/model.js";
import {
  RepositoryError,
  type MutationMetadata,
  type Repository,
} from "./db.js";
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
    replace: (
      owner: string,
      id: string,
      revision: number,
      model: unknown,
      mutation?: MutationMetadata,
    ) => repo.save(owner, id, revision, model, mutation),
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
      const project = repo.get(owner, id);
      const view = emptyModel().views[0];
      view.labels.en = name;
      const commands: Command[] = [{ type: "putView", view }];
      if (project.revision !== revision)
        throw new RepositoryError(
          409,
          "revision-conflict",
          "A newer revision exists. Reload it or save your work as a copy.",
        );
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
