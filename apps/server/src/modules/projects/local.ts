import { realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
import { git } from "../../git.ts";
import { ApiError } from "../../http.ts";
import { type LocalOrigin, type LocalRepoRef, parseOrigin } from "./model.ts";

export interface LocalRepos {
	/**
	 * Reads the Git repo that holds `path`, expanding a leading `~` to the server's home folder.
	 * A subfolder resolves to its repo's top level. Throws `folder_unavailable` with what to do when
	 * the path is missing, is not a folder, is not in a Git repo, has no commits, or has a detached HEAD.
	 * It only reads: it never writes to the folder or its repo.
	 */
	resolve(path: string): Promise<LocalRepoRef>;
	/** How many changes `git status --porcelain` lists in the repo's folder, untracked files included. Only reads. */
	uncommitted(repo: LocalRepoRef): Promise<number>;
	/**
	 * What the `origin` remote of the repo at `path` names. It reads Git's config and nothing else: it runs
	 * no hook, contacts no remote, and never writes to the folder. Rejects with what to do when the folder
	 * or its repo cannot be read.
	 */
	origin(path: string): Promise<LocalOrigin>;
}

export function createLocalRepos(deps: {
	/** The GitHub host's clone root, as in `GitHubConfig`. */
	readonly serverUrl: URL;
}): LocalRepos {
	const origin = async (path: string): Promise<LocalOrigin> => {
		await stat(path).catch(() => {
			throw new Error(
				`Honeypot can't read the folder ${path}. Put it back or detach it from its project, then sync.`,
			);
		});
		const remotes = await read(path, ["remote"]).catch((error: Error) => {
			throw new Error(
				`Honeypot can't read the Git repository at ${path} (${error.message}). Fix what git reports, then sync.`,
			);
		});
		if (!remotes.split("\n").includes("origin")) return { kind: "none" };
		return parseOrigin(
			await read(path, ["remote", "get-url", "origin"]),
			deps.serverUrl,
		);
	};
	return {
		origin,

		async resolve(input) {
			const path = resolve(
				input === "~" || input.startsWith("~/")
					? join(homedir(), input.slice(1))
					: input,
			);
			const found = await stat(path).catch((error: unknown) => {
				throw unavailable(
					isCode(error, "ENOENT") || isCode(error, "ENOTDIR")
						? `There's no folder at ${path}. Check the path, then add it.`
						: `Honeypot can't read ${path}. Give the server's user access to it, then add it.`,
				);
			});
			if (!found.isDirectory()) {
				throw unavailable(
					`${path} is a file, not a folder. Give the folder that holds the repo.`,
				);
			}
			const top = await read(path, ["rev-parse", "--show-toplevel"]).then(
				(shown) => realpath(shown),
				(error: Error) => {
					throw unavailable(
						/not a git repository/i.test(error.message)
							? `${path} isn't a Git repository. Run git init and commit, then add it.`
							: `Honeypot can't read the Git repository at ${path} (${error.message}). Fix what git reports, then add it.`,
					);
				},
			);
			await read(top, ["rev-parse", "--verify", "--quiet", "HEAD"]).catch(
				() => {
					throw unavailable(
						`${top} has no commits yet. Commit once, then add it.`,
					);
				},
			);
			const branch = await read(top, [
				"symbolic-ref",
				"--quiet",
				"--short",
				"HEAD",
			]).catch(() => {
				throw unavailable(
					`${top} has a detached HEAD. Check out the branch that runs should start from, then add it.`,
				);
			});
			return {
				kind: "local",
				path: top,
				name: basename(top) || top,
				defaultBranch: branch,
				// A remote that cannot be read does not refuse the folder. The next issue sync reads it again and says why.
				...(await origin(top).then(
					(named) => ({ origin: named }),
					() => ({}),
				)),
			};
		},

		async uncommitted(repo) {
			const status = await read(repo.path, ["status", "--porcelain"]);
			return status === "" ? 0 : status.split("\n").length;
		},
	};
}

/** `GIT_OPTIONAL_LOCKS=0` stops even a read such as `git status` from refreshing the repo's index. */
function read(cwd: string, args: readonly string[]): Promise<string> {
	return git(cwd, args, { env: { GIT_OPTIONAL_LOCKS: "0" } });
}

function unavailable(message: string): ApiError {
	return new ApiError({ code: "folder_unavailable", message });
}

function isCode(error: unknown, code: string): boolean {
	return error instanceof Error && "code" in error && error.code === code;
}
