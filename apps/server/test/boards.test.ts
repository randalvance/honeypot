import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	realpathSync,
	rmSync,
	statSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { hc } from "hono/client";
import { expect, onTestFinished, test, vi } from "vitest";
import type { AppType } from "../src/app.ts";
import type { StoredEvent } from "../src/events.ts";
import type { AgentId } from "../src/modules/agents/model.ts";
import type {
	BoardId,
	StatusLabels,
	Task,
	TaskId,
} from "../src/modules/boards/model.ts";
import type { ProjectId } from "../src/modules/projects/model.ts";
import { git, initRepo } from "./git.ts";
import { type StubRepo, startGitHubStub } from "./github-stub.ts";
import {
	errorOf,
	headSeq,
	readEvents,
	startFresh,
	tempDbPath,
} from "./support.ts";

/** `serverUrl` stands in for the GitHub host that remotes name. Without it, repos clone from the stub's folder. */
async function serve(repos: Record<string, StubRepo>, serverUrl?: URL) {
	const github = await startGitHubStub(repos);
	onTestFinished(() => github.close());
	originRoot = github.config.serverUrl;
	const dbPath = tempDbPath();
	const server = await startFresh(dbPath, {
		github: { ...github.config, ...(serverUrl ? { serverUrl } : {}) },
	});
	return { github, server, dbPath, api: hc<AppType>(server.url.href).api };
}

let originRoot: URL;

/** The URL a clone of `name` from the stub has as its origin. */
const originUrl = (name: string) => new URL(`${name}.git`, originRoot).href;

/** A repo in a new folder beside the database, with `origin` set to `remote` and nothing pushed. */
async function localRepo(dbPath: string, name: string, remote?: string) {
	const folder = join(dirname(dbPath), name);
	await initRepo(folder, "main");
	if (remote !== undefined)
		await git(folder, "remote", "add", "origin", remote);
	return realpathSync(folder);
}

/** Every file of the folder with its size and time of last change, `.git` included. */
function folderState(folder: string): string[] {
	return readdirSync(folder, { recursive: true, withFileTypes: true })
		.filter((entry) => entry.isFile())
		.map((entry) => {
			const path = join(entry.parentPath, entry.name);
			const { size, mtimeMs } = statSync(path);
			return `${path} ${size} ${mtimeMs}`;
		})
		.sort();
}

async function readProject(api: Api, projectId: ProjectId) {
	const response = await api.projects[":projectId"].$get({
		param: { projectId },
	});
	if (response.status !== 200) {
		throw new Error(`get project answered ${response.status}`);
	}
	return (await response.json()).project;
}

type Served = Awaited<ReturnType<typeof serve>>;
type Api = Served["api"];

async function createProject(api: Api, name: string, repos: string[]) {
	const response = await api.projects.$post({ json: { name, repos } });
	if (response.status !== 201) {
		throw new Error(`create project answered ${response.status}`);
	}
	return (await response.json()).project;
}

const statusLabels: StatusLabels = {
	backlog: [],
	ready: ["status: ready"],
	in_progress: ["status: in progress"],
	in_review: ["status: in review"],
	done: [],
};

async function createBoard(
	api: Api,
	name: string,
	projectIds: string[],
	labels: Partial<StatusLabels> = {},
) {
	const response = await api.boards.$post({
		json: { name, projectIds, statusLabels: { ...statusLabels, ...labels } },
	});
	if (response.status !== 201) {
		throw new Error(`create board answered ${response.status}`);
	}
	return (await response.json()).board;
}

async function sync(api: Api, boardId: BoardId) {
	const response = await api.boards[":boardId"].sync.$post({
		param: { boardId },
	});
	if (response.status !== 200) {
		throw new Error(`sync answered ${response.status}`);
	}
	return response.json();
}

async function readBoard(api: Api, boardId: BoardId) {
	const response = await api.boards[":boardId"].$get({ param: { boardId } });
	if (response.status !== 200) {
		throw new Error(`get board answered ${response.status}`);
	}
	return response.json();
}

async function listBoards(api: Api) {
	const response = await api.boards.$get();
	if (response.status !== 200) {
		throw new Error(`list boards answered ${response.status}`);
	}
	return (await response.json()).boards;
}

async function readTask(api: Api, taskId: TaskId) {
	const response = await api.tasks[":taskId"].$get({ param: { taskId } });
	if (response.status !== 200) {
		throw new Error(`get task answered ${response.status}`);
	}
	return response.json();
}

async function createAgent(api: Api, name: string) {
	const response = await api.agents.$post({
		json: { name, profile: { systemPrompt: "", skills: [], mcpServers: {} } },
	});
	if (response.status !== 201) {
		throw new Error(`create agent answered ${response.status}`);
	}
	return (await response.json()).agent;
}

async function assign(api: Api, taskId: TaskId, agentId: AgentId | null) {
	const response = await api.tasks[":taskId"].agent.$put({
		param: { taskId },
		json: { agentId },
	});
	if (response.status !== 200) {
		throw new Error(`assign answered ${response.status}`);
	}
	return (await response.json()).task;
}

async function relabel(
	api: Api,
	board: { id: BoardId; name: string; projectIds: readonly string[] },
	labels: Partial<StatusLabels>,
) {
	const response = await api.boards[":boardId"].$put({
		param: { boardId: board.id },
		json: {
			name: board.name,
			projectIds: [...board.projectIds],
			statusLabels: { ...statusLabels, ...labels },
		},
	});
	if (response.status !== 200) {
		throw new Error(`update board answered ${response.status}`);
	}
	return (await response.json()).board;
}

function numbered<T extends Task>(tasks: readonly T[], number: number): T {
	const task = tasks.find((t) => t.issue.number === number);
	if (!task) throw new Error(`no task for issue ${number}`);
	return task;
}

/** A server with one project on `acme/api` and one board that links it. */
async function oneBoard(repo: StubRepo) {
	const served = await serve({ "acme/api": repo });
	const project = await createProject(served.api, "API", ["acme/api"]);
	const board = await createBoard(served.api, "Launch", [project.id]);
	return { ...served, project, board };
}

