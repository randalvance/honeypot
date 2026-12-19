import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, exists, inArray, sql } from "drizzle-orm";
import type { Database, Reader, Tx } from "../../db.ts";
import type { ServerEvent } from "../../events.ts";
import { ApiError, notFound } from "../../http.ts";
import type { AgentId } from "../agents/model.ts";
import { agents } from "../agents/schema.ts";
import type {
	GitHub,
	GitHubIssue,
	IssueReadFailure,
} from "../projects/github.ts";
import {
	type ProjectId,
	RepoKey,
	RepoName,
	repoKey,
} from "../projects/model.ts";
import { projectRepos, projects as projectRows } from "../projects/schema.ts";
import type { Projects } from "../projects/store.ts";
import {
	type Board,
	BoardId,
	type BoardInput,
	type BoardSummary,
	type BoardTask,
	StatusLabels,
	SyncFailure,
	type SyncResult,
	type Task,
	TaskActivity,
	type TaskField,
	TaskId,
	type TaskStatus,
	taskStatuses,
} from "./model.ts";
import { boardProjects, boards, taskEvents, tasks } from "./schema.ts";
import { columnOf } from "./status.ts";

/** Every method that misses a board or a task throws `not_found`. */
export interface Boards {
	list(): BoardSummary[];
	/**
	 * The board and the tasks of its projects, each in the column the board's status labels give it.
	 * A task shows only while its repo is attached to its project.
	 */
	get(id: BoardId): { board: Board; tasks: BoardTask[] };
	/** Throws `not_found` for a project that does not exist. */
	create(input: BoardInput): Board;
	update(id: BoardId, input: BoardInput): Board;
	/** Idempotent. It deletes the board and its links, and leaves every task. */
	remove(id: BoardId): void;
	/**
	 * Copies the open issues of every GitHub repo of the board's projects into tasks, and never writes to GitHub.
	 * A local repo counts as the GitHub repo its `origin` remote names, which the sync reads from the folder first.
	 * Each issue becomes one task, with the issue's title, body, labels, assignees, and state. A task whose issue
	 * GitHub no longer shows stays, with the fields it had. One repo that fails leaves its own tasks as they were
	 * and does not stop the others, and the board then reads `failed`. A second call while one runs returns the first call's promise.
	 * Rejects with `conflict` when no linked project has a GitHub repo or a local repo whose origin is one.
	 */
	sync(id: BoardId): Promise<SyncResult>;
	/** The task and what each sync did to it, oldest first. */
	task(id: TaskId): { task: Task; activity: TaskActivity[] };
	/**
	 * Assigns the task to an agent, or to none with `null`, and records who did it and when. It changes nothing
	 * else, starts no run, and never writes to GitHub. Throws `not_found` for an agent that does not exist.
	 */
	assign(id: TaskId, agentId: AgentId | null): Task;
	/** The tasks of one project, each with its column on every board that links the project. */
	projectTasks(projectId: ProjectId): ProjectTask[];
	/** The label names on the tasks of these projects, once each ignoring case, in order. */
	labels(projectIds: readonly ProjectId[]): string[];
	/** Whether a board links the project. */
	hasBoard(projectId: ProjectId): boolean;
	/** Ends every sync in flight without writing, and resolves once each has settled. */
	close(): Promise<void>;
}

export interface ProjectTask {
	readonly task: Task;
	readonly columns: readonly {
		readonly board: Pick<Board, "id" | "name">;
		readonly status: TaskStatus;
		readonly statusLabels: readonly string[];
	}[];
}

type RepoOutcome =
	| {
			readonly ok: true;
			readonly changes: ReadonlyMap<
				ProjectId,
				{ readonly added: number; readonly updated: number }
			>;
	  }
	| { readonly ok: false; readonly failure: IssueReadFailure };

type TaskRow = typeof tasks.$inferSelect;
type AgentName = { readonly name: string } | null;

const rowid = sql`rowid`;
/** The GitHub repo a project's repo gets its issues from: itself, or the one a local repo's origin names. Null when it has none. */
const issuesFrom = sql`case when ${projectRepos.kind} = 'github' then ${projectRepos.key} else json_extract(${projectRepos.origin}, '$.repo') end`;

