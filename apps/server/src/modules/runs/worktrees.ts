import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { devNull } from "node:os";
import { dirname, join, resolve } from "node:path";
import { git, gitConfig } from "../../git.ts";
import type { MinionSummary } from "../agents/model.ts";
import { type RepoRef, repoKey } from "../projects/model.ts";
import { type RunId, runBranch } from "./model.ts";

export interface Worktree {
	readonly path: string;
	readonly branch: string;
	readonly scratch: string;
	/**
	 * The minion as author and committer, with the email `<minionId>@minions.honeypot.invalid`,
	 * and `commit.gpgsign=false`. Git prefers these variables over the developer identity that the dev container exports.
	 */
	readonly env: Readonly<Record<string, string>>;
	/**
	 * Stages every change and commits it as one commit on the run's branch. A clean tree commits nothing.
	 * Throws when HEAD is not the run's branch. Resolves with the branch tip, which is the base when the tree was clean.
	 * Shutdown does not abort it: it is local and fast, and a seal that cannot be cut short keeps the recorded
	 * state consistent with the branch.
	 */
	commitAll(message: string): Promise<string>;
}

export interface Worktrees {
	locate(runId: RunId): { readonly path: string; readonly branch: string };
	/**
	 * Fetches the repo's default branch into Honeypot's bare clone, then adds the run's worktree on a new branch cut from it.
	 * A GitHub repo fetches from GitHub and a local repo from its folder, so a run starts from the last commit and
	 * never sees uncommitted changes. Opens on one repo run one at a time, and a failed open does not block the next.
	 */
	open(
		runId: RunId,
		repo: RepoRef,
		minion: MinionSummary,
		signal: AbortSignal,
	): Promise<Worktree>;
}

export function createWorktrees(deps: {
	readonly dir: string;
	readonly serverUrl: URL;
}): Worktrees {
	// Git resolves a relative path against each subprocess's own directory, so one absolute base keeps
	// every path meaning one place.
	const dir = resolve(deps.dir);
	const serverRoot = deps.serverUrl.href.endsWith("/")
		? deps.serverUrl
		: new URL(`${deps.serverUrl.href}/`);
	// Concurrent `git worktree add` on one clone can read a sibling's half-written
	// admin folder and fail ("failed to read worktrees/<name>/commondir").
	const queues = new Map<string, Promise<void>>();
	const oneAtATime = <T>(key: string, work: () => Promise<T>): Promise<T> => {
		const result = (queues.get(key) ?? Promise.resolve()).then(work);
		const settled = result.then(
			() => {},
			() => {},
		);
		queues.set(key, settled);
		void settled.then(() => {
			if (queues.get(key) === settled) queues.delete(key);
		});
		return result;
	};
	const origin = (repo: RepoRef) => {
		switch (repo.kind) {
			case "github":
				return {
					bare: join(
						dir,
						"repos",
						repo.owner.toLowerCase(),
						`${repo.name.toLowerCase()}.git`,
					),
					url: new URL(`${repo.owner}/${repo.name}.git`, serverRoot).href,
				};
			case "local": {
				const hash = createHash("sha256").update(repo.path).digest("hex");
				return {
					bare: join(dir, "repos", "local", `${hash.slice(0, 16)}.git`),
					url: repo.path,
				};
			}
		}
	};
	const locate = (runId: RunId) => ({
		path: join(dir, "worktrees", `run-${runId}`),
		branch: runBranch(runId),
	});

	return {
		locate,

		async open(runId, repo, minion, signal) {
			const { path, branch } = locate(runId);
			const scratch = join(dir, "scratch", `run-${runId}`);
			const { bare, url } = origin(repo);
			const base = `refs/remotes/origin/${repo.defaultBranch}`;
			try {
				await oneAtATime(bare, async () => {
					await mkdir(dirname(bare), { recursive: true });
					await git(dir, ["init", "--quiet", "--bare", bare], { signal });
					await git(bare, ["config", "remote.origin.url", url], { signal });
					await git(bare, ["config", "gc.auto", "0"], { signal });
					await git(bare, ["config", "maintenance.auto", "false"], { signal });
					await git(
						bare,
						[
							"fetch",
							"--quiet",
							"--no-tags",
							"origin",
							`+refs/heads/${repo.defaultBranch}:${base}`,
						],
						// A transfer below 1 KB/s for a minute counts as stalled, so a dead
						// connection cannot hold the repo's queue open.
						{
							signal,
							config: {
								"http.lowSpeedLimit": "1000",
								"http.lowSpeedTime": "60",
							},
						},
					);
					await mkdir(dirname(path), { recursive: true });
					await git(
						bare,
						[
							"worktree",
							"add",
							"--quiet",
							"--no-track",
							"-b",
							branch,
							path,
							base,
						],
						{ signal },
					);
				});
				await mkdir(scratch, { recursive: true });
			} catch (error) {
				throw new Error(
					`could not open a worktree of ${repoKey(repo)}: ${error instanceof Error ? error.message : String(error)}`,
				);
			}
			const env = identity(minion);
			return {
				path,
				branch,
				scratch,
				env,
				async commitAll(message) {
					const head = await git(path, [
						"rev-parse",
						"--symbolic-full-name",
						"HEAD",
					]);
					if (head !== `refs/heads/${branch}`) {
						throw new Error(`the worktree is on ${head}, not ${branch}`);
					}
					// Stage first: an edit the agent staged and then reverted in the tree
					// still shows in status, and committing it would fail as empty.
					await git(path, ["add", "--all"], { env });
					const status = await git(path, [
						"status",
						"--porcelain",
						"--untracked-files=all",
					]);
					if (status !== "") {
						await git(
							path,
							["commit", "--quiet", "--no-verify", "--message", message],
							{ env },
						);
					}
					return git(path, ["rev-parse", "HEAD"]);
				},
			};
		},
	};
}

function identity(minion: MinionSummary): Record<string, string> {
	const email = `${minion.id}@minions.honeypot.invalid`;
	return {
		GIT_AUTHOR_NAME: minion.name,
		GIT_AUTHOR_EMAIL: email,
		GIT_COMMITTER_NAME: minion.name,
		GIT_COMMITTER_EMAIL: email,
		...gitConfig({ "commit.gpgsign": "false", "core.hooksPath": devNull }),
	};
}
