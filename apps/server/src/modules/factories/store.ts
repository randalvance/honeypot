import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { Database, Reader } from "../../db.ts";
import type { ServerEventType } from "../../events.ts";
import { ApiError, notFound } from "../../http.ts";
import type { AgentId } from "../agents/model.ts";
import type { BoardTask, TaskId } from "../boards/model.ts";
import { boards as boardRows, taskEvents } from "../boards/schema.ts";
import type { Boards } from "../boards/store.ts";
import type { PermissionsStore } from "../permissions/store.ts";
import type { ProjectId, RepoRef } from "../projects/model.ts";
import { repoKey, sameRepoKey } from "../projects/model.ts";
import type { Projects } from "../projects/store.ts";
import type { Run, TaskRun } from "../runs/model.ts";
import { runs as runRows } from "../runs/schema.ts";
import type { Runs } from "../runs/store.ts";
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
	type FactoryState,
	type FactorySummary,
	type FactoryTask,
	type FactoryTaskState,
	type NewFactory,
	taskBrief,
} from "./model.ts";
import { factories, factoryRetries, factorySettings } from "./schema.ts";

/** Every method that misses a factory throws `not_found`. */
export interface Factories {
	/** In the order they were made. */
	list(): { factories: FactorySummary[]; limit: AllFactoriesLimit };
	get(id: FactoryId): FactoryDetail;
	/** Makes the board's factory, off and at the default run limit. A board has one factory at most, so a second is a `conflict`. */
	create(input: NewFactory): Factory;
	/** Turning a factory off starts nothing new and lets its live runs finish. */
	update(id: FactoryId, change: FactoryChange): Factory;
	setLimit(change: AllFactoriesLimitChange): AllFactoriesLimit;
	/**
	 * Puts a blocked task first in the queue. It does not start a run: pickup does, when a slot is free. A task that
	 * is not blocked, or that pickup could not take because it is not assigned, open, and ready, is a `conflict`.
	 */
	retry(id: FactoryId, taskId: TaskId): FactoryDetail;
	/**
	 * Starts pickup: once now, after every event that can change what it would start, and on a slow timer. The
	 * server calls it once, after `runs.recover()`, so pickup never sees a run that a previous process left.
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

type FactoryRow = typeof factories.$inferSelect;

const rowid = sql`rowid`;

export function createFactories(deps: {
	readonly db: Database;
	readonly boards: Boards;
	readonly projects: Projects;
	readonly runs: Runs;
	readonly permissions: PermissionsStore;
}): Factories {
	const { db, boards, projects, runs, permissions } = deps;
	let started = false;
	let closing: Promise<void> | undefined;
	let stopListening: (() => void) | undefined;
	let timer: NodeJS.Timeout | undefined;
	let scheduled = false;

	const liveEverywhere = (read: Reader): number =>
		[...liveRuns(read).values()].reduce((a, b) => a + b, 0);

	const allLimit = (read: Reader): number =>
		read.select().from(factorySettings).get()?.runLimit ??
		defaultAllFactoriesRunLimit;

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

	/** The newest factory run of each task, whichever factory started it, and whether a person retried it. */
	const newestRuns = (
		read: Reader,
		taskIds: readonly TaskId[],
	): Map<TaskId, { run: Run; retriedAt?: string }> => {
		const newest = new Map<TaskId, { run: Run; retriedAt?: string }>();
		if (taskIds.length === 0) return newest;
		const rows = read
			.select({
				id: runRows.id,
				taskId: runRows.taskId,
				retriedAt: factoryRetries.at,
			})
			.from(runRows)
			.leftJoin(factoryRetries, eq(factoryRetries.runId, runRows.id))
			.where(inArray(runRows.taskId, [...taskIds]))
			.orderBy(desc(runRows.startedAt), desc(sql`${runRows}.rowid`))
			.all();
		for (const row of rows) {
			if (row.taskId === null || newest.has(row.taskId)) continue;
			newest.set(row.taskId, {
				run: runs.get(row.id),
				...(row.retriedAt === null ? {} : { retriedAt: row.retriedAt }),
			});
		}
		return newest;
	};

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

	const toFactory = (row: FactoryRow, boardName: string): Factory => ({
		id: row.id,
		board: { id: row.boardId, name: boardName },
		on: row.on,
		runLimit: row.runLimit,
		createdAt: row.createdAt,
	});