export function createBoards(deps: {
	readonly db: Database;
	readonly projects: Projects;
	readonly github: GitHub;
}): Boards {
	const { db, projects, github } = deps;
	const boardSyncs = new Map<BoardId, Promise<SyncResult>>();
	/** One read per GitHub repo at a time, by lower-case key. Two boards that share a repo share its read. */
	const repoSyncs = new Map<string, Promise<RepoOutcome>>();
	const stopping = new AbortController();
	let closing: Promise<void> | undefined;

	const changed = (boardId: BoardId): ServerEvent[] => [
		{ type: "board.changed", boardId },
	];

	const toBoard = (read: Reader, row: typeof boards.$inferSelect): Board => {
		const failure = row.syncFailure;
		const [first, ...rest] = failure?.failures ?? [];
		return {
			id: row.id,
			name: row.name,
			statusLabels: StatusLabels.parse(row.statusLabels),
			projectIds: nonEmpty(
				read
					.select({ projectId: boardProjects.projectId })
					.from(boardProjects)
					.where(eq(boardProjects.boardId, row.id))
					.orderBy(asc(rowid))
					.all()
					.map((link) => link.projectId),
			),
			...(row.lastSyncedAt === null ? {} : { lastSyncedAt: row.lastSyncedAt }),
			sync: boardSyncs.has(row.id)
				? { kind: "syncing" }
				: failure && first
					? {
							kind: "failed",
							at: failure.at,
							failures: [
								SyncFailure.parse(first),
								...rest.map((entry) => SyncFailure.parse(entry)),
							],
						}
					: { kind: "idle" },
		};
	};

	const getBoard = (id: BoardId): Board =>
		toBoard(db.read, requireBoard(db.read, id));

	const requireProjects = (tx: Tx, ids: readonly ProjectId[]) => {
		const found = new Set(
			tx
				.select({ id: projectRows.id })
				.from(projectRows)
				.where(inArray(projectRows.id, [...ids]))
				.all()
				.map((row) => row.id),
		);
		if (ids.some((id) => !found.has(id))) {
			throw new ApiError(notFound("project").error);
		}
	};

	/** Each GitHub repo the projects get issues from once, whatever the casing of its key or the kind of repo that names it. */
	const issueRepos = (projectIds: readonly ProjectId[]): RepoKey[] => {
		const byLower = new Map<string, RepoKey>();
		for (const id of projectIds) {
			for (const repo of projects.get(id).repos) {
				const key =
					repo.kind === "github"
						? repoKey(repo)
						: repo.origin?.kind === "github"
							? RepoKey.parse(repo.origin.repo)
							: undefined;
				if (key !== undefined && !byLower.has(key.toLowerCase()))
					byLower.set(key.toLowerCase(), key);
			}
		}
		return [...byLower.values()];
	};

	const readRepo = async (key: RepoKey): Promise<RepoOutcome> => {
		const name = RepoName.parse(key);
		const open = await github.openIssues(name, stopping.signal);
		if (!open.ok) return open;
		const listed = new Set(open.value.map((issue) => issue.number));
		// A task whose issue left the open list was closed, deleted, or transferred. Only its own read tells which.
		const left = new Set(
			db.read
				.select({ number: tasks.number })
				.from(tasks)
				.where(and(sameRepo(key), eq(tasks.issueState, "open")))
				.all()
				.map((row) => row.number)
				.filter((number) => !listed.has(number)),
		);
		const looked = new Map<number, GitHubIssue | undefined>();
		for (const number of left) {
			const read = await github.issue(name, number, stopping.signal);
			if (!read.ok) return read;
			looked.set(number, read.value);
		}
		if (stopping.signal.aborted) {
			return {
				ok: false,
				failure: {
					reason: "github_unavailable",
					message: "the server is stopping",
				},
			};
		}
		return db.commit((tx) => applyIssues(tx, key, open.value, looked));
	};

	const syncRepo = (key: RepoKey): Promise<RepoOutcome> => {
		const lower = key.toLowerCase();
		const running = repoSyncs.get(lower);
		if (running) return running;
		const started = readRepo(key).finally(() => repoSyncs.delete(lower));
		repoSyncs.set(lower, started);
		return started;
	};

	const drive = async (id: BoardId): Promise<SyncResult> => {
		try {
			const board = getBoard(id);
			db.commit(() => ({ value: undefined, events: changed(id) }));
			const failures: SyncFailure[] = (
				await projects.refreshOrigins(board.projectIds)
			).map((folder) => ({ ...folder, reason: "folder_unreadable" }));
			const repos = issueRepos(board.projectIds);
			if (repos.length === 0 && failures.length === 0) {
				throw new ApiError({
					code: "conflict",
					message:
						"no project on this board has a GitHub repo, or a local repo whose origin remote is a GitHub repo, so there are no issues to sync",
				});
			}
			let added = 0;
			let updated = 0;
			// An expired sign-in or a spent rate limit fails every later repo too, so the rest are not asked.
			let blocked: IssueReadFailure | undefined;
			for (const repo of repos) {
				const outcome: RepoOutcome = blocked
					? { ok: false, failure: blocked }
					: await syncRepo(repo);
				if (!outcome.ok) {
					failures.push({ repo, ...outcome.failure });
					if (
						outcome.failure.reason === "auth_expired" ||
						outcome.failure.reason === "rate_limited"
					) {
						blocked = outcome.failure;
					}
					continue;
				}
				for (const projectId of board.projectIds) {
					const change = outcome.changes.get(projectId);
					added += change?.added ?? 0;
					updated += change?.updated ?? 0;
				}
			}
			if (stopping.signal.aborted)
				throw new Error("the boards store is closed");
			boardSyncs.delete(id);
			db.commit((tx) => {
				const at = new Date().toISOString();
				tx.update(boards)
					.set(
						failures.length === 0
							? { lastSyncedAt: at, syncFailure: null }
							: { syncFailure: { at, failures } },
					)
					.where(eq(boards.id, id))
					.run();
				return { value: undefined, events: changed(id) };
			});
			return { board: getBoard(id), added, updated };
		} catch (error) {
			if (boardSyncs.delete(id) && !stopping.signal.aborted) {
				db.commit(() => ({ value: undefined, events: changed(id) }));
			}
			throw error;
		}
	};

	const tasksOf = (projectIds: readonly ProjectId[]): Task[] =>
		db.read
			.select({ task: tasks, agent: { name: agents.name } })
			.from(tasks)
			.leftJoin(agents, eq(agents.id, tasks.agentId))
			.where(
				and(
					inArray(tasks.projectId, [...projectIds]),
					// Not a join: a project may have one GitHub repo twice, as itself and as a local repo's origin.
					exists(
						db.read
							.select({ projectId: projectRepos.projectId })
							.from(projectRepos)
							.where(
								and(
									eq(projectRepos.projectId, tasks.projectId),
									sql`lower(${issuesFrom}) = lower(${tasks.repoKey})`,
								),
							),
					),
				),
			)
			.orderBy(
				desc(tasks.updatedAt),
				asc(sql`lower(${tasks.repoKey})`),
				desc(tasks.number),
			)
			.all()
			.map(({ task, agent }) => toTask(task, agent));

	return {
		list() {
			return db.read
				.select()
				.from(boards)
				.orderBy(asc(rowid))
				.all()
				.map((row) => {
					const board = toBoard(db.read, row);
					const counts = Object.fromEntries(
						taskStatuses.map((status) => [status, 0]),
					) as Record<TaskStatus, number>;
					for (const task of tasksOf(board.projectIds)) {
						counts[columnOf(task, board.statusLabels).status]++;
					}
					return { ...board, counts };
				});
		},

		get(id) {
			const board = getBoard(id);
			return {
				board,
				tasks: tasksOf(board.projectIds).map((task) => ({
					...task,
					...columnOf(task, board.statusLabels),
				})),
			};
		},

		create(input) {
			const id = BoardId.parse(randomUUID());
			const projectIds = unique(input.projectIds);
			db.commit((tx) => {
				requireProjects(tx, projectIds);
				tx.insert(boards)
					.values({
						id,
						name: input.name,
						statusLabels: input.statusLabels,
						createdAt: new Date().toISOString(),
					})
					.run();
				tx.insert(boardProjects)
					.values(projectIds.map((projectId) => ({ boardId: id, projectId })))
					.run();
				return { value: undefined, events: changed(id) };
			});
			return getBoard(id);
		},

		update(id, input) {
			const projectIds = unique(input.projectIds);
			db.commit((tx) => {
				const row = requireBoard(tx, id);
				const before = toBoard(tx, row);
				const linked = before.projectIds;
				const sameLinks =
					linked.length === projectIds.length &&
					linked.every((projectId, i) => projectId === projectIds[i]);
				const sameLabels = taskStatuses.every(
					(status) =>
						before.statusLabels[status].join("\n") ===
						input.statusLabels[status].join("\n"),
				);
				if (row.name === input.name && sameLinks && sameLabels) {
					return { value: undefined, events: [] };
				}
				requireProjects(tx, projectIds);
				tx.update(boards)
					.set({ name: input.name, statusLabels: input.statusLabels })
					.where(eq(boards.id, id))
					.run();
				if (!sameLinks) {
					tx.delete(boardProjects).where(eq(boardProjects.boardId, id)).run();
					tx.insert(boardProjects)
						.values(projectIds.map((projectId) => ({ boardId: id, projectId })))
						.run();
				}
				return { value: undefined, events: changed(id) };
			});
			return getBoard(id);
		},

		remove(id) {
			db.commit((tx) => {
				tx.delete(boardProjects).where(eq(boardProjects.boardId, id)).run();
				const { changes } = tx.delete(boards).where(eq(boards.id, id)).run();
				return { value: undefined, events: changes > 0 ? changed(id) : [] };
			});
		},

		sync(id) {
			const running = boardSyncs.get(id);
			if (running) return running;
			if (closing !== undefined) throw new Error("the boards store is closed");
			requireBoard(db.read, id);
			const started = Promise.resolve().then(() => drive(id));
			boardSyncs.set(id, started);
			return started;
		},

		task(id) {
			const { row, agent } = requireTask(db.read, id);
			return {
				task: toTask(row, agent),
				activity: db.read
					.select()
					.from(taskEvents)
					.where(eq(taskEvents.taskId, id))
					.orderBy(asc(taskEvents.id))
					.all()
					.map(toActivity),
			};
		},

		assign(id, agentId) {
			db.commit((tx) => {
				const { row, agent: before } = requireTask(tx, id);
				if (row.agentId === agentId) return { value: undefined, events: [] };
				const after =
					agentId === null
						? undefined
						: tx
								.select({ id: agents.id, name: agents.name })
								.from(agents)
								.where(eq(agents.id, agentId))
								.get();
				if (agentId !== null && !after) {
					throw new ApiError(notFound("agent").error);
				}
				tx.update(tasks).set({ agentId }).where(eq(tasks.id, id)).run();
				const at = new Date().toISOString();
				const by = { kind: "person" };
				tx.insert(taskEvents)
					.values(
						after
							? { taskId: id, at, kind: "assigned", data: { agent: after, by } }
							: {
									taskId: id,
									at,
									kind: "unassigned",
									data: {
										agent: { id: row.agentId, name: before?.name ?? "" },
										by,
									},
								},
					)
					.run();
				return {
					value: undefined,
					events: [
						{
							type: "task.assigned",
							taskId: id,
							projectId: row.projectId,
							...(agentId === null ? {} : { agentId }),
						},
					],
				};
			});
			const { row, agent } = requireTask(db.read, id);
			return toTask(row, agent);
		},

		projectTasks(projectId) {
			const linking = db.read
				.select({ board: boards })
				.from(boardProjects)
				.innerJoin(boards, eq(boards.id, boardProjects.boardId))
				.where(eq(boardProjects.projectId, projectId))
				.orderBy(asc(sql`${boards}.rowid`))
				.all()
				.map(({ board }) => ({
					board: { id: board.id, name: board.name },
					statusLabels: StatusLabels.parse(board.statusLabels),
				}));
			return tasksOf([projectId]).map((task) => ({
				task,
				columns: linking.map(({ board, statusLabels }) => ({
					board,
					...columnOf(task, statusLabels),
				})),
			}));
		},

		labels(projectIds) {
			if (projectIds.length === 0) return [];
			const byLower = new Map<string, string>();
			for (const task of tasksOf(projectIds)) {
				for (const label of task.labels) {
					if (!byLower.has(label.toLowerCase())) {
						byLower.set(label.toLowerCase(), label);
					}
				}
			}
			return [...byLower.values()].sort((a, b) =>
				a.toLowerCase() < b.toLowerCase() ? -1 : 1,
			);
		},

		hasBoard(projectId) {
			return (
				db.read
					.select({ boardId: boardProjects.boardId })
					.from(boardProjects)
					.where(eq(boardProjects.projectId, projectId))
					.limit(1)
					.get() !== undefined
			);
		},

		close() {
			closing ??= (async () => {
				stopping.abort();
				await Promise.allSettled([...boardSyncs.values()]);
			})();
			return closing;
		},
	};
}

