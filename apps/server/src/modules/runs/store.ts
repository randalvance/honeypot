import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, isNotNull, sql } from "drizzle-orm";
import type { Database, Reader, Tx } from "../../db.ts";
import type { ServerEvent } from "../../events.ts";
import { ApiError, notFound } from "../../http.ts";
import type { AgentId } from "../agents/model.ts";
import type { Agents } from "../agents/store.ts";
import type { Boards } from "../boards/store.ts";
import { boardTools } from "../boards/tools.ts";
import type { RequestOwner } from "../permissions/model.ts";
import { afterRestart } from "../permissions/model.ts";
import type { GateScope, PermissionsStore } from "../permissions/store.ts";
import { repoKey, repoRef, sameRepoKey } from "../projects/model.ts";
import type { Projects } from "../projects/store.ts";
import {
	type NewRun,
	type Run,
	RunFailure,
	RunId,
	type RunState,
	runBranch,
	type StoredTranscriptPart,
	type TaskRun,
	TranscriptPart,
} from "./model.ts";
import {
	createRuntime,
	type Resume,
	type RuntimeConfig,
	type Session,
} from "./runtime.ts";
import { runParts, runs } from "./schema.ts";
import { createWorktrees, type Worktree, type Worktrees } from "./worktrees.ts";

export interface Runs {
	/** Ordered newest `startedAt` first. */
	list(): Run[];
	/**
	 * Checks the project, that the project has the repo by its key, and the agent, and throws `not_found` for a missing one.
	 * Commits the run as `running`, starts the agent in the background, and returns at once.
	 */
	start(input: NewRun): Run;
	/**
	 * Commits the runs that `pick` returns in the same transaction as `pick`'s reads, then starts each agent in the
	 * background. Nothing can commit between what `pick` reads and the new rows, so a task it sees without a run
	 * gets one run. Does nothing once the store is closing.
	 */
	startEach(pick: (tx: Tx) => readonly TaskRun[]): Run[];
	/** Throws `not_found` for a missing run. */
	get(id: RunId): Run;
	/** Persisted transcript parts in order. Throws `not_found` for a missing run. */
	parts(id: RunId): StoredTranscriptPart[];
	/** Cancels a running or waiting run with reason `cancelled`, which withdraws its request. Throws `not_found` for a missing run or `conflict` if already ended. */
	cancel(id: RunId): Run;
	/** Cancels the agent's waiting runs, because a run cannot carry on without its agent. A run that is working goes on. */
	agentDeleted(id: AgentId): void;
	/** Carries a waiting run on once its request has an answer. Does nothing for any other run. Idempotent. */
	carryOn(id: RunId): void;
	/**
	 * Settles every run that a previous process left unfinished. A run that waits for an answer keeps waiting.
	 * A run whose answer the agent never got carries on and applies it once. A run that was working fails with
	 * the reason `interrupted`, and says so when an allowed action was running, because nobody knows whether it
	 * finished. Idempotent. It is the only writer of `interrupted`, and the server calls it once, after it listens.
	 */
	recover(): void;
	/**
	 * Stops every live run and resolves when each has settled. A stopped run writes nothing, so its row stays
	 * as it was until the next start's `recover`. Every call returns the first call's promise.
	 */
	close(): Promise<void>;
}

type Ended = Exclude<RunState, { kind: "running" | "waiting" }>;

const rowid = sql`rowid`;

const agentGone =
	"the agent was deleted while the run waited for permission, so the run cannot carry on";

