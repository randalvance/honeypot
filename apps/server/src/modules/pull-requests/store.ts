import { and, eq, inArray, isNotNull, isNull, notInArray } from "drizzle-orm";
import type { Database, Reader } from "../../db.ts";
import type { ServerEventType } from "../../events.ts";
import { git } from "../../git.ts";
import { ApiError } from "../../http.ts";
import type { Boards } from "../boards/store.ts";
import type { GitHub } from "../projects/github.ts";
import { RepoName } from "../projects/model.ts";
import type { RunId } from "../runs/model.ts";
import { runs as runRows } from "../runs/schema.ts";
import type { Runs } from "../runs/store.ts";
import { clonePath } from "../runs/worktrees.ts";
import {
	type PullRequest,
	type PullRequestStep,
	pullRequestBody,
	pullRequestTitle,
} from "./model.ts";
import { pullRequests } from "./schema.ts";

export interface PullRequests {
	/** The pull request of each finished factory run. Pass only finished factory runs: one with no row reads `opening`. */
	of(read: Reader, runIds: readonly RunId[]): Map<RunId, PullRequest>;
	/**
	 * Asks Honeypot to push the run's branch and open its pull request again: for a `held` run, or after a `failed`
	 * one. It never starts the agent again. A run that is not a finished factory run, or whose pull request is
	 * `opening` or already exists, is a `conflict`.
	 */
	open(runId: RunId): PullRequest;
	/**
	 * Opens the pull request of every finished factory run that has none, now and after each commit that can add
	 * one, and reads the state of each open or closed pull request after each issue sync and on a timer. The server calls it
	 * once, after `runs.recover()`.
	 */
	start(): void;
	/** Stops the timers and ends every push and request in flight without writing. Every call returns the first call's promise. */
	close(): Promise<void>;
}

const openAfter: ReadonlySet<ServerEventType> = new Set([
	"run.changed",
	"pull_request.changed",
]);

type Row = typeof pullRequests.$inferSelect;