/**
 * Writes one repo's issues into the tasks of every project that has the repo, in the caller's transaction.
 * `looked` holds the issues that left the open list, each read by number, with `undefined` for one GitHub no longer shows.
 */
function applyIssues(
	tx: Tx,
	key: RepoKey,
	open: readonly GitHubIssue[],
	looked: ReadonlyMap<number, GitHubIssue | undefined>,
): { value: RepoOutcome; events: ServerEvent[] } {
	const at = new Date().toISOString();
	const events: ServerEvent[] = [];
	const changes = new Map<ProjectId, { added: number; updated: number }>();
	const record = (taskId: TaskId, kind: string, data: object) =>
		tx.insert(taskEvents).values({ taskId, at, kind, data }).run();
	/**
	 * `changed` means the sync changed something a person sees as a change. `refreshed` means it only cleared
	 * the mark of the sync before, or copied the issue's time or URL.
	 */
	const refresh = (
		row: TaskRow,
		issue: GitHubIssue,
	): "changed" | "refreshed" | "same" => {
		const fields: TaskField[] = [];
		if (row.title !== issue.title) fields.push("title");
		if (row.body !== issue.body) fields.push("body");
		if (!sameSet(row.labels, issue.labels)) fields.push("labels");
		if (!sameSet(row.assignees, issue.assignees)) fields.push("assignees");
		const stateChanged = row.issueState !== issue.state;
		const touched = fields.length > 0 || stateChanged;
		if (
			!touched &&
			row.synced === null &&
			row.issueUrl === issue.url &&
			row.updatedAt === issue.updatedAt
		) {
			return "same";
		}
		tx.update(tasks)
			.set({
				title: issue.title,
				body: issue.body,
				labels: [...issue.labels],
				assignees: [...issue.assignees],
				issueState: issue.state,
				issueUrl: issue.url,
				synced: touched ? "updated" : null,
				updatedAt: issue.updatedAt,
			})
			.where(eq(tasks.id, row.id))
			.run();
		if (fields.length > 0) record(row.id, "updated", { fields });
		if (stateChanged) record(row.id, "issue_state", { state: issue.state });
		return touched ? "changed" : "refreshed";
	};
	const unmark = (row: TaskRow): boolean => {
		if (row.synced === null) return false;
		tx.update(tasks).set({ synced: null }).where(eq(tasks.id, row.id)).run();
		return true;
	};

	const owners = tx
		.selectDistinct({ projectId: projectRepos.projectId })
		.from(projectRepos)
		.where(sql`lower(${issuesFrom}) = ${key.toLowerCase()}`)
		.all();
	for (const { projectId } of owners) {
		const known = new Map(
			tx
				.select()
				.from(tasks)
				.where(and(eq(tasks.projectId, projectId), sameRepo(key)))
				.all()
				.map((row) => [row.number, row]),
		);
		let added = 0;
		let updated = 0;
		let unmarked = 0;
		for (const issue of open) {
			const row = known.get(issue.number);
			known.delete(issue.number);
			if (row) {
				const did = refresh(row, issue);
				if (did === "changed") updated++;
				else if (did === "refreshed") unmarked++;
				continue;
			}
			const id = TaskId.parse(randomUUID());
			tx.insert(tasks)
				.values({
					id,
					projectId,
					repoKey: key,
					number: issue.number,
					issueUrl: issue.url,
					issueState: issue.state,
					title: issue.title,
					body: issue.body,
					labels: [...issue.labels],
					assignees: [...issue.assignees],
					synced: "new",
					createdAt: at,
					updatedAt: issue.updatedAt,
				})
				.run();
			record(id, "imported", {});
			added++;
		}
		for (const row of known.values()) {
			// A closed or missing task stays as it is until its issue is open again.
			// One that another sync imported after this one read has no lookup, and waits for the next sync.
			if (row.issueState !== "open" || !looked.has(row.number)) {
				if (unmark(row)) unmarked++;
				continue;
			}
			const issue = looked.get(row.number);
			if (issue) {
				const did = refresh(row, issue);
				if (did === "changed") updated++;
				else if (did === "refreshed") unmarked++;
				continue;
			}
			tx.update(tasks)
				.set({ issueState: "missing", synced: "updated" })
				.where(eq(tasks.id, row.id))
				.run();
			record(row.id, "issue_state", { state: "missing" });
			updated++;
		}
		changes.set(projectId, { added, updated });
		if (added + updated + unmarked > 0) {
			events.push({ type: "tasks.synced", projectId });
		}
	}
	return { value: { ok: true, changes }, events };
}