export function createRuns(deps: {
	readonly db: Database;
	readonly projects: Projects;
	readonly agents: Agents;
	readonly boards: Boards;
	readonly permissions: PermissionsStore;
	readonly workspaceDir: string;
	readonly serverUrl: URL;
	readonly skillsDir: string;
	readonly hiddenDirs: readonly string[];
	readonly runtime: RuntimeConfig;
}): Runs {
	const { db, projects, agents, boards, permissions } = deps;
	const worktrees = createWorktrees({
		dir: deps.workspaceDir,
		serverUrl: deps.serverUrl,
	});
	const runtime = createRuntime(deps.runtime, {
		skillsDir: deps.skillsDir,
		hiddenDirs: deps.hiddenDirs,
	});
	const live = new Map<
		RunId,
		{ readonly controller: AbortController; readonly settled: Promise<void> }
	>();
	let closing: Promise<void> | undefined;

	const changed = (runId: RunId): ServerEvent[] => [
		{ type: "run.changed", runId },
	];

	const get = (id: RunId): Run => toRun(requireRun(db.read, id), worktrees);

	const finish = (id: RunId, state: Ended) => {
		db.commit((tx) => {
			const { changes } = tx
				.update(runs)
				.set(endColumns(state))
				.where(and(eq(runs.id, id), eq(runs.state, "running")))
				.run();
			return { value: undefined, events: changes > 0 ? changed(id) : [] };
		});
	};

	const ownerOf = (id: RunId): RequestOwner => ({ kind: "run", runId: id });
	const scopeOf = (run: Run): GateScope => ({
		subject: run.agent.id,
		agentName: run.agent.name,
		owner: ownerOf(run.id),
		ownerLabel: firstLine(run.brief),
		projectId: run.projectId,
	});

	const drive = async (
		run: Run,
		resume: Resume | undefined,
		signal: AbortSignal,
	): Promise<Ended | "waiting" | undefined> => {
		const failed = (reason: RunFailure, message: string): Ended => ({
			kind: "failed",
			reason,
			message,
			at: new Date().toISOString(),
		});
		let session: Pick<Session, "agent" | "project" | "tools">;
		let worktree: Worktree;
		try {
			const project = projects.get(run.projectId);
			const agent = agents.getAgent(run.agent.id);
			const tools = boardTools(boards, project.id, agent.id);
			session = {
				agent,
				project: { name: project.name, context: project.context },
				...(tools === undefined ? {} : { tools }),
			};
			worktree =
				resume === undefined
					? await worktrees.open(run.id, run.repo, run.agent, signal)
					: worktrees.reopen(run.id, run.repo, run.agent);
		} catch (error) {
			return signal.aborted
				? undefined
				: failed("workspace_failed", describe(error));
		}
		const scope = scopeOf(run);
		const end = await runtime.run(
			{
				...session,
				runId: run.id,
				repo: run.repo,
				brief: run.brief,
				cwd: worktree.path,
				branch: worktree.branch,
				scratch: worktree.scratch,
				access: worktree.access,
				gitEnv: worktree.env,
				permissions: permissions.gate(scope),
				...(resume === undefined ? {} : { resume }),
				onSessionId: (sessionId) => {
					if (signal.aborted) return;
					db.commit((tx) => {
						tx.update(runs)
							.set({ claudeSessionId: sessionId })
							.where(eq(runs.id, run.id))
							.run();
						return { value: undefined, events: [] };
					});
				},
				onPart: (part) => {
					if (signal.aborted) return;
					db.commit((tx) => {
						const inserted = tx
							.insert(runParts)
							.values({
								runId: run.id,
								part,
								at: new Date().toISOString(),
							})
							.returning({ id: runParts.id })
							.get();
						return {
							value: undefined,
							events: [
								{
									type: "run.part",
									runId: run.id,
									partId: inserted.id,
									part,
								},
							],
						};
					});
					if (part.kind === "tool_result") {
						permissions.finished(scope.owner, part.callId);
					}
				},
			},
			signal,
		);
		if (signal.aborted) return undefined;
		if (end.kind === "waiting") {
			if (!agents.listAgents().some((agent) => agent.id === run.agent.id)) {
				permissions.endTurn(scope.owner);
				return failed("cancelled", agentGone);
			}
			// The request first: a stop between the two writes leaves a working run with a waiting request, which `recover` reads as waiting.
			permissions.ask(scope, end.call);
			db.commit((tx) => {
				const { changes } = tx
					.update(runs)
					.set({
						claudeSessionId: end.sessionId,
						waitingSince: new Date().toISOString(),
					})
					.where(and(eq(runs.id, run.id), eq(runs.state, "running")))
					.run();
				return { value: undefined, events: changes > 0 ? changed(run.id) : [] };
			});
			return "waiting";
		}
		permissions.endTurn(scope.owner);
		if (end.kind === "failed") return failed("agent_failed", end.message);
		try {
			const head = await worktree.commitAll(commitMessage(run));
			return { kind: "succeeded", head, at: new Date().toISOString() };
		} catch (error) {
			// Sealing is not abortable, so a throw here is a real failure even mid-shutdown.
			return failed("workspace_failed", describe(error));
		}
	};

	const stop = (id: RunId, message: string, withdrawn: string): boolean => {
		live.get(id)?.controller.abort();
		permissions.withdraw(ownerOf(id), withdrawn);
		return db.commit((tx) => {
			const { changes } = tx
				.update(runs)
				.set(
					endColumns({
						kind: "failed",
						reason: "cancelled",
						message,
						at: new Date().toISOString(),
					}),
				)
				.where(and(eq(runs.id, id), eq(runs.state, "running")))
				.run();
			return { value: changes > 0, events: changes > 0 ? changed(id) : [] };
		});
	};

	const launch = (run: Run, resume?: Resume) => {
		const controller = new AbortController();
		const settled = drive(run, resume, controller.signal)
			.then((state) => {
				if (state !== undefined && state !== "waiting") finish(run.id, state);
				return state;
			})
			.catch((error: unknown) => {
				console.error(`run ${run.id} ended without a state`, error);
				return undefined;
			})
			.then((state) => {
				live.delete(run.id);
				// The answer can arrive before the run says it waits.
				if (state === "waiting") carryOn(run.id);
			});
		live.set(run.id, { controller, settled });
	};

	const carryOn = (id: RunId, prompt?: string) => {
		if (closing !== undefined || live.has(id)) return;
		const row = db.read.select().from(runs).where(eq(runs.id, id)).get();
		if (row?.state !== "running" || row.waitingSince === null) return;
		if (permissions.unsettled(ownerOf(id))?.kind === "waiting") return;
		const { claudeSessionId } = row;
		if (claudeSessionId === null) return;
		const resumed = db.commit((tx) => {
			const { changes } = tx
				.update(runs)
				.set({ waitingSince: null })
				.where(and(eq(runs.id, id), isNotNull(runs.waitingSince)))
				.run();
			return { value: changes > 0, events: changes > 0 ? changed(id) : [] };
		});
		if (!resumed) return;
		launch(get(id), {
			sessionId: claudeSessionId,
			...(prompt === undefined ? {} : { prompt }),
		});
	};

	return {
		list() {
			return db.read
				.select()
				.from(runs)
				.orderBy(desc(runs.startedAt), desc(rowid))
				.all()
				.map((row) => toRun(row, worktrees));
		},

		start(input) {
			if (closing !== undefined) throw new Error("the runs store is closed");
			const project = projects.get(input.projectId);
			const repo = project.repos.find((r) =>
				sameRepoKey(repoKey(r), input.repo),
			);
			if (!repo) {
				throw new ApiError({
					code: "not_found",
					message: `the project has no repo ${input.repo}`,
				});
			}
			const agent = agents.getAgent(input.agentId);
			const id = RunId.parse(randomUUID());
			db.commit((tx) => {
				tx.insert(runs)
					.values({
						id,
						projectId: project.id,
						repoKind: repo.kind,
						repoKey: repoKey(repo),
						repoDefaultBranch: repo.defaultBranch,
						agentId: agent.id,
						agentName: agent.name,
						brief: input.brief,
						state: "running",
						startedAt: new Date().toISOString(),
					})
					.run();
				return { value: undefined, events: changed(id) };
			});
			const run = get(id);
			launch(run);
			return run;
		},

		startEach(pick) {
			if (closing !== undefined) return [];
			const ids = db.commit((tx) => {
				const startedAt = new Date().toISOString();
				const ids = pick(tx).map((input) => {
					const id = RunId.parse(randomUUID());
					tx.insert(runs)
						.values({
							id,
							projectId: input.projectId,
							repoKind: input.repo.kind,
							repoKey: repoKey(input.repo),
							repoDefaultBranch: input.repo.defaultBranch,
							agentId: input.agent.id,
							agentName: input.agent.name,
							brief: input.brief,
							state: "running",
							startedAt,
							taskId: input.taskId,
							factoryId: input.factoryId,
						})
						.run();
					return id;
				});
				return { value: ids, events: ids.flatMap(changed) };
			});
			return ids.map((id) => {
				const run = get(id);
				launch(run);
				return run;
			});
		},

		get,

		parts(id) {
			requireRun(db.read, id);
			return db.read
				.select()
				.from(runParts)
				.where(eq(runParts.runId, id))
				.orderBy(asc(runParts.id))
				.all()
				.map((row) => ({
					id: row.id,
					part: TranscriptPart.parse(row.part),
					at: row.at,
				}));
		},

		cancel(id) {
			const row = requireRun(db.read, id);
			if (
				row.state !== "running" ||
				!stop(id, "cancelled by user", "The run was cancelled.")
			) {
				throw new ApiError({
					code: "conflict",
					message: "run has already ended",
				});
			}
			return get(id);
		},

		agentDeleted(agentId) {
			const waiting = db.read
				.select({ id: runs.id })
				.from(runs)
				.where(
					and(
						eq(runs.agentId, agentId),
						eq(runs.state, "running"),
						isNotNull(runs.waitingSince),
					),
				)
				.all();
			for (const { id } of waiting) {
				stop(id, agentGone, "The agent was deleted.");
			}
		},

		carryOn(id) {
			carryOn(id);
		},

		recover() {
			const unfinished = db.read
				.select()
				.from(runs)
				.where(eq(runs.state, "running"))
				.all();
			for (const row of unfinished) {
				if (live.has(row.id)) continue;
				const unsettled = permissions.unsettled(ownerOf(row.id));
				if (row.waitingSince !== null) {
					carryOn(row.id);
					continue;
				}
				if (unsettled?.kind === "waiting") {
					db.commit((tx) => {
						tx.update(runs)
							.set({ waitingSince: new Date().toISOString() })
							.where(and(eq(runs.id, row.id), eq(runs.state, "running")))
							.run();
						return { value: undefined, events: changed(row.id) };
					});
					continue;
				}
				if (unsettled?.kind === "answered" && row.claudeSessionId !== null) {
					launch(toRun(row, worktrees), {
						sessionId: row.claudeSessionId,
						prompt: afterRestart(unsettled.request),
					});
					continue;
				}
				if (unsettled?.kind === "unknown") {
					permissions.lostTrack(unsettled.request.id);
				}
				finish(row.id, {
					kind: "failed",
					reason: "interrupted",
					message:
						unsettled?.kind === "unknown"
							? `the server stopped while an action you allowed was running: ${unsettled.request.action.target}. It is not known whether it finished`
							: "the server stopped during the run",
					at: new Date().toISOString(),
				});
			}
		},

		close() {
			closing ??= (async () => {
				const drivers = [...live.values()];
				for (const { controller } of drivers) controller.abort();
				await Promise.all(drivers.map(({ settled }) => settled));
			})();
			return closing;
		},
	};
}

