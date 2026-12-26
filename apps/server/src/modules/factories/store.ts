import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, or, sql } from "drizzle-orm";
import type { Database, Reader, Tx } from "../../db.ts";
import type { ServerEventType } from "../../events.ts";
import { ApiError, notFound } from "../../http.ts";
import { events as eventRows } from "../../schema.ts";
import type { AgentId, AgentSummary } from "../agents/model.ts";
import { agents as agentRows } from "../agents/schema.ts";
import type { BoardId, BoardTask, TaskId } from "../boards/model.ts";
import {
	boards as boardRows,
	taskEvents,
	tasks as taskRows,
} from "../boards/schema.ts";
import type { Boards } from "../boards/store.ts";
import type { PermissionsStore } from "../permissions/store.ts";
import type { ProjectId, RepoRef } from "../projects/model.ts";
import { repoKey, sameRepoKey } from "../projects/model.ts";
import type { Projects } from "../projects/store.ts";
import type { PullRequests } from "../pull-requests/store.ts";
import type { QuestionsStore } from "../questions/store.ts";
import type { Run, RunId, TaskRun } from "../runs/model.ts";
import { runs as runRows } from "../runs/schema.ts";
import type { Runs } from "../runs/store.ts";
import { type StepId, seedWorkflow, stepOf } from "../workflows/model.ts";
import { workflowOf } from "../workflows/store.ts";
import {
	type AllFactoriesLimit,
	type AllFactoriesLimitChange,
	type AskingAgent,
	defaultAllFactoriesRunLimit,
	defaultRunLimit,
	type Factory,
	type FactoryChange,
	type FactoryDetail,
	FactoryId,
	type FactoryInbox,
	type FactoryState,
	type FactorySummary,
	type FactoryTask,
	type FactoryTaskState,
	type InboxFactoryTask,
	type LedgerEntry,
	type LedgerTask,
	type NewFactory,
	type PauseChange,
	type QueueMove,
	taskBrief,
} from "./model.ts";
import { type FinishReport, finishReport } from "./report.ts";
import {
	factories,
	factoryQueueRanks,
	factoryRetries,
	factorySettings,
	factoryStepAgents,
	factoryTakeOuts,
} from "./schema.ts";
import { stepAgent } from "./staff.ts";

/** Every method that misses a factory throws `not_found`. */
export interface Factories {
	/** In the order they were made. `paused` is Pause all. */
	list(): {
		factories: FactorySummary[];
		limit: AllFactoriesLimit;
		paused: boolean;
	};
	get(id: FactoryId): FactoryDetail;
	/** Makes the board's factory, off and at the default run limit. A board has one factory at most, so a second is a `conflict`. */
	create(input: NewFactory): Factory;
	/** Turning a factory off starts nothing new and lets its live runs finish. */
	update(id: FactoryId, change: FactoryChange): Factory;
	setLimit(change: AllFactoriesLimitChange): AllFactoriesLimit;
	/** Pause all. While it is set no factory starts a run, live runs carry on to the end, and every queue keeps its order. */
	setPaused(change: PauseChange): { paused: boolean };
	/**
	 * Puts a blocked task first in the queue. It does not start a run: pickup does, when a slot is free. A task that
	 * is not blocked, or that pickup could not take because it is not assigned, open, and ready, is a `conflict`.
	 */
	retry(id: FactoryId, taskId: TaskId): FactoryDetail;
	/** Moves a queued task to another place in the queue. Only the moved task's place is stored. A task that is not queued is a `conflict`. */
	move(id: FactoryId, taskId: TaskId, move: QueueMove): FactoryDetail;
	/**
	 * Takes a task out of the factory until a person assigns it again: unassigns it, and stops its live run. A run it
	 * stops, or a blocked run, no longer blocks the task. A finished task is a `conflict`.
	 */
	takeOut(id: FactoryId, taskId: TaskId): FactoryDetail;
	/** What the Inbox lists from every factory. */
	inbox(): FactoryInbox;
	/**
	 * A finish report for each of the task's factory runs that ended, from any factory, newest first. A task Honeypot
	 * does not have is `not_found`.
	 */
	reports(id: FactoryId, taskId: TaskId): FinishReport[];
	/** What happened in the factory, newest first. */
	ledger(id: FactoryId): LedgerEntry[];
	/**
	 * Starts pickup: once now, after every event that can change what it would start, and on a slow timer. The
	 * server calls it once, after `runs.recover()`, so pickup never sees a run that a previous process left. It also
	 * starts the timed sync, which syncs each board whose factory is on once a sync period has passed since its last sync.
	 */
	start(): void;
	/** Stops pickup. Every call returns the first call's promise. */
	close(): Promise<void>;
}

/** The events after which pickup looks again. */
const pickupAfter: ReadonlySet<ServerEventType> = new Set([
	"factory.changed",
	"run.changed",
	"task.assigned",
	"tasks.synced",
	"board.changed",
	"project.changed",
]);

const pickupEveryMs = 60_000;