test("a sync turns each open issue into one task in backlog, with the issue's fields and link", async () => {
	const { api, board, project } = await oneBoard({
		defaultBranch: "main",
		issues: [
			{
				number: 12,
				title: "Gift card is not applied",
				body: "Steps\n\n1. Add an item",
				labels: ["bug", "checkout"],
				assignees: ["mira"],
			},
			{ number: 13, title: "A pull request", pullRequest: true },
			{ number: 14, title: "Already closed", state: "closed" },
		],
	});
	expect((await readBoard(api, board.id)).board, "before any sync").toEqual({
		id: board.id,
		name: "Launch",
		projectIds: [project.id],
		statusLabels,
		sync: { kind: "idle" },
	});

	const result = await sync(api, board.id);
	expect(result).toMatchObject({
		added: 1,
		updated: 0,
		board: { sync: { kind: "idle" }, lastSyncedAt: expect.any(String) },
	});
	const { tasks } = await readBoard(api, board.id);
	expect(tasks).toEqual([
		{
			id: expect.any(String),
			projectId: project.id,
			issue: {
				repo: { owner: "acme", name: "api" },
				number: 12,
				url: "https://github.com/acme/api/issues/12",
				state: "open",
			},
			title: "Gift card is not applied",
			body: "Steps\n\n1. Add an item",
			labels: ["bug", "checkout"],
			assignees: ["mira"],
			status: "backlog",
			statusLabels: [],
			synced: "new",
			updatedAt: expect.any(String),
		},
	]);
	const [task] = tasks;
	if (!task) throw new Error("no task");
	expect((await readTask(api, task.id)).activity).toEqual([
		{ id: expect.any(Number), at: expect.any(String), kind: "imported" },
	]);
	expect(await listBoards(api)).toMatchObject([
		{
			id: board.id,
			counts: { backlog: 1, ready: 0, in_progress: 0, in_review: 0, done: 0 },
		},
	]);
});

test("a sync reads every page of a repo's issues", async () => {
	const { api, board, github } = await oneBoard({
		defaultBranch: "main",
		issues: Array.from({ length: 7 }, (_, i) => ({
			number: i + 1,
			title: `Issue ${i + 1}`,
		})),
	});
	github.setIssuePageSize(3);
	expect(await sync(api, board.id)).toMatchObject({ added: 7 });
	expect((await readBoard(api, board.id)).tasks).toHaveLength(7);
});

test("a second sync copies what changed on GitHub and says what it did", async () => {
	const { api, board, github } = await oneBoard({
		defaultBranch: "main",
		issues: [
			{ number: 1, title: "One", labels: ["bug"], assignees: ["mira"] },
			{ number: 2, title: "Two" },
		],
	});
	await sync(api, board.id);

	const issue = github.issues("acme/api")[0];
	if (!issue) throw new Error("no issue");
	issue.title = "One, renamed";
	issue.body = "Now with a body";
	issue.labels = ["bug", "p1"];
	issue.assignees = [];
	github.issues("acme/api").push({ number: 3, title: "Three" });

	expect(await sync(api, board.id)).toMatchObject({ added: 1, updated: 1 });
	const second = (await readBoard(api, board.id)).tasks;
	expect(numbered(second, 1)).toMatchObject({
		title: "One, renamed",
		body: "Now with a body",
		labels: ["bug", "p1"],
		assignees: [],
		status: "backlog",
		synced: "updated",
	});
	expect(numbered(second, 2).synced, "the first sync's mark is gone").toBe(
		undefined,
	);
	expect(numbered(second, 3)).toMatchObject({
		status: "backlog",
		synced: "new",
	});
	const { activity } = await readTask(api, numbered(second, 1).id);
	expect(activity.map((entry) => entry.kind)).toEqual(["imported", "updated"]);
	expect(activity[1]).toMatchObject({
		fields: ["title", "body", "labels", "assignees"],
	});
});

test("a closed issue is in done and a reopened one is back in backlog, and the activity says what the sync saw", async () => {
	const { api, board, github, server } = await oneBoard({
		defaultBranch: "main",
		issues: [{ number: 1, title: "One" }],
	});
	await sync(api, board.id);
	const [task] = (await readBoard(api, board.id)).tasks;
	if (!task) throw new Error("no task");
	const issue = github.issues("acme/api")[0];
	if (!issue) throw new Error("no issue");

	issue.state = "closed";
	issue.title = "One, fixed";
	const head = await headSeq(server.url);
	expect(await sync(api, board.id)).toMatchObject({ added: 0, updated: 1 });
	expect((await readBoard(api, board.id)).tasks).toMatchObject([
		{
			id: task.id,
			title: "One, fixed",
			status: "done",
			issue: { state: "closed" },
		},
	]);
	const events = await readEvents(server.url, { after: head, count: 3 });
	expect(events.map((event) => event.type)).toEqual([
		"board.changed",
		"tasks.synced",
		"board.changed",
	]);
	const before = github.requests.length;
	expect(await sync(api, board.id)).toMatchObject({ added: 0, updated: 0 });
	expect(
		github.requests.slice(before),
		"a closed issue is not read again",
	).toEqual(["/repos/acme/api/issues"]);
	expect((await readBoard(api, board.id)).tasks[0]?.status).toBe("done");

	issue.state = "open";
	expect(await sync(api, board.id)).toMatchObject({ added: 0, updated: 1 });
	expect((await readBoard(api, board.id)).tasks).toMatchObject([
		{ id: task.id, status: "backlog", issue: { state: "open" } },
	]);
	const { activity } = await readTask(api, task.id);
	expect(
		activity.flatMap((entry) =>
			entry.kind === "issue_state" ? [entry.state] : [entry.kind],
		),
	).toEqual(["imported", "updated", "closed", "open"]);
});