export function createPullRequests(deps: {
	readonly db: Database;
	readonly runs: Runs;
	readonly boards: Boards;
	readonly github: GitHub;
	readonly workspaceDir: string;
	/** How often the state of every open or closed pull request is read from GitHub. */
	readonly readEveryMs: number;
}): PullRequests {
	const { db, runs, boards, github } = deps;
	const controller = new AbortController();
	/** Runs whose push and request are in flight in this process, so one event burst opens each once. */
	const inFlight = new Map<RunId, Promise<void>>();
	let reading: Promise<void> | undefined;
	let started = false;
	let closing: Promise<void> | undefined;
	let stopListening: (() => void) | undefined;
	let timer: NodeJS.Timeout | undefined;
	let scheduled = false;

	const record = (runId: RunId, row: Omit<Row, "runId" | "at">): void => {
		if (controller.signal.aborted) return;
		const values = { runId, at: new Date().toISOString(), ...row };
		db.commit((tx) => {
			// Another server on the same file may have opened it first. What GitHub has wins over a failure.
			const { changes } = tx
				.insert(pullRequests)
				.values(values)
				.onConflictDoUpdate({
					target: pullRequests.runId,
					set: values,
					setWhere: notInArray(pullRequests.state, [
						"open",
						"closed",
						"merged",
					]),
				})
				.run();
			return {
				value: undefined,
				events: changes > 0 ? [{ type: "pull_request.changed", runId }] : [],
			};
		});
	};

	const fail = (runId: RunId, step: PullRequestStep, message: string) =>
		record(runId, { state: "failed", step, message, number: null, url: null });

	/**
	 * Pushes the commit the run recorded, never the branch's current tip, because another run's commands can write
	 * the clone's branches. Then it adopts the pull request from the branch if one exists, so a crash between opening
	 * it and storing it never opens a second, and opens one otherwise.
	 */
	const deliver = async (runId: RunId): Promise<void> => {
		const run = runs.get(runId);
		if (run.state.kind !== "succeeded" || run.task === undefined) return;
		const { task } = boards.task(run.task.id);
		const repo = RepoName.parse(
			`${task.issue.repo.owner}/${task.issue.repo.name}`,
		);
		const gitDir = clonePath(deps.workspaceDir, run.repo);
		const signal = controller.signal;
		try {
			const ahead = await git(
				gitDir,
				[
					"rev-list",
					"--count",
					run.state.head,
					"--not",
					`refs/remotes/origin/${run.repo.defaultBranch}`,
				],
				{ signal },
			);
			if (ahead === "0") {
				return fail(
					runId,
					"push",
					"the run ended without a commit of its own, so there is nothing to push",
				);
			}
		} catch (error) {
			if (signal.aborted) return;
			return fail(
				runId,
				"push",
				`Honeypot's clone could not be read: ${messageOf(error)}`,
			);
		}
		const pushed = await github.push({
			gitDir,
			commit: run.state.head,
			repo,
			branch: run.branch,
			signal,
		});
		if (signal.aborted) return;
		if (!pushed.ok) return fail(runId, "push", pushed.failure.message);
		const find = () => github.findPullRequest(repo, run.branch, signal);
		let found = await find();
		if (signal.aborted) return;
		if (!found.ok) return fail(runId, "open", found.failure.message);
		if (found.value === undefined) {
			let base: string;
			try {
				const [resolved] = await github.resolve([repo]);
				base = resolved.defaultBranch;
			} catch (error) {
				return fail(runId, "open", messageOf(error));
			}
			if (signal.aborted) return;
			const opened = await github.openPullRequest(
				repo,
				{
					head: run.branch,
					base,
					title: pullRequestTitle(task),
					body: pullRequestBody({ runId, agent: run.agent, task }),
				},
				signal,
			);
			if (signal.aborted) return;
			if (opened.ok) {
				found = opened;
			} else if (opened.failure.reason === "rejected") {
				// Another server opened it between the two requests.
				found = await find();
				if (signal.aborted) return;
				if (!found.ok || found.value === undefined) {
					return fail(runId, "open", opened.failure.message);
				}
			} else {
				return fail(runId, "open", opened.failure.message);
			}
		}
		const pull = found.value;
		if (pull === undefined) return;
		record(runId, {
			state: pull.state,
			number: pull.number,
			url: pull.url,
			step: null,
			message: null,
		});
	};

	/** Finished factory runs with no row: the ones Honeypot still has to open. */
	const due = (read: Reader): RunId[] =>
		read
			.select({ id: runRows.id })
			.from(runRows)
			.leftJoin(pullRequests, eq(pullRequests.runId, runRows.id))
			.where(
				and(
					isNotNull(runRows.taskId),
					eq(runRows.state, "succeeded"),
					isNull(pullRequests.runId),
				),
			)
			.all()
			.map((row) => row.id);

	const openDue = () => {
		if (!started || closing !== undefined) return;
		for (const runId of due(db.read)) {
			if (inFlight.has(runId)) continue;
			const work = deliver(runId)
				.catch((error: unknown) => {
					console.error(
						`opening the pull request of run ${runId} failed`,
						error,
					);
				})
				.finally(() => inFlight.delete(runId));
			inFlight.set(runId, work);
		}
	};

	const schedule = () => {
		if (scheduled) return;
		scheduled = true;
		setImmediate(() => {
			scheduled = false;
			openDue();
		});
	};

	/** Reads every open or closed pull request from GitHub and stores a changed state. A closed one can be reopened, and only a merge is final. */
	const readState = () => {
		if (!started || closing !== undefined) return;
		reading ??= (async () => {
			const unmerged = db.read
				.select({
					runId: pullRequests.runId,
					number: pullRequests.number,
					state: pullRequests.state,
				})
				.from(pullRequests)
				.where(inArray(pullRequests.state, ["open", "closed"]))
				.all();
			for (const { runId, number, state: stored } of unmerged) {
				if (number === null || controller.signal.aborted) continue;
				const run = runs.get(runId);
				if (run.task === undefined) continue;
				const { task } = boards.task(run.task.id);
				const repo = RepoName.parse(
					`${task.issue.repo.owner}/${task.issue.repo.name}`,
				);
				const read = await github.pullRequest(repo, number, controller.signal);
				if (!read.ok) {
					// The next sync or tick reads it again. A spent sign-in or rate limit holds for the rest too.
					if (["auth_expired", "rate_limited"].includes(read.failure.reason))
						break;
					continue;
				}
				if (read.value === undefined || read.value.state === stored) continue;
				const { state, url } = read.value;
				if (controller.signal.aborted) break;
				db.commit((tx) => {
					const { changes } = tx
						.update(pullRequests)
						.set({ state, url, at: new Date().toISOString() })
						.where(
							and(
								eq(pullRequests.runId, runId),
								eq(pullRequests.state, stored),
							),
						)
						.run();
					return {
						value: undefined,
						events:
							changes > 0 ? [{ type: "pull_request.changed", runId }] : [],
					};
				});
			}
		})()
			.catch((error: unknown) => {
				console.error("reading pull requests from GitHub failed", error);
			})
			.finally(() => {
				reading = undefined;
			});
	};

	return {
		of(read, runIds) {
			const found = new Map<RunId, PullRequest>(
				runIds.map((runId) => [runId, { state: "opening" }]),
			);
			if (runIds.length === 0) return found;
			for (const row of read
				.select()
				.from(pullRequests)
				.where(inArray(pullRequests.runId, [...runIds]))
				.all()) {
				found.set(row.runId, toPullRequest(row));
			}
			return found;
		},

		open(runId) {
			db.commit((tx) => {
				const run = tx
					.select({ taskId: runRows.taskId, state: runRows.state })
					.from(runRows)
					.where(eq(runRows.id, runId))
					.get();
				if (!run || run.taskId === null || run.state !== "succeeded") {
					throw new ApiError({
						code: "conflict",
						message: "only a finished factory run has a pull request",
					});
				}
				const row = tx
					.select()
					.from(pullRequests)
					.where(eq(pullRequests.runId, runId))
					.get();
				if (row === undefined) {
					throw new ApiError({
						code: "conflict",
						message: "Honeypot is opening this pull request already",
					});
				}
				if (row.state !== "held" && row.state !== "failed") {
					throw new ApiError({
						code: "conflict",
						message: "this pull request is open on GitHub already",
					});
				}
				tx.delete(pullRequests).where(eq(pullRequests.runId, runId)).run();
				return {
					value: undefined,
					events: [{ type: "pull_request.changed", runId }],
				};
			});
			return { state: "opening" };
		},

		start() {
			if (started) return;
			started = true;
			stopListening = db.onCommit((types) => {
				for (const type of types) {
					if (openAfter.has(type)) schedule();
					if (type === "tasks.synced") readState();
				}
			});
			timer = setInterval(readState, deps.readEveryMs);
			timer.unref();
			openDue();
			readState();
		},

		close() {
			closing ??= (async () => {
				clearInterval(timer);
				stopListening?.();
				controller.abort();
				await Promise.all([...inFlight.values(), reading]);
			})();
			return closing;
		},
	};
}

function toPullRequest(row: Row): PullRequest {
	switch (row.state) {
		case "held":
			return { state: "held" };
		case "failed":
			return {
				state: "failed",
				step: row.step ?? "push",
				message: row.message ?? "",
				at: row.at,
			};
		default:
			return {
				state: row.state,
				number: row.number ?? 0,
				url: row.url ?? "",
				at: row.at,
			};
	}
}

function messageOf(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
