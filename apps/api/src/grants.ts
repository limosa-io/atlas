import type { Repository } from "./db.js";
import type { Grant } from "./oauth.js";
export function grantRepository(repo: Repository) {
  return {
    addProject(grant: Grant, projectId: string) {
      grant.projects.push(projectId);
      repo.db
        .prepare("UPDATE oauth_grants SET projects=? WHERE id=?")
        .run(JSON.stringify(grant.projects), grant.id);
    },
  };
}