	/**
	 * The one place that says what a factory would start and what it shows for each task. Pickup and every read of a
	 * factory call it. Inside a commit it reads that commit's transaction, because every store shares one connection.
	 */
	const detail = (read: Reader, row: FactoryRow): FactoryDetail => {
		const { board, tasks } = boards.get(row.boardId);
		const eligible = (task: BoardTask) =>
			task.agent !== undefined &&
			task.issue.state === "open" &&
			task.status === "ready";
		const ids = tasks.map((task) => task.id);
		const newest = newestRuns(read, ids);
		const assigned = assignedOrder(read, ids);
		const queue: { entry: FactoryTask; retriedAt?: string }[] = [];
		const rest: FactoryTask[] = [];
		const readyWithoutAgent: BoardTask[] = [];
		for (const task of tasks) {
			const found = newest.get(task.id);
			if (found === undefined) {
				if (eligible(task)) queue.push({ entry: { state: "queued", task } });
				else if (
					task.agent === undefined &&
					task.issue.state === "open" &&
					task.status === "ready"
				) {
					readyWithoutAgent.push(task);
				}
				continue;
			}
			const { run, retriedAt } = found;
			switch (run.state.kind) {
				case "running":
					rest.push({ state: "in_flight", task, run });
					break;
				case "waiting":
					rest.push({ state: "waiting", task, run });
					break;
				case "succeeded":
					rest.push({ state: "finished", task, run });
					break;
				case "failed":
					if (retriedAt !== undefined && eligible(task)) {
						queue.push({ entry: { state: "queued", task, run }, retriedAt });
					} else {
						rest.push({ state: "blocked", task, run });
					}
					break;
			}
		}
		queue.sort(
			(a, b) =>
				compareRetries(a.retriedAt, b.retriedAt) ||
				(assigned.get(a.entry.task.id) ?? Number.MAX_SAFE_INTEGER) -
					(assigned.get(b.entry.task.id) ?? Number.MAX_SAFE_INTEGER) ||
				a.entry.task.issue.number - b.entry.task.issue.number,
		);
		rest.sort((a, b) =>
			(b.run?.startedAt ?? "").localeCompare(a.run?.startedAt ?? ""),
		);
		const ordered = [...queue.map(({ entry }) => entry), ...rest];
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
			: counts.queued > 0 &&
					(live >= row.runLimit || liveEverywhere(read) >= allLimit(read))
				? "at_limit"
				: live > 0
					? "running"
					: "idle";
		const attention =
			ordered.find((entry) => entry.state === "waiting") ??
			ordered.find((entry) => entry.state === "blocked");
		return {
			...toFactory(row, board.name),
			state,
			live,
			counts,
			...(attention === undefined ? {} : { attention }),
			tasks: ordered,
			readyWithoutAgent,
			asking: askingAgents(
				ordered.flatMap((entry) =>
					entry.state === "queued" && entry.task.agent !== undefined
						? [{ agent: entry.task.agent, projectId: entry.task.projectId }]
						: entry.state === "in_flight" || entry.state === "waiting"
							? [{ agent: entry.run.agent, projectId: entry.run.projectId }]
							: [],
				),
				permissions,
			),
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
				picked.push({
					taskId: task.id,
					factoryId: row.id,
					projectId: task.projectId,
					repo,
					agent: task.agent,
					brief: taskBrief(task),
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
				};
				if (next.on === row.on && next.runLimit === row.runLimit) {
					return { value: undefined, events: [] };
				}
				tx.update(factories).set(next).where(eq(factories.id, id)).run();
				return {
					value: undefined,
					events: [{ type: "factory.changed", factoryId: id }],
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

		retry(id, taskId) {
			db.commit((tx) => {
				const row = requireFactory(tx, id);
				const entry = detail(tx, row).tasks.find(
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
				return {
					value: undefined,
					events: [{ type: "factory.changed", factoryId: id }],
				};
			});
			return getDetail(id);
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
			pickup();
		},

		close() {
			closing ??= (async () => {
				clearInterval(timer);
				stopListening?.();
			})();
			return closing;
		},
	};

	function allLimitOf(): AllFactoriesLimit {
		return { runLimit: allLimit(db.read), live: liveEverywhere(db.read) };
	}

	function factoryOf(id: FactoryId): Factory {
		const row = requireFactory(db.read, id);
		return toFactory(row, boards.get(row.boardId).board.name);
	}
}

function compareRetries(a: string | undefined, b: string | undefined): number {
	if (a === undefined) return b === undefined ? 0 : 1;
	if (b === undefined) return -1;
	return a.localeCompare(b);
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