test("nothing in the API sets a task's status", async () => {
	const { api, board, server } = await oneBoard({
		defaultBranch: "main",
		issues: [{ number: 1, title: "One" }],
	});
	await sync(api, board.id);
	const [task] = (await readBoard(api, board.id)).tasks;
	if (!task) throw new Error("no task");
	for (const method of ["PATCH", "PUT", "POST", "DELETE"]) {
		const response = await fetch(new URL(`/api/tasks/${task.id}`, server.url), {
			method,
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ status: "done" }),
		});
		expect(response.status, method).toBe(404);
	}
	const viaAgent = await fetch(
		new URL(`/api/tasks/${task.id}/agent`, server.url),
		{
			method: "PUT",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ agentId: null, status: "done" }),
		},
	);
	expect(viaAgent.status, "an assignment takes nothing else").toBe(400);
	expect((await readBoard(api, board.id)).tasks[0]?.status).toBe("backlog");
});

test("an open issue is in the furthest column one of its labels names, ignoring case, and in backlog with none", async () => {
	const { api, board } = await oneBoard({
		defaultBranch: "main",
		issues: [
			{ number: 1, title: "No label", labels: ["bug"] },
			{ number: 2, title: "Ready", labels: ["Status: Ready", "bug"] },
			{
				number: 3,
				title: "Three status labels",
				labels: ["status: ready", "status: in review", "status: in progress"],
			},
		],
	});
	await sync(api, board.id);
	const { tasks } = await readBoard(api, board.id);
	expect(
		[1, 2, 3].map((n) => {
			const task = numbered(tasks, n);
			return [task.status, task.statusLabels];
		}),
	).toEqual([
		["backlog", []],
		["ready", ["Status: Ready"]],
		["in_review", ["status: in review"]],
	]);
	expect(await listBoards(api)).toMatchObject([
		{ counts: { backlog: 1, ready: 1, in_progress: 0, in_review: 1, done: 0 } },
	]);
});

test("a closed issue is in done whatever its labels, and done may have labels of its own", async () => {
	const { api, github } = await serve({
		"acme/api": {
			defaultBranch: "main",
			issues: [
				{ number: 1, title: "Closing", labels: ["status: in progress"] },
				{ number: 2, title: "Shipped but open", labels: ["shipped"] },
			],
		},
	});
	const project = await createProject(api, "API", ["acme/api"]);
	const board = await createBoard(api, "Launch", [project.id], {
		done: ["shipped"],
	});
	await sync(api, board.id);
	const [closing] = github.issues("acme/api");
	if (!closing) throw new Error("no issue");
	closing.state = "closed";
	await sync(api, board.id);
	const { tasks } = await readBoard(api, board.id);
	expect(numbered(tasks, 1)).toMatchObject({
		status: "done",
		statusLabels: [],
		labels: ["status: in progress"],
		issue: { state: "closed" },
	});
	expect(numbered(tasks, 2)).toMatchObject({
		status: "done",
		statusLabels: ["shipped"],
		issue: { state: "open" },
	});
});

test("saving a board's status labels moves its tasks at once, with no sync, and only on that board", async () => {
	const { api, github, server } = await serve({
		"acme/api": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "An epic", labels: ["epic"] }],
		},
	});
	const project = await createProject(api, "API", ["acme/api"]);
	const board = await createBoard(api, "Launch", [project.id]);
	const other = await createBoard(api, "Other", [project.id]);
	await sync(api, board.id);
	expect((await readBoard(api, board.id)).tasks[0]?.status).toBe("backlog");
	const requests = github.requests.length;
	const head = await headSeq(server.url);

	const saved = await relabel(api, board, { in_progress: ["EPIC"] });
	expect(saved.statusLabels.in_progress).toEqual(["EPIC"]);
	expect((await readBoard(api, board.id)).tasks).toMatchObject([
		{ status: "in_progress", statusLabels: ["epic"] },
	]);
	expect(
		(await readBoard(api, other.id)).tasks,
		"the other board has its own labels",
	).toMatchObject([{ status: "backlog", statusLabels: [] }]);
	expect(await listBoards(api)).toMatchObject([
		{ id: board.id, counts: { backlog: 0, in_progress: 1 } },
		{ id: other.id, counts: { backlog: 1, in_progress: 0 } },
	]);
	expect(github.requests.length, "no request to GitHub").toBe(requests);
	const events = await readEvents(server.url, { after: head, count: 1 });
	expect(events).toMatchObject([{ type: "board.changed", boardId: board.id }]);
	await relabel(api, board, { in_progress: ["EPIC"] });
	expect(await headSeq(server.url), "the same labels again").toBe(head + 1);
});

test("a label names one status on a board, and a label needs a name", async () => {
	const { api, board } = await oneBoard({ defaultBranch: "main", issues: [] });
	const put = (labels: Partial<StatusLabels>) =>
		api.boards[":boardId"].$put({
			param: { boardId: board.id },
			json: {
				name: board.name,
				projectIds: [...board.projectIds],
				statusLabels: { ...statusLabels, ...labels },
			},
		});
	const twice = await put({ ready: ["Epic"], done: ["epic"] });
	expect(twice.status).toBe(400);
	expect(await errorOf(twice)).toMatchObject({
		issues: [
			{
				path: "statusLabels.done.0",
				message: "the label epic already names a status on this board",
			},
		],
	});
	expect((await put({ ready: [" "] })).status).toBe(400);
	const missing = await api.boards.$post({
		json: { name: "No labels", projectIds: [...board.projectIds] } as never,
	});
	expect(missing.status).toBe(400);
	expect((await readBoard(api, board.id)).board.statusLabels).toEqual(
		statusLabels,
	);
});

test("the known labels are those on the tasks of the projects asked for, once each", async () => {
	const { api } = await serve({
		"acme/api": {
			defaultBranch: "main",
			issues: [
				{ number: 1, title: "One", labels: ["epic", "Bug"] },
				{ number: 2, title: "Two", labels: ["bug", "area: api"] },
			],
		},
		"acme/web": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Web", labels: ["web only"] }],
		},
	});
	const apiProject = await createProject(api, "API", ["acme/api"]);
	const webProject = await createProject(api, "Web", ["acme/web"]);
	const board = await createBoard(api, "Both", [apiProject.id, webProject.id]);
	await sync(api, board.id);
	const labelsOf = async (projectId: string | string[]) => {
		const response = await api.boards.labels.$get({ query: { projectId } });
		if (response.status !== 200) throw new Error(`${response.status}`);
		return (await response.json()).labels;
	};
	expect(await labelsOf(apiProject.id)).toEqual(["area: api", "bug", "epic"]);
	expect(await labelsOf([apiProject.id, webProject.id])).toEqual([
		"area: api",
		"bug",
		"epic",
		"web only",
	]);
});