function describe(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

function requireRun(read: Reader, id: RunId) {
	const row = read.select().from(runs).where(eq(runs.id, id)).get();
	if (!row) throw new ApiError(notFound("run").error);
	return row;
}

function endColumns(state: Ended) {
	switch (state.kind) {
		case "succeeded":
			return {
				state: state.kind,
				head: state.head,
				endedAt: state.at,
				waitingSince: null,
			};
		case "failed":
			return {
				state: state.kind,
				waitingSince: null,
				reason: state.reason,
				message: state.message,
				endedAt: state.at,
			};
	}
}

function firstLine(text: string): string {
	const [line = ""] = text.split("\n");
	return [...line].slice(0, 72).join("");
}

function commitMessage(run: Run): string {
	return `${firstLine(run.brief)}\n\nHoneypot-Run: ${run.id}`;
}

function toRun(row: typeof runs.$inferSelect, worktrees: Worktrees): Run {
	return {
		id: row.id,
		projectId: row.projectId,
		repo: repoRef(row.repoKind, row.repoKey, row.repoDefaultBranch),
		agent: { id: row.agentId, name: row.agentName },
		brief: row.brief,
		branch: runBranch(row.id),
		worktree: worktrees.locate(row.id).path,
		state: toState(row),
		startedAt: row.startedAt,
		...(row.taskId !== null && row.factoryId !== null
			? { task: { id: row.taskId, factoryId: row.factoryId } }
			: {}),
	};
}

function toState(row: typeof runs.$inferSelect): RunState {
	const { state, head, reason, message, endedAt } = row;
	switch (state) {
		case "running":
			return row.waitingSince === null
				? { kind: state }
				: { kind: "waiting", since: row.waitingSince };
		case "succeeded":
			if (head !== null && endedAt !== null) {
				return { kind: state, head, at: endedAt };
			}
			break;
		case "failed":
			if (reason !== null && message !== null && endedAt !== null) {
				return {
					kind: state,
					reason: RunFailure.parse(reason),
					message,
					at: endedAt,
				};
			}
			break;
	}
	throw new Error(`run ${row.id} breaks the ${state} column check`);
}