export const defaultSyncEveryMs = 10 * 60_000;

/** How many entries a ledger shows, and how many finished tasks the Inbox lists. */
const ledgerLength = 30;
const inboxFinished = 20;

/** Below every assignment's id, so a retry with no stored place still sorts first, oldest first. */
const retriedBefore = 1e13;

type FactoryRow = typeof factories.$inferSelect;

const rowid = sql`rowid`;

export function createFactories(deps: {
	readonly db: Database;
	readonly boards: Boards;
	readonly projects: Projects;
	readonly runs: Runs;
	readonly permissions: PermissionsStore;
	readonly questions: QuestionsStore;
	readonly pullRequests: PullRequests;
	/** The sync period of the timed sync. */
	readonly syncEveryMs?: number;
}): Factories {
	const { db, boards, projects, runs, permissions, questions, pullRequests } =
		deps;
	const syncEveryMs = deps.syncEveryMs ?? defaultSyncEveryMs;
	let started = false;
	let closing: Promise<void> | undefined;
	let stopListening: (() => void) | undefined;
	let timer: NodeJS.Timeout | undefined;
	let syncTimer: NodeJS.Timeout | undefined;
	let scheduled = false;
	/** When this process last started a timed sync of each board, so a sync that writes nothing is not asked again at once. */
	const syncTried = new Map<BoardId, number>();

	const liveEverywhere = (read: Reader): number =>
		[...liveRuns(read).values()].reduce((a, b) => a + b, 0);

	const allLimit = (read: Reader): number =>
		read.select().from(factorySettings).get()?.runLimit ??
		defaultAllFactoriesRunLimit;

	const isPaused = (read: Reader): boolean =>
		read.select().from(factorySettings).get()?.paused ?? false;

	/** `running` and `waiting` factory runs, by factory. A run counts while it waits on the owner. */
	const liveRuns = (read: Reader): Map<FactoryId, number> => {
		const live = new Map<FactoryId, number>();
		for (const row of read
			.select({ factoryId: runRows.factoryId })
			.from(runRows)
			.where(and(eq(runRows.state, "running"), isNotNull(runRows.factoryId)))
			.all()) {
			if (row.factoryId === null) continue;
			live.set(row.factoryId, (live.get(row.factoryId) ?? 0) + 1);
		}
		return live;
	};

	/**
	 * The newest factory run of each task, whichever factory started it, and the rowid of its retry if a person retried
	 * it, newest run first. Row order says which run is newest, because a clock can step back. A failed run that a person
	 * took the task out after is no run at all: the task starts over when it is assigned again.
	 */
	const newestRuns = (
		read: Reader,
		taskIds: readonly TaskId[],
	): Map<TaskId, { run: Run; retried?: number }> => {
		const newest = new Map<TaskId, { run: Run; retried?: number }>();
		if (taskIds.length === 0) return newest;
		const rows = read
			.select({
				id: runRows.id,
				taskId: runRows.taskId,
				retried: sql<number | null>`${factoryRetries}.rowid`,
				takenOutAt: factoryTakeOuts.at,
			})
			.from(runRows)
			.leftJoin(factoryRetries, eq(factoryRetries.runId, runRows.id))
			.leftJoin(factoryTakeOuts, eq(factoryTakeOuts.runId, runRows.id))
			.where(inArray(runRows.taskId, [...taskIds]))
			.orderBy(desc(sql`${runRows}.rowid`))
			.all();
		const seen = new Set<TaskId>();
		for (const row of rows) {
			if (row.taskId === null || seen.has(row.taskId)) continue;
			seen.add(row.taskId);
			const run = runs.get(row.id);
			if (row.takenOutAt !== null && run.state.kind === "failed") continue;
			newest.set(row.taskId, {
				run,
				...(row.retried === null ? {} : { retried: row.retried }),
			});
		}
		return newest;
	};

	/** The place a person moved each task to, or Retry put it, for the assignment it was stored with. */
	const queueRanks = (
		read: Reader,
		factoryId: FactoryId,
	): Map<TaskId, { assignedSeq: number; rank: number }> =>
		new Map(
			read
				.select()
				.from(factoryQueueRanks)
				.where(eq(factoryQueueRanks.factoryId, factoryId))
				.all()
				.map((row) => [row.taskId, row]),
		);

	/** When a person last assigned each task, as the seq of its activity entry. */
	const assignedOrder = (
		read: Reader,
		taskIds: readonly TaskId[],
	): Map<TaskId, number> =>
		new Map(
			taskIds.length === 0
				? []
				: read
						.select({
							taskId: taskEvents.taskId,
							at: sql<number>`max(${taskEvents.id})`,
						})
						.from(taskEvents)
						.where(
							and(
								inArray(taskEvents.taskId, [...taskIds]),
								eq(taskEvents.kind, "assigned"),
							),
						)
						.groupBy(taskEvents.taskId)
						.all()
						.map((row) => [row.taskId, row.at]),
		);

	const toFactory = (
		read: Reader,
		row: FactoryRow,
		boardName: string,
	): Factory => ({
		id: row.id,
		board: { id: row.boardId, name: boardName },
		on: row.on,
		runLimit: row.runLimit,
		createdAt: row.createdAt,
		workflow: workflowOf(read, seedWorkflow.id),
		fixRounds: row.fixRounds,
		stepAgents: Object.fromEntries(
			read
				.select({
					stepId: factoryStepAgents.stepId,
					id: agentRows.id,
					name: agentRows.name,
				})
				.from(factoryStepAgents)
				.innerJoin(agentRows, eq(agentRows.id, factoryStepAgents.agentId))
				.where(eq(factoryStepAgents.factoryId, row.id))
				.all()
				.map(({ stepId, id, name }): [StepId, AgentSummary] => [
					stepId,
					{ id, name },
				]),
		),
	});

	/**
	 * The one place that says what a factory would start and what it shows for each task. Pickup and every read of a
	 * factory call it. Inside a commit it reads that commit's transaction, because every store shares one connection.
	 */
	const detail = (read: Reader, row: FactoryRow): FactoryDetail =>
		build(read, row).detail;

	/** `detail`, with each queued task's place on the queue's scale and the id of each task's newest assignment. */
	const build = (
		read: Reader,
		row: FactoryRow,
	): {
		detail: FactoryDetail;
		keys: Map<TaskId, number>;
		assigned: Map<TaskId, number>;
	} => {
		const { board, tasks } = boards.get(row.boardId);
		const eligible = (task: BoardTask) =>
			task.agent !== undefined &&
			task.issue.state === "open" &&
			task.status === "ready";
		const ids = tasks.map((task) => task.id);
		const newest = newestRuns(read, ids);
		const assigned = assignedOrder(read, ids);
		const ranks = queueRanks(read, row.id);
		const keys = new Map<TaskId, number>();
		const keyOf = (taskId: TaskId, retried?: number): number => {
			const seq = assigned.get(taskId);
			const moved = ranks.get(taskId);
			if (moved !== undefined && moved.assignedSeq === seq) return moved.rank;
			if (retried !== undefined) return retried - retriedBefore;
			return seq ?? Number.MAX_SAFE_INTEGER;
		};
		const pulls = pullRequests.of(
			read,
			[...newest.values()].flatMap(({ run }) =>
				run.state.kind === "succeeded" ? [run.id] : [],
			),
		);
		const queue: FactoryTask[] = [];
		const rest: FactoryTask[] = [];
		const readyWithoutAgent: BoardTask[] = [];
		for (const task of tasks) {
			const found = newest.get(task.id);
			if (found === undefined) {
				if (eligible(task)) {
					queue.push({ state: "queued", task });
					keys.set(task.id, keyOf(task.id));
				} else if (
					task.agent === undefined &&
					task.issue.state === "open" &&
					task.status === "ready"
				) {
					readyWithoutAgent.push(task);
				}
				continue;
			}
			const { run, retried } = found;
			switch (run.state.kind) {
				case "running":
					rest.push({ state: "in_flight", task, run });
					break;
				case "waiting":
					rest.push({ state: "waiting", task, run });
					break;
				case "succeeded":
					rest.push({
						state: "finished",
						task,
						run,
						pullRequest: pulls.get(run.id) ?? { state: "opening" },
					});
					break;
				case "failed":
					if (retried !== undefined && eligible(task)) {
						queue.push({ state: "queued", task, run });
						keys.set(task.id, keyOf(task.id, retried));
					} else {
						rest.push({ state: "blocked", task, run });
					}
					break;
			}
		}
		const keyFor = (entry: FactoryTask) =>
			keys.get(entry.task.id) ?? Number.MAX_SAFE_INTEGER;
		queue.sort(
			(a, b) =>
				keyFor(a) - keyFor(b) || a.task.issue.number - b.task.issue.number,
		);
		const age = new Map([...newest.keys()].map((id, index) => [id, index]));
		rest.sort((a, b) => (age.get(a.task.id) ?? 0) - (age.get(b.task.id) ?? 0));
		const ordered = [...queue, ...rest];
		const counts: Record<FactoryTaskState, number> = {
			queued: 0,
			in_flight: 0,
			waiting: 0,
			blocked: 0,
			finished: 0,
		};
		for (const entry of ordered) counts[entry.state]++;
		const live = liveRuns(read).get(row.id) ?? 0;
		const state: FactoryState = !row.on
			? "off"
			: isPaused(read)
				? "paused"
				: counts.queued > 0 &&
						(live >= row.runLimit || liveEverywhere(read) >= allLimit(read))
					? "at_limit"
					: live > 0
						? "running"
						: "idle";
		const factory = toFactory(read, row, board.name);
		const attention =
			ordered.find((entry) => entry.state === "waiting") ??
			ordered.find((entry) => entry.state === "blocked");
		return {
			detail: {
				...factory,
				state,
				live,
				counts,
				...(attention === undefined ? {} : { attention }),
				tasks: ordered,
				readyWithoutAgent,
				asking: askingAgents(
					ordered.flatMap((entry) => {
						const assignee =
							entry.state === "queued"
								? entry.task.agent
								: entry.state === "in_flight" || entry.state === "waiting"
									? entry.run.agent
									: undefined;
						if (assignee === undefined) return [];
						// Every agent that will staff a step of the task: the assignee, and the agent the factory names for each step it staffs.
						return [
							assignee,
							...Object.values(factory.stepAgents).flatMap((agent) =>
								agent === undefined ? [] : [agent],
							),
						].map((agent) => ({ agent, projectId: entry.task.projectId }));
					}),
					permissions,
				),
			},
			keys,
			assigned,
		};
	};

	const requireFactory = (read: Reader, id: FactoryId): FactoryRow => {
		const row = read.select().from(factories).where(eq(factories.id, id)).get();
		if (!row) throw new ApiError(notFound("factory").error);
		return row;
	};

	const getDetail = (id: FactoryId) =>
		detail(db.read, requireFactory(db.read, id));

	/** The repo a task's run works in. A project that has the issue's GitHub repo both as itself and as a local repo's origin uses the GitHub repo. */
	const repoFor = (
		projectId: ProjectId,
		task: BoardTask,
	): RepoRef | undefined => {
		const issueRepo = repoKey({
			kind: "github",
			owner: task.issue.repo.owner,
			name: task.issue.repo.name,
			defaultBranch: "",
		});
		const repos = projects.get(projectId).repos;
		return (
			repos.find(
				(repo) =>
					repo.kind === "github" && sameRepoKey(repoKey(repo), issueRepo),
			) ??
			repos.find(
				(repo) =>
					repo.kind === "local" &&
					repo.origin?.kind === "github" &&
					repo.origin.repo.toLowerCase() === issueRepo.toLowerCase(),
			)
		);
	};

	/** Reads every factory that is on and returns the runs to start, in the transaction the runs are claimed in. */
	const pick = (read: Reader): TaskRun[] => {
		const picked: TaskRun[] = [];
		if (isPaused(read)) return picked;
		const claimed = new Set<TaskId>();
		const live = liveRuns(read);
		let everywhere = liveEverywhere(read);
		const limit = allLimit(read);
		const on = read
			.select()
			.from(factories)
			.where(eq(factories.on, true))
			.orderBy(asc(rowid))
			.all();
		const workflow = workflowOf(read, seedWorkflow.id);
		for (const row of on) {
			let mine = live.get(row.id) ?? 0;
			for (const entry of detail(read, row).tasks) {
				if (entry.state !== "queued") break;
				if (mine >= row.runLimit || everywhere >= limit) break;
				const { task } = entry;
				const repo = repoFor(task.projectId, task);
				if (task.agent === undefined || repo === undefined) continue;
				if (claimed.has(task.id)) continue;
				claimed.add(task.id);
				// A retried run carries on at the step the blocked run was at, from the commit that visit started from.
				const last =
					entry.run?.workflow?.id === workflow.id
						? entry.run.workflow.steps.at(-1)
						: undefined;
				const carried =
					last !== undefined &&
					workflow.steps.some((step) => step.id === last.step)
						? last
						: undefined;
				const step = stepOf(workflow, carried?.step ?? workflow.entry);
				picked.push({
					taskId: task.id,
					factoryId: row.id,
					projectId: task.projectId,
					repo,
					agent: task.agent,
					brief: taskBrief(task),
					workflowId: workflow.id,
					first: {
						step: step.id,
						agent: stepAgent(read, row.id, step, task.agent),
						...(carried?.base === undefined ? {} : { base: carried.base }),
					},
					...(carried === undefined || entry.run === undefined
						? {}
						: { resumedFrom: entry.run.id }),
				});
				mine++;
				everywhere++;
			}
		}
		return picked;
	};

	const pickup = () => {
		if (!started || closing !== undefined) return;
		try {
			runs.startEach(pick);
		} catch (error) {
			console.error("pickup failed", error);
		}
	};

	const schedule = () => {
		if (scheduled) return;
		scheduled = true;
		setImmediate(() => {
			scheduled = false;
			pickup();
		});
	};

	return {
		list() {
			const rows = db.read.select().from(factories).orderBy(asc(rowid)).all();
			return {
				factories: rows.map((row) => {
					const {
						tasks: _tasks,
						readyWithoutAgent: _ready,
						asking: _asking,
						...summary
					} = detail(db.read, row);
					return summary;
				}),
				limit: allLimitOf(),
				paused: isPaused(db.read),
			};
		},

		get: getDetail,

		create(input) {
			const id = FactoryId.parse(randomUUID());
			db.commit((tx) => {
				const board = tx
					.select({ id: boardRows.id })
					.from(boardRows)
					.where(eq(boardRows.id, input.boardId))
					.get();
				if (!board) throw new ApiError(notFound("board").error);
				const existing = tx
					.select({ id: factories.id })
					.from(factories)
					.where(eq(factories.boardId, input.boardId))
					.get();
				if (existing) {
					throw new ApiError({
						code: "conflict",
						message: "this board already has a factory",
					});
				}
				tx.insert(factories)
					.values({
						id,
						boardId: input.boardId,
						on: false,
						runLimit: defaultRunLimit,
						createdAt: new Date().toISOString(),
					})
					.run();
				return {
					value: undefined,
					events: [{ type: "factory.changed", factoryId: id }],
				};
			});
			return factoryOf(id);
		},

		update(id, change) {
			db.commit((tx) => {
				const row = requireFactory(tx, id);
				const next = {
					on: change.on ?? row.on,
					runLimit: change.runLimit ?? row.runLimit,
					fixRounds: change.fixRounds ?? row.fixRounds,
				};
				const workflow = workflowOf(tx, seedWorkflow.id);
				let staffed = false;
				for (const [stepId, agentId] of Object.entries(
					change.stepAgents ?? {},
				) as [StepId, AgentId | null][]) {
					const step = workflow.steps.find(
						(candidate) => candidate.id === stepId,
					);
					if (step?.staff !== "factory") {
						const message = `the factory names no agent for the step ${stepId}: ${step === undefined ? "the workflow has no such step" : "the task's assignee staffs it"}`;
						throw new ApiError({
							code: "invalid_request",
							message,
							issues: [{ path: `stepAgents.${stepId}`, message }],
						});
					}
					const before = tx
						.select({ agentId: factoryStepAgents.agentId })
						.from(factoryStepAgents)
						.where(
							and(
								eq(factoryStepAgents.factoryId, id),
								eq(factoryStepAgents.stepId, stepId),
							),
						)
						.get()?.agentId;
					if ((before ?? null) === agentId) continue;
					staffed = true;
					if (agentId === null) {
						tx.delete(factoryStepAgents)
							.where(
								and(
									eq(factoryStepAgents.factoryId, id),
									eq(factoryStepAgents.stepId, stepId),
								),
							)
							.run();
						continue;
					}
					const agent = tx
						.select({ id: agentRows.id })
						.from(agentRows)
						.where(eq(agentRows.id, agentId))
						.get();
					if (!agent) throw new ApiError(notFound("agent").error);
					tx.insert(factoryStepAgents)
						.values({ factoryId: id, stepId, agentId })
						.onConflictDoUpdate({
							target: [factoryStepAgents.factoryId, factoryStepAgents.stepId],
							set: { agentId },
						})
						.run();
				}
				if (
					!staffed &&
					next.on === row.on &&
					next.runLimit === row.runLimit &&
					next.fixRounds === row.fixRounds
				) {
					return { value: undefined, events: [] };
				}
				tx.update(factories).set(next).where(eq(factories.id, id)).run();
				return {
					value: undefined,
					events: [
						{
							type: "factory.changed",
							factoryId: id,
							...(next.on === row.on ? {} : { on: next.on }),
						},
					],
				};
			});
			return factoryOf(id);
		},

		setLimit({ runLimit }) {
			db.commit((tx) => {
				if (allLimit(tx) === runLimit) return { value: undefined, events: [] };
				tx.insert(factorySettings)
					.values({ id: 1, runLimit })
					.onConflictDoUpdate({ target: factorySettings.id, set: { runLimit } })
					.run();
				return { value: undefined, events: [{ type: "factory.changed" }] };
			});
			return allLimitOf();
		},

		setPaused({ paused }) {
			db.commit((tx) => {
				if (isPaused(tx) === paused) return { value: undefined, events: [] };
				tx.insert(factorySettings)
					.values({ id: 1, runLimit: allLimit(tx), paused })
					.onConflictDoUpdate({ target: factorySettings.id, set: { paused } })
					.run();
				return {
					value: undefined,
					events: [{ type: "factory.changed", paused }],
				};
			});
			return { paused: isPaused(db.read) };
		},

		retry(id, taskId) {
			db.commit((tx) => {
				const row = requireFactory(tx, id);
				const built = build(tx, row);
				const entry = built.detail.tasks.find(
					(candidate) => candidate.task.id === taskId,
				);
				if (!entry) throw new ApiError(notFound("task").error);
				if (entry.state !== "blocked") {
					throw new ApiError({
						code: "conflict",
						message: "only a blocked task can be retried",
					});
				}
				const { task } = entry;
				if (
					task.agent === undefined ||
					task.issue.state !== "open" ||
					task.status !== "ready"
				) {
					throw new ApiError({
						code: "conflict",
						message:
							"pickup takes only a task that is assigned to an agent, open, and in the ready column, so assign it and keep it in ready before you retry it",
					});
				}
				tx.insert(factoryRetries)
					.values({ runId: entry.run.id, at: new Date().toISOString() })
					.onConflictDoNothing()
					.run();
				const assignedSeq = built.assigned.get(taskId);
				if (assignedSeq !== undefined) {
					const first = Math.min(...built.keys.values());
					setRank(
						tx,
						id,
						taskId,
						assignedSeq,
						Number.isFinite(first) ? first - 1 : 0,
					);
				}
				return {
					value: undefined,
					events: [{ type: "factory.changed", factoryId: id }],
				};
			});
			return getDetail(id);
		},

		move(id, taskId, { to }) {
			db.commit((tx) => {
				const {
					detail: built,
					keys,
					assigned,
				} = build(tx, requireFactory(tx, id));
				const queue = built.tasks.filter((entry) => entry.state === "queued");
				const from = queue.findIndex((entry) => entry.task.id === taskId);
				const assignedSeq = assigned.get(taskId);
				if (from === -1 || assignedSeq === undefined) {
					throw new ApiError({
						code: "conflict",
						message: "only a queued task can be moved",
					});
				}
				const others = queue.filter((_, index) => index !== from);
				const place = Math.min(to, others.length);
				if (place === from) return { value: undefined, events: [] };
				const keyOf = (entry: FactoryTask | undefined) =>
					entry === undefined ? undefined : keys.get(entry.task.id);
				const before = keyOf(others[place - 1]);
				const after = keyOf(others[place]);
				const rank =
					before === undefined
						? after === undefined
							? 0
							: after - 1
						: after === undefined
							? before + 1
							: (before + after) / 2;
				if (
					(before === undefined || before < rank) &&
					(after === undefined || rank < after)
				) {
					setRank(tx, id, taskId, assignedSeq, rank);
				} else {
					// Two neighbours share a place, or halving ran out of precision, so every queued task gets a fresh one.
					const order: FactoryTask[] = [...others];
					order.splice(place, 0, queue[from] as FactoryTask);
					order.forEach((entry, index) => {
						const seq = assigned.get(entry.task.id);
						if (seq !== undefined) setRank(tx, id, entry.task.id, seq, index);
					});
				}
				return {
					value: undefined,
					events: [{ type: "factory.changed", factoryId: id }],
				};
			});
			return getDetail(id);
		},

		takeOut(id, taskId) {
			const entry = getDetail(id).tasks.find(
				(candidate) => candidate.task.id === taskId,
			);
			if (!entry) throw new ApiError(notFound("task").error);
			if (entry.state === "finished") {
				throw new ApiError({
					code: "conflict",
					message: "a finished task stays finished",
				});
			}
			// Unassigned first: a stop between the steps then leaves the task out of the queue, never queued again.
			boards.assign(taskId, null);
			const { run } = entry;
			if (run !== undefined) {
				db.commit((tx) => {
					tx.insert(factoryTakeOuts)
						.values({ runId: run.id, at: new Date().toISOString() })
						.onConflictDoNothing()
						.run();
					return {
						value: undefined,
						events: [{ type: "factory.changed", factoryId: id }],
					};
				});
				if (entry.state === "in_flight" || entry.state === "waiting") {
					try {
						runs.cancel(run.id);
					} catch (error) {
						// The run ended on its own first. A failed one is out with the task, and a finished one stays finished.
						if (!(error instanceof ApiError && error.status === 409))
							throw error;
					}
				}
			}
			return getDetail(id);
		},

		inbox() {
			const blocked: InboxFactoryTask[] = [];
			const finished: InboxFactoryTask[] = [];
			const toReview: InboxFactoryTask[] = [];
			for (const row of db.read
				.select()
				.from(factories)
				.orderBy(asc(rowid))
				.all()) {
				const found = detail(db.read, row);
				const factory = { id: found.id, name: found.board.name };
				for (const entry of found.tasks) {
					if (entry.state === "blocked") blocked.push({ ...entry, factory });
					if (entry.state !== "finished") continue;
					finished.push({ ...entry, factory });
					if (["open", "opening", "failed"].includes(entry.pullRequest.state)) {
						toReview.push({ ...entry, factory });
					}
				}
			}
			const endedAt = (entry: InboxFactoryTask) =>
				entry.run !== undefined && "at" in entry.run.state
					? entry.run.state.at
					: "";
			const newestFirst = (a: InboxFactoryTask, b: InboxFactoryTask) =>
				endedAt(b).localeCompare(endedAt(a));
			return {
				blocked: blocked.sort(newestFirst),
				finished: finished.sort(newestFirst).slice(0, inboxFinished),
				pullRequests: toReview.sort(newestFirst),
			};
		},

		reports(id, taskId) {
			requireFactory(db.read, id);
			const task = db.read
				.select({
					taskId: taskRows.id,
					repoKey: taskRows.repoKey,
					number: taskRows.number,
					title: taskRows.title,
					url: taskRows.issueUrl,
				})
				.from(taskRows)
				.where(eq(taskRows.id, taskId))
				.get();
			if (!task) throw new ApiError(notFound("task").error);
			const rows = db.read
				.select({
					id: runRows.id,
					factoryId: runRows.factoryId,
					factoryName: boardRows.name,
				})
				.from(runRows)
				.leftJoin(factories, eq(factories.id, runRows.factoryId))
				.leftJoin(boardRows, eq(boardRows.id, factories.boardId))
				.where(and(eq(runRows.taskId, taskId), isNotNull(runRows.factoryId)))
				.orderBy(asc(sql`${runRows}.rowid`))
				.all();
			const ran = rows.map((row) => ({ row, run: runs.get(row.id) }));
			const pulls = pullRequests.of(
				db.read,
				ran.flatMap(({ run }) =>
					run.state.kind === "succeeded" ? [run.id] : [],
				),
			);
			const reports = ran.flatMap(({ row, run }, index) => {
				const owner = { kind: "run", runId: run.id } as const;
				const report = finishReport({
					run,
					attempt: index + 1,
					task: { ...ledgerTask(task), url: task.url },
					factory: {
						id: row.factoryId as FactoryId,
						name: row.factoryName ?? "A deleted factory",
					},
					...(run.workflow && {
						workflow: workflowOf(db.read, run.workflow.id),
					}),
					questions: questions.list({ owner }).reverse(),
					requests: permissions.requests({ owner }).reverse(),
					pullRequest: pulls.get(run.id),
				});
				return report ? [report] : [];
			});
			return reports.reverse();
		},

		ledger(id) {
			requireFactory(db.read, id);
			const entries: LedgerEntry[] = [];
			const named = (
				rows: {
					runId: RunId;
					at: string;
					number: number;
					repoKey: string;
					title: string;
					taskId: TaskId;
				}[],
				kind: "retried" | "taken_out",
			) => {
				for (const row of rows) {
					entries.push({
						at: row.at,
						kind,
						task: ledgerTask(row),
						runId: row.runId,
						agent: runs.get(row.runId).agent,
					});
				}
			};
			const taskColumns = {
				taskId: taskRows.id,
				number: taskRows.number,
				repoKey: taskRows.repoKey,
				title: taskRows.title,
			};
			for (const row of db.read
				.select({
					runId: runRows.id,
					takenOutAt: factoryTakeOuts.at,
					...taskColumns,
				})
				.from(runRows)
				.innerJoin(taskRows, eq(taskRows.id, runRows.taskId))
				.leftJoin(factoryTakeOuts, eq(factoryTakeOuts.runId, runRows.id))
				.where(eq(runRows.factoryId, id))
				.orderBy(desc(runRows.startedAt), desc(sql`${runRows}.rowid`))
				.limit(ledgerLength)
				.all()) {
				const run = runs.get(row.runId);
				const task = ledgerTask(row);
				const about = { task, runId: run.id, agent: run.agent };
				entries.push({ at: run.startedAt, kind: "started", ...about });
				for (const visit of run.workflow?.steps ?? []) {
					if (visit.report === undefined || visit.handoff === undefined)
						continue;
					entries.push({
						at: visit.handoff.at,
						kind: "handoff",
						task,
						runId: run.id,
						agent: visit.agent,
						from: visit.step,
						outcome: visit.report.outcome,
						to: visit.handoff.to,
					});
				}
				if (run.state.kind === "succeeded") {
					entries.push({ at: run.state.at, kind: "finished", ...about });
				} else if (
					run.state.kind === "failed" &&
					// A Stop records the take-out before it cancels the run, and the take-out says what happened.
					!(row.takenOutAt !== null && row.takenOutAt <= run.state.at)
				) {
					entries.push({
						at: run.state.at,
						kind: "blocked",
						...about,
						reason: run.state.reason,
					});
				}
			}
			for (const [table, kind] of [
				[factoryRetries, "retried"],
				[factoryTakeOuts, "taken_out"],
			] as const) {
				named(
					db.read
						.select({ runId: table.runId, at: table.at, ...taskColumns })
						.from(table)
						.innerJoin(runRows, eq(runRows.id, table.runId))
						.innerJoin(taskRows, eq(taskRows.id, runRows.taskId))
						.where(eq(runRows.factoryId, id))
						.orderBy(desc(table.at))
						.limit(ledgerLength)
						.all(),
					kind,
				);
			}
			for (const row of db.read
				.select({ at: eventRows.at, data: eventRows.data })
				.from(eventRows)
				.where(
					and(
						eq(eventRows.type, "factory.changed"),
						or(
							and(
								sql`json_extract(${eventRows.data}, '$.factoryId') = ${id}`,
								sql`json_extract(${eventRows.data}, '$.on') is not null`,
							),
							sql`json_extract(${eventRows.data}, '$.paused') is not null`,
						),
					),
				)
				.orderBy(desc(eventRows.seq))
				.limit(ledgerLength)
				.all()) {
				const data = row.data as { on?: boolean; paused?: boolean };
				if (data.on !== undefined) {
					entries.push({ at: row.at, kind: "switched", on: data.on });
				} else if (data.paused !== undefined) {
					entries.push({ at: row.at, kind: "paused", paused: data.paused });
				}
			}
			return entries
				.sort((a, b) => b.at.localeCompare(a.at))
				.slice(0, ledgerLength);
		},

		start() {
			if (started) return;
			started = true;
			stopListening = db.onCommit((types) => {
				for (const type of types) {
					if (pickupAfter.has(type)) return schedule();
				}
			});
			timer = setInterval(pickup, pickupEveryMs);
			timer.unref();
			syncTimer = setInterval(syncDue, Math.max(1, syncEveryMs / 10));
			syncTimer.unref();
			pickup();
			syncDue();
		},

		close() {
			closing ??= (async () => {
				clearInterval(timer);
				clearInterval(syncTimer);
				stopListening?.();
			})();
			return closing;
		},
	};

	/**
	 * The timed sync. A board whose factory is on syncs once a sync period has passed since its last sync, failed or
	 * not, and not before a rate limit's reset. `boards.sync` joins a sync already in flight and stops at a spent
	 * rate limit, so a timed sync and a person's sync never read GitHub twice at once.
	 */
	function syncDue() {
		if (!started || closing !== undefined) return;
		const now = Date.now();
		const time = (at: string | null | undefined) => (at ? Date.parse(at) : 0);
		for (const row of db.read
			.select({
				boardId: boardRows.id,
				lastSyncedAt: boardRows.lastSyncedAt,
				syncFailure: boardRows.syncFailure,
			})
			.from(factories)
			.innerJoin(boardRows, eq(boardRows.id, factories.boardId))
			.where(eq(factories.on, true))
			.all()) {
			const last = Math.max(
				time(row.lastSyncedAt),
				time(row.syncFailure?.at),
				syncTried.get(row.boardId) ?? 0,
			);
			const resetAt = Math.max(
				0,
				...(row.syncFailure?.failures ?? []).map((failure) =>
					time(failure.retryAt),
				),
			);
			if (now - last < syncEveryMs || now < resetAt) continue;
			syncTried.set(row.boardId, now);
			try {
				boards.sync(row.boardId).catch((error: unknown) => {
					console.error(`the timed sync of board ${row.boardId} failed`, error);
				});
			} catch (error) {
				console.error(`the timed sync of board ${row.boardId} failed`, error);
			}
		}
	}

	function setRank(
		tx: Tx,
		factoryId: FactoryId,
		taskId: TaskId,
		assignedSeq: number,
		rank: number,
	) {
		tx.insert(factoryQueueRanks)
			.values({ factoryId, taskId, assignedSeq, rank })
			.onConflictDoUpdate({
				target: [factoryQueueRanks.factoryId, factoryQueueRanks.taskId],
				set: { assignedSeq, rank },
			})
			.run();
	}

	function allLimitOf(): AllFactoriesLimit {
		return { runLimit: allLimit(db.read), live: liveEverywhere(db.read) };
	}

	function factoryOf(id: FactoryId): Factory {
		const row = requireFactory(db.read, id);
		return toFactory(db.read, row, boards.get(row.boardId).board.name);
	}
}