test.each([
	["deleted", "deleted"],
	["transferred", { transferredTo: "acme/web", number: 9 }],
] as const)(
	"an issue that was %s stays on the board as missing, in its column",
	async (_, gone) => {
		const { api, board, github } = await oneBoard({
			defaultBranch: "main",
			issues: [
				{ number: 1, title: "One", labels: ["status: ready"] },
				{ number: 2, title: "Two" },
			],
		});
		await sync(api, board.id);
		const issue = github.issues("acme/api")[0];
		if (!issue) throw new Error("no issue");
		issue.gone = gone;

		expect(await sync(api, board.id)).toMatchObject({ added: 0, updated: 1 });
		const after = (await readBoard(api, board.id)).tasks;
		expect(after).toHaveLength(2);
		expect(numbered(after, 1)).toMatchObject({
			title: "One",
			status: "ready",
			issue: { state: "missing" },
		});
		expect(
			await sync(api, board.id),
			"a missing issue is not read again",
		).toMatchObject({ added: 0, updated: 0 });
	},
);

test("a sync with no change on GitHub changes no task and writes no activity", async () => {
	const { api, board, server } = await oneBoard({
		defaultBranch: "main",
		issues: [
			{ number: 1, title: "One", labels: ["b", "a"] },
			{ number: 2, title: "Two" },
		],
	});
	await sync(api, board.id);
	const first = (await readBoard(api, board.id)).tasks;
	const activityOf = async () =>
		Promise.all(first.map(async (t) => (await readTask(api, t.id)).activity));

	// The sync before marked both tasks new, and the mark lasts until the next sync.
	expect(await sync(api, board.id)).toMatchObject({ added: 0, updated: 0 });
	const second = (await readBoard(api, board.id)).tasks;
	expect(second, "only the mark differs").toEqual(
		first.map(({ synced: _, ...task }) => task),
	);
	const activity = await activityOf();

	const head = await headSeq(server.url);
	expect(await sync(api, board.id)).toMatchObject({ added: 0, updated: 0 });
	expect((await readBoard(api, board.id)).tasks).toEqual(second);
	expect(await activityOf()).toEqual(activity);
	const events = await readEvents(server.url, { after: head, count: 2 });
	expect(
		events.map((event) => event.type),
		"the board says it synced, and no task changed",
	).toEqual(["board.changed", "board.changed"]);
	expect(await headSeq(server.url)).toBe(head + 2);
});

test("one repo that fails leaves its tasks as they were, and the other repos still sync", async () => {
	const { api, github } = await serve({
		"acme/api": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Api" }],
		},
		"acme/web": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Web" }],
		},
	});
	const project = await createProject(api, "Shop", ["acme/api", "acme/web"]);
	const board = await createBoard(api, "Launch", [project.id]);
	const first = await sync(api, board.id);
	const syncedAt = first.board.lastSyncedAt;
	const before = (await readBoard(api, board.id)).tasks;
	const apiTask = before.find((t) => t.issue.repo.name === "api");
	if (!apiTask) throw new Error("no api task");

	github.failIssues("acme/api", "server_error");
	const [apiIssue] = github.issues("acme/api");
	if (!apiIssue) throw new Error("no api issue");
	apiIssue.title = "Api, renamed";
	github.issues("acme/api").push({ number: 2, title: "Not seen yet" });
	github.issues("acme/web").push({ number: 2, title: "Web two" });
	const result = await sync(api, board.id);
	expect(result).toMatchObject({ added: 1, updated: 0 });
	expect(result.board).toMatchObject({
		lastSyncedAt: syncedAt,
		sync: {
			kind: "failed",
			at: expect.any(String),
			failures: [{ repo: "acme/api", reason: "github_unavailable" }],
		},
	});
	const after = (await readBoard(api, board.id)).tasks;
	expect(
		after.map((t) => `${t.issue.repo.name}#${t.issue.number}`).sort(),
	).toEqual(["api#1", "web#1", "web#2"]);
	expect(after.find((t) => t.id === apiTask.id)).toMatchObject({
		title: "Api",
		status: "backlog",
		issue: { state: "open" },
	});

	github.failIssues("acme/api", undefined);
	const fixed = await sync(api, board.id);
	expect(fixed).toMatchObject({
		added: 1,
		updated: 1,
		board: { sync: { kind: "idle" } },
	});
	expect(fixed.board.lastSyncedAt).not.toBe(syncedAt);
});

test("a repo the token can no longer read keeps every task, in its column", async () => {
	const { api, board, github } = await oneBoard({
		defaultBranch: "main",
		issues: [{ number: 1, title: "One" }],
	});
	await sync(api, board.id);
	const [task] = (await readBoard(api, board.id)).tasks;
	if (!task) throw new Error("no task");
	const [issue] = github.issues("acme/api");
	if (!issue) throw new Error("no issue");
	issue.state = "closed";
	await sync(api, board.id);

	github.failIssues("acme/api", "sso_forbidden");
	expect((await sync(api, board.id)).board.sync).toMatchObject({
		kind: "failed",
		failures: [{ repo: "acme/api", reason: "repo_unreadable" }],
	});
	expect((await readBoard(api, board.id)).tasks).toMatchObject([
		{ id: task.id, status: "done", issue: { state: "closed" } },
	]);
});

