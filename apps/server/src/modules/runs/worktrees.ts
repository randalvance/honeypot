import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { devNull } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { agentGitEnv, git, gitConfig } from "../../git.ts";
import type { AgentSummary } from "../agents/model.ts";
import { type RepoRef, repoKey } from "../projects/model.ts";
import type { FolderAccess } from "./access.ts";
import { type RunId, runBranch } from "./model.ts";

export interface Worktree {
	readonly path: string;
	readonly branch: string;
	readonly scratch: string;
	/** The worktree, plus the parts of Honeypot's clone that git writes for a commit on the run's branch. */
	readonly access: FolderAccess;
	/**
	 * The agent as author and committer, with the email `<agentId>@agents.honeypot.invalid`,
	 * and `commit.gpgsign=false`. Git prefers these variables over the developer's own git identity.
	 */
	readonly env: Readonly<Record<string, string>>;
	/**
	 * Stages every change and commits it as one commit on the run's branch. A clean tree commits nothing.
	 * Throws when HEAD is not the run's branch. Resolves with the branch tip, which is the base when the tree was clean.
	 * Shutdown does not abort it: it is local and fast, and a seal that cannot be cut short keeps the recorded
	 * state consistent with the branch.
	 */
	commitAll(message: string): Promise<string>;
	/** The run branch's committed change: the diff from where it left the default branch to its tip. */
	diff(): Promise<string>;
}

export interface Worktrees {
	locate(runId: RunId): { readonly path: string; readonly branch: string };
	/**
	 * Fetches the repo's default branch into Honeypot's bare clone, then adds the run's worktree on a new branch cut from it.
	 * A GitHub repo fetches from GitHub and a local repo from its folder, so a run starts from the last commit and
	 * never sees uncommitted changes. Opens on one repo run one at a time, and a failed open does not block the next.
	 * With `base`, a commit already in the clone, the branch starts there instead, to carry on a blocked run's work.
	 */
	open(
		runId: RunId,
		repo: RepoRef,
		agent: AgentSummary,
		signal: AbortSignal,
		base?: string,
	): Promise<Worktree>;
	/** The worktree that `open` made for the run, for a run that carries on after it waited. It fetches nothing. */
	reopen(runId: RunId, repo: RepoRef, agent: AgentSummary): Worktree;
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
	const origin = (repo: RepoRef) => ({
		bare: clonePath(dir, repo),
		url:
			repo.kind === "github"
				? new URL(`${repo.owner}/${repo.name}.git`, serverRoot).href
				: repo.path,
	});
	const locate = (runId: RunId) => ({
		path: join(dir, "worktrees", `run-${runId}`),
		branch: runBranch(runId),
	});

	const place = (runId: RunId, repo: RepoRef) => {
		const { path, branch } = locate(runId);
		const { bare, url } = origin(repo);
		return {
			path,
			branch,
			bare,
			url,
			scratch: join(dir, "scratch", `run-${runId}`),
			branchLogs: join(bare, "logs", "refs", "heads", dirname(branch)),
		};
	};
	const handle = (
		runId: RunId,
		repo: RepoRef,
		agent: AgentSummary,
	): Worktree => {
		const { path, branch, bare, scratch, branchLogs } = place(runId, repo);
		const env = { ...identity(agent), ...agentGitEnv(commitConfig) };
		const adminDir = join(bare, "worktrees", basename(path));
		// The agent can write every file in the worktree, its `.git` link included. Naming the repo here keeps
		// Honeypot's own git on Honeypot's clone and its config, whatever that link says.
		const sealed = {
			...identity(agent),
			...gitConfig(commitConfig),
			GIT_DIR: adminDir,
			GIT_COMMON_DIR: bare,
			GIT_WORK_TREE: path,
		};
		return {
			path,
			branch,
			scratch,
			access: {
				write: [path],
				read: [],
				commands: {
					read: [bare],
					write: [
						adminDir,
						join(bare, "objects"),
						join(bare, "refs", "heads", dirname(branch)),
						branchLogs,
					],
				},
			},
			env,
			async commitAll(message) {
				const head = await git(
					path,
					["rev-parse", "--symbolic-full-name", "HEAD"],
					{ env: sealed },
				);
				if (head !== `refs/heads/${branch}`) {
					throw new Error(`the worktree is on ${head}, not ${branch}`);
				}
				// Stage first: an edit the agent staged and then reverted in the tree
				// still shows in status, and committing it would fail as empty.
				await git(path, ["add", "--all"], { env: sealed });
				const status = await git(
					path,
					["status", "--porcelain", "--untracked-files=all"],
					{ env: sealed },
				);
				if (status !== "") {
					await git(
						path,
						["commit", "--quiet", "--no-verify", "--message", message],
						{ env: sealed },
					);
				}
				return git(path, ["rev-parse", "HEAD"], { env: sealed });
			},
			async diff() {
				const start = await git(
					path,
					["merge-base", "HEAD", `refs/remotes/origin/${repo.defaultBranch}`],
					{ env: sealed },
				);
				return git(
					path,
					["diff", "--no-color", "--no-ext-diff", start, "HEAD"],
					{
						env: sealed,
					},
				);
			},
		};
	};

	return {
		locate,

		reopen: handle,

		async open(runId, repo, agent, signal, start) {
			const { path, branch, bare, url, scratch, branchLogs } = place(
				runId,
				repo,
			);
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
							start ?? base,
						],
						{ signal },
					);
				});
				await mkdir(scratch, { recursive: true });
				// Git creates this folder on the branch's first commit. The sandbox opens only folders that exist.
				await mkdir(branchLogs, { recursive: true });
			} catch (error) {
				throw new Error(
					`could not open a worktree of ${repoKey(repo)}: ${error instanceof Error ? error.message : String(error)}`,
				);
			}
			return handle(runId, repo, agent);
		},
	};
}

/** Honeypot's bare clone of the repo under the workspace folder `dir`, which every run of the repo shares. */
export function clonePath(dir: string, repo: RepoRef): string {
	switch (repo.kind) {
		case "github":
			return join(
				resolve(dir),
				"repos",
				repo.owner.toLowerCase(),
				`${repo.name.toLowerCase()}.git`,
			);
		case "local": {
			const hash = createHash("sha256").update(repo.path).digest("hex");
			return join(resolve(dir), "repos", "local", `${hash.slice(0, 16)}.git`);
		}
	}
}

const commitConfig = { "commit.gpgsign": "false", "core.hooksPath": devNull };

function identity(agent: AgentSummary): Record<string, string> {
	const email = `${agent.id}@agents.honeypot.invalid`;
	return {
		GIT_AUTHOR_NAME: agent.name,
		GIT_AUTHOR_EMAIL: email,
		GIT_COMMITTER_NAME: agent.name,
		GIT_COMMITTER_EMAIL: email,
	};
}