function ledgerTask(row: {
	taskId: TaskId;
	repoKey: string;
	number: number;
	title: string;
}): LedgerTask {
	return {
		id: row.taskId,
		ref: `${row.repoKey}#${row.number}`,
		title: row.title,
	};
}

/** D5: the agents of queued and live tasks that will stop and ask, so the owner can allow edits before they do. */
function askingAgents(
	work: readonly {
		readonly agent: { readonly id: AgentId; readonly name: string };
		readonly projectId: ProjectId;
	}[],
	permissions: PermissionsStore,
): AskingAgent[] {
	const byAgent = new Map<
		AgentId,
		{ name: string; projects: Set<ProjectId> }
	>();
	for (const { agent, projectId } of work) {
		const entry = byAgent.get(agent.id) ?? {
			name: agent.name,
			projects: new Set<ProjectId>(),
		};
		entry.projects.add(projectId);
		byAgent.set(agent.id, entry);
	}
	const asking: AskingAgent[] = [];
	for (const [agentId, { name, projects }] of byAgent) {
		const subject = permissionsOf(permissions, agentId);
		// A live run can outlast its deleted agent until its next request cancels it.
		if (subject === undefined) continue;
		const { levels, rules } = subject;
		const level = (kind: string) =>
			levels.find((row) => row.kind === kind)?.level;
		const allowsEdits = (projectId: ProjectId) =>
			rules.some(
				(rule) =>
					rule.effect === "allow" &&
					rule.kind === "edit" &&
					rule.pattern === "*" &&
					(rule.scope.kind === "all" ||
						(rule.scope.kind === "project" &&
							rule.scope.projectId === projectId)),
			);
		const edit =
			level("edit") === "ask"
				? [...projects].filter((projectId) => !allowsEdits(projectId))
				: [];
		const command = level("command") === "ask";
		if (edit.length > 0 || command) {
			asking.push({ agent: { id: agentId, name }, edit, command });
		}
	}
	return asking;
}

function permissionsOf(permissions: PermissionsStore, agentId: AgentId) {
	try {
		return permissions.get(agentId);
	} catch (error) {
		if (error instanceof ApiError && error.status === 404) return undefined;
		throw error;
	}
}