function sameRepo(key: RepoKey) {
	return sql`lower(${tasks.repoKey}) = ${key.toLowerCase()}`;
}

function sameSet(a: readonly string[], b: readonly string[]): boolean {
	return (
		a.length === b.length &&
		[...a].sort().join("\n") === [...b].sort().join("\n")
	);
}

function unique(ids: readonly [ProjectId, ...ProjectId[]]): ProjectId[] {
	return [...new Set(ids)];
}

function nonEmpty(ids: ProjectId[]): [ProjectId, ...ProjectId[]] {
	const [first, ...rest] = ids;
	if (!first) throw new Error("expected a board to link at least one project");
	return [first, ...rest];
}

function requireBoard(read: Reader, id: BoardId) {
	const row = read.select().from(boards).where(eq(boards.id, id)).get();
	if (!row) throw new ApiError(notFound("board").error);
	return row;
}

function requireTask(
	read: Reader,
	id: TaskId,
): { row: TaskRow; agent: AgentName } {
	const found = read
		.select({ row: tasks, agent: { name: agents.name } })
		.from(tasks)
		.leftJoin(agents, eq(agents.id, tasks.agentId))
		.where(eq(tasks.id, id))
		.get();
	if (!found) throw new ApiError(notFound("task").error);
	return found;
}

function toTask(row: TaskRow, agent: AgentName): Task {
	const slash = row.repoKey.indexOf("/");
	return {
		id: row.id,
		projectId: row.projectId,
		issue: {
			repo: {
				owner: row.repoKey.slice(0, slash),
				name: row.repoKey.slice(slash + 1),
			},
			number: row.number,
			url: row.issueUrl,
			state: row.issueState,
		},
		title: row.title,
		body: row.body,
		labels: row.labels,
		assignees: row.assignees,
		...(row.agentId !== null && agent
			? { agent: { id: row.agentId, name: agent.name } }
			: {}),
		...(row.synced === null ? {} : { synced: row.synced }),
		updatedAt: row.updatedAt,
	};
}

function toActivity(row: typeof taskEvents.$inferSelect): TaskActivity {
	return TaskActivity.parse({
		...row.data,
		id: row.id,
		at: row.at,
		kind: row.kind,
	});
}