test.each([
	["an expired sign-in", "auth_expired"],
	["a spent rate limit", "rate_limited"],
] as const)(
	"%s fails the sync for every repo after one request, and a later sync recovers",
	async (_, reason) => {
		const { api, github } = await serve({
			"acme/api": {
				defaultBranch: "main",
				issues: [{ number: 1, title: "Api" }],
			},
			"acme/web": {
				defaultBranch: "main",
				issues: [{ number: 1, title: "Web" }],
			},
		});
		const project = await createProject(api, "Shop", ["acme/api", "acme/web"]);
		const board = await createBoard(api, "Launch", [project.id]);
		await sync(api, board.id);

		if (reason === "auth_expired") github.expireToken(true);
		else github.failIssues("acme/api", "rate_limited");
		const before = github.requests.length;
		const failed = await sync(api, board.id);
		expect(failed.board.sync).toMatchObject({
			kind: "failed",
			failures: [
				{ repo: "acme/api", reason },
				{ repo: "acme/web", reason },
			],
		});
		if (failed.board.sync.kind === "failed" && reason === "rate_limited") {
			expect(failed.board.sync.failures[0].retryAt).toBe(
				"2030-01-01T00:00:00.000Z",
			);
		}
		expect(
			github.requests.length - before,
			"the second repo is not asked",
		).toBe(1);
		expect((await readBoard(api, board.id)).tasks).toHaveLength(2);

		github.expireToken(false);
		github.failIssues("acme/api", undefined);
		expect((await sync(api, board.id)).board.sync).toEqual({ kind: "idle" });
	},
);

test("two syncs at once read each repo once and import each issue once", async () => {
	const { api, github } = await serve({
		"acme/api": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Api" }],
		},
	});
	const project = await createProject(api, "API", ["acme/api"]);
	const one = await createBoard(api, "One", [project.id]);
	const two = await createBoard(api, "Two", [project.id]);
	const issuePath = "/repos/acme/api/issues";
	const listed = () => github.requests.filter((p) => p === issuePath).length;

	const release = github.holdIssues();
	const first = sync(api, one.id);
	await vi.waitFor(() => expect(listed()).toBe(1));
	expect((await readBoard(api, one.id)).board.sync).toEqual({
		kind: "syncing",
	});
	const again = sync(api, one.id);
	const other = sync(api, two.id);
	await vi.waitFor(async () =>
		expect((await readBoard(api, two.id)).board.sync).toEqual({
			kind: "syncing",
		}),
	);
	release();

	const results = await Promise.all([first, again, other]);
	expect(results.map((r) => [r.added, r.updated])).toEqual([
		[1, 0],
		[1, 0],
		[1, 0],
	]);
	expect(listed(), "one read of the repo served all three").toBe(1);
	for (const board of [one, two]) {
		const read = await readBoard(api, board.id);
		expect(read.tasks).toHaveLength(1);
		expect(read.board.sync).toEqual({ kind: "idle" });
	}
});

test("a task belongs to its project, so every board that links the project shows the same task", async () => {
	const { api } = await serve({
		"acme/api": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Api" }],
		},
		"acme/web": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Web" }],
		},
	});
	const apiProject = await createProject(api, "API", ["acme/api"]);
	const webProject = await createProject(api, "Web", ["acme/web"]);
	const both = await createBoard(api, "Both", [apiProject.id, webProject.id]);
	const onlyApi = await createBoard(api, "Only API", [apiProject.id]);
	expect(await sync(api, both.id)).toMatchObject({ added: 2 });

	const [apiTask] = (await readBoard(api, onlyApi.id)).tasks;
	if (!apiTask) throw new Error("the second board shows the project's task");
	expect((await readBoard(api, onlyApi.id)).tasks).toHaveLength(1);
	const scout = await createAgent(api, "Scout");
	await assign(api, apiTask.id, scout.id);
	const shared = (await readBoard(api, both.id)).tasks;
	expect(shared.find((t) => t.id === apiTask.id)?.agent).toEqual({
		id: scout.id,
		name: "Scout",
	});
	expect(shared).toHaveLength(2);
});

test("a person assigns a task to an agent, changes it, and clears it, and the activity says who and when", async () => {
	const { api, board, server, github } = await oneBoard({
		defaultBranch: "main",
		issues: [{ number: 1, title: "One", assignees: ["mira"] }],
	});
	await sync(api, board.id);
	const [onBoard] = (await readBoard(api, board.id)).tasks;
	if (!onBoard) throw new Error("no task");
	const { task } = await readTask(api, onBoard.id);
	const scout = await createAgent(api, "Scout");
	const builder = await createAgent(api, "Builder");
	const head = await headSeq(server.url);
	const requests = github.requests.length;

	const assigned = await assign(api, task.id, scout.id);
	expect(assigned, "only the agent changes").toEqual({
		...task,
		agent: { id: scout.id, name: "Scout" },
	});
	const [event] = (await readEvents(server.url, {
		after: head,
		count: 1,
	})) as [StoredEvent];
	expect(event).toMatchObject({
		type: "task.assigned",
		taskId: task.id,
		projectId: task.projectId,
		agentId: scout.id,
	});
	await assign(api, task.id, scout.id);
	expect(await headSeq(server.url), "the same agent again").toBe(head + 1);

	await assign(api, task.id, builder.id);
	const cleared = await assign(api, task.id, null);
	expect(cleared).toEqual(task);
	const person = { kind: "person" };
	expect((await readTask(api, task.id)).activity.slice(1)).toEqual([
		{
			id: expect.any(Number),
			at: expect.any(String),
			kind: "assigned",
			agent: { id: scout.id, name: "Scout" },
			by: person,
		},
		{
			id: expect.any(Number),
			at: expect.any(String),
			kind: "assigned",
			agent: { id: builder.id, name: "Builder" },
			by: person,
		},
		{
			id: expect.any(Number),
			at: expect.any(String),
			kind: "unassigned",
			agent: { id: builder.id, name: "Builder" },
			by: person,
		},
	]);
	expect(github.requests.length, "assigning never asks GitHub").toBe(requests);
	const runs = await api.runs.$get();
	expect(await runs.json(), "assigning starts no run").toEqual({ runs: [] });
});

