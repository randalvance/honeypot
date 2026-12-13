import type { RepoRef } from "@honeypot/server/api";

/** The server's repo key: `owner/name` for a GitHub repo and the path for a folder. The UI names a repo by it. */
export function repoKey(repo: RepoRef): string {
	return repo.kind === "github" ? `${repo.owner}/${repo.name}` : repo.path;
}