test("no sync changes the agent a task is assigned to, also when the issue changes, closes, or is gone", async () => {
	const { api, board, github } = await oneBoard({
		defaultBranch: "main",
		issues: [
			{ number: 1, title: "One", assignees: ["mira"] },
			{ number: 2, title: "Two" },
		],
	});
	await sync(api, board.id);
	const scout = await createAgent(api, "Scout");
	const agent = { id: scout.id, name: "Scout" };
	for (const task of (await readBoard(api, board.id)).tasks) {
		await assign(api, task.id, scout.id);
	}
	const [one, two] = github.issues("acme/api");
	if (!one || !two) throw new Error("no issues");

	one.title = "One, renamed";
	one.assignees = ["noor"];
	await sync(api, board.id);
	expect(numbered((await readBoard(api, board.id)).tasks, 1)).toMatchObject({
		title: "One, renamed",
		assignees: ["noor"],
		agent,
	});

	one.state = "closed";
	two.gone = "deleted";
	await sync(api, board.id);
	const after = (await readBoard(api, board.id)).tasks;
	expect(numbered(after, 1)).toMatchObject({ status: "done", agent });
	expect(numbered(after, 2)).toMatchObject({
		issue: { state: "missing" },
		agent,
	});
});

test("deleting an agent keeps its tasks and leaves them unassigned", async () => {
	const { api, board } = await oneBoard({
		defaultBranch: "main",
		issues: [{ number: 1, title: "One" }],
	});
	await sync(api, board.id);
	const [task] = (await readBoard(api, board.id)).tasks;
	if (!task) throw new Error("no task");
	const scout = await createAgent(api, "Scout");
	await assign(api, task.id, scout.id);
	const renamed = await api.agents[":agentId"].$put({
		param: { agentId: scout.id },
		json: { name: "Pathfinder", profile: scout.profile },
	});
	expect(renamed.status).toBe(200);
	expect((await readTask(api, task.id)).task.agent?.name).toBe("Pathfinder");

	const deleted = await api.agents[":agentId"].$delete({
		param: { agentId: scout.id },
	});
	expect(deleted.status).toBe(204);
	expect((await readBoard(api, board.id)).tasks).toEqual([task]);
	const { activity } = await readTask(api, task.id);
	expect(activity.at(-1), "the entry keeps the name it had").toMatchObject({
		kind: "assigned",
		agent: { id: scout.id, name: "Scout" },
	});
	const next = await createAgent(api, "Builder");
	expect(await assign(api, task.id, next.id)).toMatchObject({
		agent: { id: next.id, name: "Builder" },
	});
});

test("an assignment is refused for an unknown task or agent", async () => {
	const { api, board } = await oneBoard({
		defaultBranch: "main",
		issues: [{ number: 1, title: "One" }],
	});
	await sync(api, board.id);
	const [task] = (await readBoard(api, board.id)).tasks;
	if (!task) throw new Error("no task");
	const scout = await createAgent(api, "Scout");
	const unknownId = "8e3f1a2b-7c4d-4e5f-9a6b-1c2d3e4f5a6b";
	const noTask = await api.tasks[":taskId"].agent.$put({
		param: { taskId: unknownId },
		json: { agentId: scout.id },
	});
	expect(noTask.status).toBe(404);
	const noAgent = await api.tasks[":taskId"].agent.$put({
		param: { taskId: task.id },
		json: { agentId: unknownId },
	});
	expect(noAgent.status).toBe(404);
	expect((await errorOf(noAgent)).message).toContain("agent");
	expect((await readTask(api, task.id)).task.agent).toBe(undefined);
});

test("a board needs a name and at least one project that exists, and its links can change", async () => {
	const { api } = await serve({
		"acme/api": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Api" }],
		},
		"acme/web": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Web" }],
		},
	});
	const apiProject = await createProject(api, "API", ["acme/api"]);
	const webProject = await createProject(api, "Web", ["acme/web"]);
	const create = (json: { name: string; projectIds: string[] }) =>
		api.boards.$post({ json: { ...json, statusLabels } });
	expect((await create({ name: "Launch", projectIds: [] })).status).toBe(400);
	expect(
		(await create({ name: " ", projectIds: [apiProject.id] })).status,
	).toBe(400);
	const missing = await create({
		name: "Launch",
		projectIds: ["8e3f1a2b-7c4d-4e5f-9a6b-1c2d3e4f5a6b"],
	});
	expect(missing.status).toBe(404);
	expect(await listBoards(api)).toEqual([]);

	const board = await createBoard(api, "Launch", [
		apiProject.id,
		apiProject.id,
	]);
	expect(board.projectIds, "a project links once").toEqual([apiProject.id]);
	await sync(api, board.id);
	const updated = await api.boards[":boardId"].$put({
		param: { boardId: board.id },
		json: {
			name: "Launch 2",
			projectIds: [webProject.id, apiProject.id],
			statusLabels,
		},
	});
	expect(await updated.json()).toMatchObject({
		board: {
			name: "Launch 2",
			projectIds: [webProject.id, apiProject.id],
		},
	});
	expect(await sync(api, board.id)).toMatchObject({ added: 1 });
	expect((await readBoard(api, board.id)).tasks).toHaveLength(2);
});

test("deleting a board keeps its tasks for the next board", async () => {
	const { api, board, project } = await oneBoard({
		defaultBranch: "main",
		issues: [{ number: 1, title: "One" }],
	});
	await sync(api, board.id);
	const [task] = (await readBoard(api, board.id)).tasks;
	if (!task) throw new Error("no task");
	const scout = await createAgent(api, "Scout");
	await assign(api, task.id, scout.id);

	const removed = await api.boards[":boardId"].$delete({
		param: { boardId: board.id },
	});
	expect(removed.status).toBe(204);
	const again = await api.boards[":boardId"].$delete({
		param: { boardId: board.id },
	});
	expect(again.status, "deleting twice").toBe(204);
	const gone = await api.boards[":boardId"].$get({
		param: { boardId: board.id },
	});
	expect(gone.status).toBe(404);

	const next = await createBoard(api, "Next", [project.id]);
	expect((await readBoard(api, next.id)).tasks).toMatchObject([
		{ id: task.id, agent: { id: scout.id } },
	]);
});

test("a local repo whose origin is a GitHub repo syncs that repo's issues, and the project names the repo", async () => {
	const { api, dbPath, github, server } = await serve(
		{
			"acme/api": {
				defaultBranch: "main",
				issues: [{ number: 1, title: "Api", labels: ["status: ready"] }],
			},
		},
		new URL("https://github.com/"),
	);
	const folder = await localRepo(
		dbPath,
		"api",
		"https://mira:s3cr3t-token@github.com/acme/api.git",
	);
	const before = folderState(folder);
	const project = await createProject(api, "API", [folder]);
	expect(project.repos).toEqual([
		expect.objectContaining({
			kind: "local",
			origin: { kind: "github", repo: "acme/api" },
		}),
	]);
	const board = await createBoard(api, "Launch", [project.id]);

	expect(await sync(api, board.id)).toMatchObject({
		added: 1,
		board: { sync: { kind: "idle" }, lastSyncedAt: expect.any(String) },
	});
	const { tasks } = await readBoard(api, board.id);
	expect(tasks).toMatchObject([
		{
			projectId: project.id,
			title: "Api",
			status: "ready",
			issue: { repo: { owner: "acme", name: "api" }, number: 1 },
		},
	]);
	expect(github.requests).toEqual(["/repos/acme/api/issues"]);
	expect(folderState(folder), "the folder is as it was").toEqual(before);
	const events = await readEvents(server.url, {
		after: 0,
		count: await headSeq(server.url),
	});
	for (const stored of [
		readFileSync(dbPath, "latin1"),
		existsSync(`${dbPath}-wal`) ? readFileSync(`${dbPath}-wal`, "latin1") : "",
		JSON.stringify([events, project, tasks]),
	]) {
		expect(stored).not.toContain("s3cr3t-token");
		expect(stored).not.toContain("mira");
	}
});

test("reading a local repo's origin runs nothing the folder's Git config names", async () => {
	const { api, dbPath } = await serve({
		"acme/api": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Api" }],
		},
	});
	const folder = await localRepo(dbPath, "api");
	const marker = join(dirname(dbPath), "ran");
	const script = join(dirname(dbPath), "mark.sh");
	writeFileSync(script, `#!/bin/sh\ntouch ${marker}\n`, { mode: 0o755 });
	for (const key of ["core.fsmonitor", "core.pager", "core.sshCommand"]) {
		await git(folder, "config", key, script);
	}
	mkdirSync(join(folder, ".git", "hooks"), { recursive: true });
	for (const hook of ["post-checkout", "reference-transaction", "pre-commit"]) {
		writeFileSync(
			join(folder, ".git", "hooks", hook),
			`#!/bin/sh\ntouch ${marker}\n`,
			{
				mode: 0o755,
			},
		);
	}
	const before = folderState(folder);
	const project = await createProject(api, "API", [folder]);
	const board = await createBoard(api, "Launch", [project.id]);
	await git(folder, "remote", "add", "origin", originUrl("acme/api"));
	const withRemote = folderState(folder);
	expect(withRemote).not.toEqual(before);

	expect(await sync(api, board.id)).toMatchObject({ added: 1 });
	expect(existsSync(marker), "no hook or configured command ran").toBe(false);
	expect(folderState(folder)).toEqual(withRemote);
});

test("a local repo with no origin, or one on another host, syncs nothing and says why, until its origin names a GitHub repo", async () => {
	const { api, dbPath, github } = await serve(
		{
			"acme/api": {
				defaultBranch: "main",
				issues: [{ number: 1, title: "Api" }],
			},
		},
		new URL("https://github.com/"),
	);
	const folder = await localRepo(dbPath, "design-system");
	const local = await createProject(api, "Design", [folder]);
	expect(local.repos).toMatchObject([{ origin: { kind: "none" } }]);
	const board = await createBoard(api, "Design", [local.id]);
	const refused = await api.boards[":boardId"].sync.$post({
		param: { boardId: board.id },
	});
	expect(refused.status).toBe(409);
	expect((await errorOf(refused)).message).toContain("origin remote");
	expect((await readBoard(api, board.id)).board).toMatchObject({
		sync: { kind: "idle" },
	});

	await git(
		folder,
		"remote",
		"add",
		"origin",
		"https://mira:s3cr3t@gitlab.example/acme/api.git",
	);
	const elsewhere = await api.boards[":boardId"].sync.$post({
		param: { boardId: board.id },
	});
	expect(elsewhere.status).toBe(409);
	expect((await readProject(api, local.id)).repos).toEqual([
		expect.objectContaining({
			origin: { kind: "elsewhere", host: "gitlab.example" },
		}),
	]);
	expect(github.requests, "GitHub was not asked").toEqual([]);

	await git(
		folder,
		"remote",
		"set-url",
		"origin",
		"git@github.com:Acme/API.git",
	);
	expect(await sync(api, board.id)).toMatchObject({ added: 1 });
	expect((await readProject(api, local.id)).repos).toMatchObject([
		{ origin: { kind: "github", repo: "Acme/API" } },
	]);
	expect((await readBoard(api, board.id)).tasks).toMatchObject([
		{ title: "Api", projectId: local.id },
	]);
});

test("a board with a GitHub project and a local project with no origin syncs the GitHub one", async () => {
	const { api, dbPath, github } = await serve({
		"acme/api": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Api" }],
		},
	});
	const local = await createProject(api, "Design", [
		await localRepo(dbPath, "design-system"),
	]);
	const hosted = await createProject(api, "API", ["acme/api"]);
	const board = await createBoard(api, "Both", [local.id, hosted.id]);
	expect(await sync(api, board.id)).toMatchObject({
		added: 1,
		board: { sync: { kind: "idle" } },
	});
	expect(
		github.requests.filter((path) => path.endsWith("/issues")),
		"only the GitHub repo is read",
	).toEqual(["/repos/acme/api/issues"]);
});

test("a changed origin takes the old repo's tasks off the board and keeps them, so changing it back returns them with their agent", async () => {
	const { api, dbPath } = await serve({
		"acme/api": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Api" }],
		},
		"acme/web": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Web" }],
		},
	});
	const folder = await localRepo(dbPath, "shop", originUrl("acme/api"));
	const project = await createProject(api, "Shop", [folder]);
	const board = await createBoard(api, "Launch", [project.id]);
	await sync(api, board.id);
	const [apiTask] = (await readBoard(api, board.id)).tasks;
	if (!apiTask) throw new Error("no task");
	const scout = await createAgent(api, "Scout");
	await assign(api, apiTask.id, scout.id);

	await git(folder, "remote", "set-url", "origin", originUrl("acme/web"));
	expect(
		(await readBoard(api, board.id)).tasks.map((t) => t.title),
		"the stored origin holds until a sync reads the folder again",
	).toEqual(["Api"]);
	expect(await sync(api, board.id)).toMatchObject({ added: 1 });
	expect((await readBoard(api, board.id)).tasks.map((t) => t.title)).toEqual([
		"Web",
	]);

	await git(folder, "remote", "set-url", "origin", `${originUrl("ACME/api")}/`);
	expect(await sync(api, board.id)).toMatchObject({ added: 0 });
	expect((await readBoard(api, board.id)).tasks).toMatchObject([
		{ id: apiTask.id, title: "Api", agent: { id: scout.id } },
	]);
});

test("one repo that a project has as a local folder and as a GitHub repo gives one task for each issue", async () => {
	const { api, dbPath, github } = await serve({
		"acme/api": {
			defaultBranch: "main",
			issues: [
				{ number: 1, title: "One" },
				{ number: 2, title: "Two" },
			],
		},
	});
	const folder = await localRepo(dbPath, "api", originUrl("acme/api"));
	const both = await createProject(api, "Both", ["acme/api", folder]);
	const board = await createBoard(api, "Launch", [both.id]);
	expect(await sync(api, board.id)).toMatchObject({ added: 2 });
	expect(
		(await readBoard(api, board.id)).tasks.map((t) => t.issue.number).sort(),
	).toEqual([1, 2]);
	expect(github.requests.filter((path) => path.endsWith("/issues"))).toEqual([
		"/repos/acme/api/issues",
	]);
	expect((await listBoards(api))[0]?.counts.backlog).toBe(2);

	const folderOnly = await createProject(api, "Folder", [folder]);
	await api.boards[":boardId"].$put({
		param: { boardId: board.id },
		json: {
			name: "Launch",
			projectIds: [both.id, folderOnly.id],
			statusLabels,
		},
	});
	const before = github.requests.length;
	expect(
		await sync(api, board.id),
		"each project has its own task for an issue",
	).toMatchObject({ added: 2 });
	expect(github.requests.slice(before), "the repo is read once").toEqual([
		"/repos/acme/api/issues",
	]);
	expect(await sync(api, board.id)).toMatchObject({ added: 0, updated: 0 });
	expect((await readBoard(api, board.id)).tasks).toHaveLength(4);
});

test("a local folder that is gone fails the sync with what to do, and its tasks still sync from the origin read before", async () => {
	const { api, dbPath, github } = await serve({
		"acme/api": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Api" }],
		},
	});
	const folder = await localRepo(dbPath, "api", originUrl("acme/api"));
	const project = await createProject(api, "API", [folder]);
	const board = await createBoard(api, "Launch", [project.id]);
	await sync(api, board.id);

	rmSync(folder, { recursive: true });
	github.issues("acme/api").push({ number: 2, title: "Later" });
	const result = await sync(api, board.id);
	expect(result).toMatchObject({
		added: 1,
		board: {
			sync: {
				kind: "failed",
				failures: [{ repo: folder, reason: "folder_unreadable" }],
			},
		},
	});
	expect((await readBoard(api, board.id)).tasks).toHaveLength(2);
});

test("a repo detached from its project takes its tasks off the board, and attaching it again brings them back", async () => {
	const { api, github } = await serve({
		"acme/api": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Api" }],
		},
		"acme/web": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Web" }],
		},
	});
	const project = await createProject(api, "Shop", ["acme/api", "acme/web"]);
	const board = await createBoard(api, "Launch", [project.id]);
	await sync(api, board.id);
	const webTask = (await readBoard(api, board.id)).tasks.find(
		(t) => t.issue.repo.name === "web",
	);
	if (!webTask) throw new Error("no web task");

	await api.projects[":projectId"].repos[":key"].$delete({
		param: { projectId: project.id, key: encodeURIComponent("acme/web") },
	});
	expect(
		(await readBoard(api, board.id)).tasks.map((t) => t.issue.repo.name),
	).toEqual(["api"]);
	const before = github.requests.length;
	await sync(api, board.id);
	expect(github.requests.slice(before)).toEqual(["/repos/acme/api/issues"]);

	await api.projects[":projectId"].repos.$post({
		param: { projectId: project.id },
		json: { repo: "ACME/Web" },
	});
	expect(
		(await readBoard(api, board.id)).tasks.find((t) => t.id === webTask.id),
	).toMatchObject({ title: "Web" });
});

test("two projects that share a repo each get their own task for an issue", async () => {
	const { api } = await serve({
		"acme/api": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "Api" }],
		},
	});
	const one = await createProject(api, "One", ["acme/api"]);
	const two = await createProject(api, "Two", ["acme/api"]);
	const board = await createBoard(api, "One", [one.id]);
	expect(
		await sync(api, board.id),
		"the board counts its own project",
	).toMatchObject({ added: 1 });
	const other = await createBoard(api, "Two", [two.id]);
	const [mine] = (await readBoard(api, board.id)).tasks;
	const [theirs] = (await readBoard(api, other.id)).tasks;
	if (!mine || !theirs) throw new Error("each project has the task");
	expect(theirs.id).not.toBe(mine.id);
	expect(theirs.projectId).toBe(two.id as ProjectId);
	const scout = await createAgent(api, "Scout");
	await assign(api, mine.id, scout.id);
	expect((await readTask(api, theirs.id)).task.agent).toBe(undefined);
});
