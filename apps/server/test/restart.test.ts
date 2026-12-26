import { randomUUID } from "node:crypto";
import {
	copyFileSync,
	mkdirSync,
	readFileSync,
	realpathSync,
	writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import BetterSqlite3 from "better-sqlite3";
import { drizzle } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { EventSource } from "eventsource";
import { hc } from "hono/client";
import { expect, onTestFinished, test, vi } from "vitest";
import type { AppType } from "../src/app.ts";
import type { StoredEvent } from "../src/events.ts";
import { connectEvents, type StreamStatus } from "../src/events-wire.ts";
import { seedWorkflow } from "../src/modules/workflows/model.ts";
import { git, initRepo } from "./git.ts";
import { startGitHubStub } from "./github-stub.ts";
import { headSeq, readEvents, startFresh, tempDbPath } from "./support.ts";

test("a row written before a restart reads back unchanged after it", async () => {
	const dbPath = tempDbPath();

	const first = await startFresh(dbPath);
	const before = await readEvents(first.url, { after: 0, count: 1 });
	await first.stop();
	await expect(
		fetch(new URL("/api/health", first.url)),
		"the first server stopped answering",
	).rejects.toThrow();

	const second = await startFresh(dbPath);
	const after = await readEvents(second.url, { after: 0, count: 2 });

	expect(before).toEqual([expect.objectContaining({ type: "server.started" })]);
	expect(after[0], "the first startFresh's row is unchanged").toEqual(
		before[0],
	);
	expect(after[1]).toMatchObject({ type: "server.started" });
	expect(after[1]?.seq).toBeGreaterThan(before[0]?.seq ?? Infinity);
});

test("a full replay after a restart delivers a backlog of many pages once, in order", async () => {
	const dbPath = tempDbPath();
	const first = await startFresh(dbPath);
	const backlog = Array.from({ length: 600 }, () => ({
		type: "server.started" as const,
	}));
	first.db.commit(() => ({ value: undefined, events: backlog }));
	await first.stop();

	const second = await startFresh(dbPath);
	const head = await headSeq(second.url);
	const replay = await readEvents(second.url, { after: 0, count: head });
	expect(replay.map((e) => e.seq)).toEqual(
		Array.from({ length: head }, (_, i) => i + 1),
	);
});

test("a client connected across a restart receives what was written while it was away, once", async () => {
	const dbPath = tempDbPath();
	const first = await startFresh(dbPath);

	const received: StoredEvent[] = [];
	const statuses: StreamStatus[] = [];
	const client = connectEvents({
		baseUrl: first.url.href,
		EventSource,
		retryMs: 20,
		onEvent: (event) => received.push(event),
		onStatus: (status) => statuses.push(status),
	});
	onTestFinished(() => client.close());

	await vi.waitFor(() => expect(statuses).toContain("live"));
	await first.stop();
	const second = await startFresh(dbPath, { port: Number(first.url.port) });
	const log = await readEvents(second.url, { after: 0, count: 2 });

	await vi.waitFor(() => expect(received).toHaveLength(1));
	expect(received, "exactly the second startFresh's row").toEqual([log[1]]);
	expect(statuses).toEqual(["connecting", "live", "reconnecting", "live"]);
});

/** The columns that the workflows migration adds to old tables, with the value it gives every old row. */
const workflowColumns: Record<string, Record<string, unknown>> = {
	runs: { workflow_id: null, resumed_from: null },
	run_parts: { visit: null },
	factories: { fix_rounds: 2 },
};

/** The rows without the workflows migration's columns, once each holds the value an old row gets. */
function withoutWorkflowColumns(table: string, rows: unknown[]): unknown[] {
	const added = workflowColumns[table] ?? {};
	return rows.map((row) => {
		const rest = { ...(row as Record<string, unknown>) };
		for (const [column, value] of Object.entries(added)) {
			if (!(column in rest)) continue;
			expect(rest[column], `${table}.${column} of an old row`).toEqual(value);
			delete rest[column];
		}
		return rest;
	});
}

/** Opens a database at `dbPath` with the migrations up to and including `lastTag` applied, as a server of that version left it. */
function databaseAt(dbPath: string, lastTag: string): BetterSqlite3.Database {
	const source = fileURLToPath(new URL("../drizzle/", import.meta.url));
	const folder = join(dirname(dbPath), "migrations");
	mkdirSync(join(folder, "meta"), { recursive: true });
	const journal = JSON.parse(
		readFileSync(join(source, "meta", "_journal.json"), "utf8"),
	) as { entries: { tag: string }[] };
	const last = journal.entries.findIndex(({ tag }) => tag === lastTag);
	if (last === -1) throw new Error(`no migration ${lastTag}`);
	const entries = journal.entries.slice(0, last + 1);
	for (const { tag } of entries) {
		copyFileSync(join(source, `${tag}.sql`), join(folder, `${tag}.sql`));
	}
	writeFileSync(
		join(folder, "meta", "_journal.json"),
		JSON.stringify({ ...journal, entries }),
	);
	const sqlite = new BetterSqlite3(dbPath);
	migrate(drizzle({ client: sqlite }), { migrationsFolder: folder });
	return sqlite;
}

test("projects and runs stored before folder repos existed read back as GitHub repos after the upgrade", async () => {
	const dbPath = tempDbPath();
	const projectId = randomUUID();
	const runId = randomUUID();
	const old = databaseAt(dbPath, "0004_runs");
	old
		.prepare("insert into projects (id, name) values (?, ?)")
		.run(projectId, "Checkout");
	const repo = old.prepare(
		"insert into project_repos (project_id, owner, name, default_branch) values (?, ?, ?, ?)",
	);
	repo.run(projectId, "acme", "api", "main");
	repo.run(projectId, "Acme", "Web", "trunk");
	old
		.prepare(
			`insert into runs (id, project_id, repo_owner, repo_name, repo_default_branch, minion_id, minion_name, brief, state, head, started_at, ended_at)
			values (?, ?, 'Acme', 'Web', 'trunk', ?, 'Scout', 'add a line', 'succeeded', 'f00d', '2026-11-18T09:41:12.207Z', '2026-11-18T09:42:00.000Z')`,
		)
		.run(runId, projectId, randomUUID());
	old.close();

	const server = await startFresh(dbPath);
	const api = hc<AppType>(server.url.href).api;
	const readRepos = async () => {
		const response = await api.projects[":projectId"].$get({
			param: { projectId },
		});
		if (response.status !== 200)
			throw new Error(`get answered ${response.status}`);
		return (await response.json()).project.repos;
	};

	expect(await readRepos()).toEqual([
		{ kind: "github", owner: "acme", name: "api", defaultBranch: "main" },
		{ kind: "github", owner: "Acme", name: "Web", defaultBranch: "trunk" },
	]);
	const run = await api.runs[":runId"].$get({ param: { runId } });
	if (run.status !== 200) throw new Error(`run answered ${run.status}`);
	expect((await run.json()).run).toMatchObject({
		repo: {
			kind: "github",
			owner: "Acme",
			name: "Web",
			defaultBranch: "trunk",
		},
		state: { kind: "succeeded", head: "f00d" },
	});

	const detached = await api.projects[":projectId"].repos[":key"].$delete({
		param: { projectId, key: encodeURIComponent("acme/web") },
	});
	expect(detached.status, "a migrated repo detaches by its key").toBe(204);
	expect(await readRepos()).toEqual([
		{ kind: "github", owner: "acme", name: "api", defaultBranch: "main" },
	]);
});

test("minions, their memory, runs, chats, and events stored before the rename read back as agents after the upgrade", async () => {
	const dbPath = tempDbPath();
	const projectId = randomUUID();
	const agentId = randomUUID();
	const noteId = randomUUID();
	const runId = randomUUID();
	const agentChatId = randomUUID();
	const companionChatId = randomUUID();
	const profile = { systemPrompt: "Scout ahead.", skills: [], mcpServers: {} };
	const at = "2026-12-16T10:00:00.000Z";
	const old = databaseAt(dbPath, "0007_transcript_and_chat");
	old
		.prepare("insert into projects (id, name) values (?, ?)")
		.run(projectId, "Checkout");
	old
		.prepare("insert into minions (id, name, profile) values (?, 'Scout', ?)")
		.run(agentId, JSON.stringify(profile));
	old
		.prepare(
			"insert into memory_notes (id, minion_id, name, body, updated_at) values (?, ?, 'conventions', 'Tabs.', ?)",
		)
		.run(noteId, agentId, at);
	old
		.prepare(
			`insert into runs (id, project_id, repo_kind, repo_key, repo_default_branch, minion_id, minion_name, brief, state, head, started_at, ended_at)
			values (?, ?, 'github', 'acme/web', 'main', ?, 'Scout', 'add a line', 'succeeded', 'f00d', ?, ?)`,
		)
		.run(runId, projectId, agentId, at, at);
	const chat = old.prepare(
		`insert into chats (id, title, agent_kind, minion_id, minion_name, status, created_at, updated_at)
		values (?, ?, ?, ?, ?, 'idle', ?, ?)`,
	);
	chat.run(agentChatId, "Scout chat", "minion", agentId, "Scout", at, at);
	chat.run(companionChatId, "Companion chat", "companion", null, null, at, at);
	const message = old.prepare(
		"insert into chat_messages (id, chat_id, role, parts, status, created_at) values (?, ?, ?, ?, 'done', ?)",
	);
	const text = (value: string) =>
		JSON.stringify([{ kind: "text", text: value }]);
	message.run(randomUUID(), agentChatId, "user", text("first"), at);
	message.run(randomUUID(), companionChatId, "user", text("hello"), at);
	message.run(randomUUID(), agentChatId, "assistant", text("second"), at);
	old
		.prepare(
			"insert into events (type, at, data) values ('minion.changed', ?, ?)",
		)
		.run(at, JSON.stringify({ minionId: agentId }));
	old.close();

	const server = await startFresh(dbPath);
	const api = hc<AppType>(server.url.href).api;
	const ok = async (
		response: Promise<{ status: number; json(): Promise<unknown> }>,
	) => {
		const answered = await response;
		if (answered.status !== 200) throw new Error(`answered ${answered.status}`);
		return await answered.json();
	};

	expect(await ok(api.agents[":agentId"].$get({ param: { agentId } }))).toEqual(
		{
			agent: {
				id: agentId,
				name: "Scout",
				profile,
				memory: [
					{ id: noteId, name: "conventions", body: "Tabs.", updatedAt: at },
				],
			},
		},
	);
	expect(await ok(api.runs[":runId"].$get({ param: { runId } }))).toMatchObject(
		{ run: { agent: { id: agentId, name: "Scout" } } },
	);
	const agentChat = await ok(
		api.chats[":chatId"].$get({ param: { chatId: agentChatId } }),
	);
	expect(agentChat).toMatchObject({
		chat: { agent: { kind: "agent", agentId, name: "Scout" } },
		messages: [
			{ role: "user", parts: [{ kind: "text", text: "first" }] },
			{ role: "assistant", parts: [{ kind: "text", text: "second" }] },
		],
	});
	expect(
		await ok(api.chats[":chatId"].$get({ param: { chatId: companionChatId } })),
	).toMatchObject({
		chat: { agent: { kind: "companion" } },
		messages: [{ parts: [{ kind: "text", text: "hello" }] }],
	});
	expect(await readEvents(server.url, { after: 0, count: 1 })).toMatchObject([
		{ type: "agent.changed", agentId, seq: 1, at },
	]);

	const note = await api.agents[":agentId"].memory.$post({
		param: { agentId },
		json: { name: "Conventions", body: "Spaces." },
	});
	expect(note.status, "a migrated note name is still taken").toBe(409);
});

test("every row stored before boards existed is still there after the upgrade, and a board works on an old project", async () => {
	const dbPath = tempDbPath();
	const projectId = randomUUID();
	const agentId = randomUUID();
	const runId = randomUUID();
	const chatId = randomUUID();
	const at = "2026-12-18T10:00:00.000Z";
	const old = databaseAt(dbPath, "0008_rename_minion_to_agent");
	old
		.prepare("insert into projects (id, name) values (?, 'Checkout')")
		.run(projectId);
	old
		.prepare(
			"insert into project_repos (project_id, kind, key, default_branch) values (?, 'github', 'acme/api', 'main')",
		)
		.run(projectId);
	old
		.prepare(
			"insert into context_entries (id, project_id, title, body) values (?, ?, 'Conventions', 'Tabs.')",
		)
		.run(randomUUID(), projectId);
	old
		.prepare("insert into agents (id, name, profile) values (?, 'Scout', ?)")
		.run(
			agentId,
			JSON.stringify({ systemPrompt: "", skills: [], mcpServers: {} }),
		);
	old
		.prepare(
			"insert into memory_notes (id, agent_id, name, body, updated_at) values (?, ?, 'notes', 'Body.', ?)",
		)
		.run(randomUUID(), agentId, at);
	old
		.prepare(
			`insert into runs (id, project_id, repo_kind, repo_key, repo_default_branch, agent_id, agent_name, brief, state, head, started_at, ended_at)
			values (?, ?, 'github', 'acme/api', 'main', ?, 'Scout', 'add a line', 'succeeded', 'f00d', ?, ?)`,
		)
		.run(runId, projectId, agentId, at, at);
	const part = JSON.stringify({ kind: "text", text: "done" });
	old
		.prepare("insert into run_parts (run_id, part, at) values (?, ?, ?)")
		.run(runId, part, at);
	old
		.prepare(
			`insert into chats (id, title, agent_kind, agent_id, agent_name, project_id, status, created_at, updated_at)
			values (?, 'Scout chat', 'agent', ?, 'Scout', ?, 'idle', ?, ?)`,
		)
		.run(chatId, agentId, projectId, at, at);
	const message = old.prepare(
		"insert into chat_messages (id, chat_id, role, parts, status, created_at) values (?, ?, ?, ?, 'done', ?)",
	);
	message.run(randomUUID(), chatId, "user", `[${part}]`, at);
	message.run(randomUUID(), chatId, "assistant", `[${part}]`, at);
	old
		.prepare(
			"insert into events (type, at, data) values ('project.changed', ?, ?)",
		)
		.run(at, JSON.stringify({ projectId }));
	const tables = [
		"projects",
		"project_repos",
		"context_entries",
		"agents",
		"memory_notes",
		"runs",
		"run_parts",
		"chats",
		"chat_messages",
		"events",
	];
	const dump = (db: BetterSqlite3.Database) =>
		Object.fromEntries(
			tables.map((table) => [
				table,
				withoutWorkflowColumns(
					table,
					db.prepare(`select * from ${table} order by rowid`).all(),
				),
			]),
		);
	const before = dump(old);
	expect(
		Object.values(before).every((rows) => rows.length > 0),
		"every table from before the upgrade holds a row",
	).toBe(true);
	old.close();

	const github = await startGitHubStub({
		"acme/api": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "One" }],
		},
	});
	onTestFinished(() => github.close());
	const server = await startFresh(dbPath, { github: github.config });
	const upgraded = new BetterSqlite3(dbPath, { readonly: true });
	onTestFinished(() => {
		upgraded.close();
	});
	const after = dump(upgraded);
	// The start itself appends server.started.
	// A later migration adds `origin` to project repos, null for these rows.
	// Another adds a run's session and the time it began to wait, null for a run that ended.
	expect({
		...after,
		runs: after.runs?.map((row) => {
			const { claude_session_id, waiting_since, task_id, factory_id, ...rest } =
				row as Record<string, unknown>;
			expect([claude_session_id, waiting_since, task_id, factory_id]).toEqual([
				null,
				null,
				null,
				null,
			]);
			return rest;
		}),
		project_repos: after.project_repos?.map((row) => {
			const { origin, ...rest } = row as Record<string, unknown>;
			expect(origin).toBeNull();
			return rest;
		}),
		events: after.events?.slice(0, 1),
	}).toEqual(before);
	expect(upgraded.pragma("foreign_key_check"), "no dangling reference").toEqual(
		[],
	);

	const api = hc<AppType>(server.url.href).api;
	const created = await api.boards.$post({
		json: {
			name: "Launch",
			projectIds: [projectId],
			statusLabels: {
				backlog: [],
				ready: [],
				in_progress: [],
				in_review: [],
				done: [],
			},
		},
	});
	if (created.status !== 201) throw new Error(`answered ${created.status}`);
	const { board } = await created.json();
	const synced = await api.boards[":boardId"].sync.$post({
		param: { boardId: board.id },
	});
	expect(await synced.json()).toMatchObject({ added: 1 });
	const chat = await api.chats[":chatId"].$get({ param: { chatId } });
	expect(await chat.json()).toMatchObject({
		messages: [{ role: "user" }, { role: "assistant" }],
	});
});

test("a board saved on a local project before origins were read keeps its rows after the upgrade, and its first sync reads the folder's origin", async () => {
	const dbPath = tempDbPath();
	const folder = join(dirname(dbPath), "finance-app");
	await initRepo(folder, "main");
	const path = realpathSync(folder);
	const github = await startGitHubStub({
		"acme/finance-app": {
			defaultBranch: "main",
			issues: [
				{ number: 1, title: "One" },
				{ number: 2, title: "Two" },
			],
		},
	});
	onTestFinished(() => github.close());
	await git(
		folder,
		"remote",
		"add",
		"origin",
		new URL("acme/finance-app.git", github.config.serverUrl).href,
	);
	const projectId = randomUUID();
	const boardId = randomUUID();
	const old = databaseAt(dbPath, "0009_boards");
	old
		.prepare("insert into projects (id, name) values (?, 'Finance')")
		.run(projectId);
	old
		.prepare(
			"insert into project_repos (project_id, kind, key, default_branch) values (?, 'local', ?, 'main')",
		)
		.run(projectId, path);
	old
		.prepare(
			"insert into boards (id, name, status_labels, created_at) values (?, 'Finance', ?, '2026-12-19T10:00:00.000Z')",
		)
		.run(
			boardId,
			JSON.stringify({
				backlog: [],
				ready: [],
				in_progress: [],
				in_review: [],
				done: [],
			}),
		);
	old
		.prepare("insert into board_projects (board_id, project_id) values (?, ?)")
		.run(boardId, projectId);
	const tables = ["projects", "project_repos", "boards", "board_projects"];
	const dump = (db: BetterSqlite3.Database) =>
		tables.map((table) =>
			withoutWorkflowColumns(
				table,
				db.prepare(`select * from ${table} order by rowid`).all(),
			),
		);
	const before = dump(old);
	old.close();

	const server = await startFresh(dbPath, { github: github.config });
	const upgraded = new BetterSqlite3(dbPath, { readonly: true });
	onTestFinished(() => {
		upgraded.close();
	});
	expect(
		dump(upgraded).map((rows) =>
			rows.map((row) => {
				const { origin, ...rest } = row as Record<string, unknown>;
				expect(origin ?? null, "no origin is made up").toBeNull();
				return rest;
			}),
		),
	).toEqual(before);

	const api = hc<AppType>(server.url.href).api;
	const project = await api.projects[":projectId"].$get({
		param: { projectId },
	});
	expect(await project.json()).toMatchObject({
		project: { repos: [{ kind: "local", path }] },
	});
	const synced = await api.boards[":boardId"].sync.$post({
		param: { boardId },
	});
	expect(await synced.json()).toMatchObject({
		added: 2,
		board: { sync: { kind: "idle" } },
	});
	const after = await api.projects[":projectId"].$get({ param: { projectId } });
	expect(await after.json()).toMatchObject({
		project: {
			repos: [{ origin: { kind: "github", repo: "acme/finance-app" } }],
		},
	});
});

test("every row stored before permissions existed is still there after the upgrade, and an old agent starts at the starting levels", async () => {
	const dbPath = tempDbPath();
	const projectId = randomUUID();
	const agentId = randomUUID();
	const endedRun = randomUUID();
	const chatId = randomUUID();
	const at = "2026-12-19T10:00:00.000Z";
	const old = databaseAt(dbPath, "0010_local_repo_origin");
	old
		.prepare("insert into projects (id, name) values (?, 'Checkout')")
		.run(projectId);
	old
		.prepare(
			"insert into project_repos (project_id, kind, key, default_branch) values (?, 'github', 'acme/api', 'main')",
		)
		.run(projectId);
	old
		.prepare("insert into agents (id, name, profile) values (?, 'Scout', ?)")
		.run(
			agentId,
			JSON.stringify({ systemPrompt: "", skills: [], mcpServers: {} }),
		);
	old
		.prepare(
			"insert into memory_notes (id, agent_id, name, body, updated_at) values (?, ?, 'notes', 'Body.', ?)",
		)
		.run(randomUUID(), agentId, at);
	old
		.prepare(
			`insert into runs (id, project_id, repo_kind, repo_key, repo_default_branch, agent_id, agent_name, brief, state, head, started_at, ended_at)
			values (?, ?, 'github', 'acme/api', 'main', ?, 'Scout', 'add a line', 'succeeded', 'f00d', ?, ?)`,
		)
		.run(endedRun, projectId, agentId, at, at);
	const part = JSON.stringify({ kind: "text", text: "done" });
	const runPart = old.prepare(
		"insert into run_parts (run_id, part, at) values (?, ?, ?)",
	);
	runPart.run(endedRun, part, at);
	runPart.run(endedRun, part, at);
	old
		.prepare(
			`insert into chats (id, title, agent_kind, agent_id, agent_name, project_id, claude_session_id, status, created_at, updated_at)
			values (?, 'Scout chat', 'agent', ?, 'Scout', ?, 'session-1', 'idle', ?, ?)`,
		)
		.run(chatId, agentId, projectId, at, at);
	const message = old.prepare(
		"insert into chat_messages (id, chat_id, role, parts, status, created_at) values (?, ?, ?, ?, 'done', ?)",
	);
	message.run(randomUUID(), chatId, "user", `[${part}]`, at);
	message.run(randomUUID(), chatId, "assistant", `[${part}]`, at);
	old
		.prepare(
			"insert into events (type, at, data) values ('agent.changed', ?, ?)",
		)
		.run(at, JSON.stringify({ agentId }));
	const tables = [
		"projects",
		"project_repos",
		"agents",
		"memory_notes",
		"runs",
		"run_parts",
		"chats",
		"chat_messages",
		"events",
	];
	const dump = (db: BetterSqlite3.Database) =>
		Object.fromEntries(
			tables.map((table) => [
				table,
				withoutWorkflowColumns(
					table,
					db.prepare(`select * from ${table} order by rowid`).all(),
				),
			]),
		);
	const before = dump(old);
	expect(
		Object.values(before).every((rows) => rows.length > 0),
		"every table holds a row before the upgrade",
	).toBe(true);
	old.close();

	const server = await startFresh(dbPath);
	const upgraded = new BetterSqlite3(dbPath, { readonly: true });
	onTestFinished(() => {
		upgraded.close();
	});
	const after = dump(upgraded);
	expect({
		...after,
		runs: after.runs?.map((row) => {
			const { claude_session_id, waiting_since, task_id, factory_id, ...rest } =
				row as Record<string, unknown>;
			expect([claude_session_id, waiting_since, task_id, factory_id]).toEqual([
				null,
				null,
				null,
				null,
			]);
			return rest;
		}),
		// The start itself appends server.started.
		events: after.events?.slice(0, 1),
	}).toEqual(before);
	expect(upgraded.pragma("foreign_key_check"), "no dangling reference").toEqual(
		[],
	);

	const api = hc<AppType>(server.url.href).api;
	for (const subject of [agentId, "companion"]) {
		const response = await api.permissions.subjects[":subject"].$get({
			param: { subject },
		});
		if (response.status !== 200) throw new Error("expected 200");
		const permissions = await response.json();
		expect(
			Object.fromEntries(
				permissions.levels.map((row) => [row.kind, row.level]),
			),
		).toEqual({
			read: "allow",
			edit: "ask",
			command: "ask",
			commit: "allow",
			network: "deny",
			other: "ask",
			"mcp:honeypot": "allow",
		});
		expect(permissions.rules).toEqual([]);
	}
	const chat = await api.chats[":chatId"].$get({ param: { chatId } });
	expect(await chat.json()).toMatchObject({
		chat: { status: "idle", claudeSessionId: "session-1" },
		messages: [{ role: "user" }, { role: "assistant" }],
	});
	const sent = await api.chats[":chatId"].messages.$post({
		param: { chatId },
		json: { message: "bash make test" },
	});
	expect(sent.status).toBe(201);
	await vi.waitFor(async () => {
		const waiting = await api.permissions.requests.$get({
			query: { waiting: "true", chatId },
		});
		if (waiting.status !== 200) throw new Error("expected 200");
		expect((await waiting.json()).requests).toMatchObject([
			{ subject: agentId, action: { kind: "command", target: "make test" } },
		]);
	});
});

test("every row in every table stored before factories existed is still there after the upgrade, and an old board's assigned task starts from its new factory", async () => {
	const github = await startGitHubStub({
		"acme/api": { defaultBranch: "main" },
	});
	onTestFinished(() => github.close());
	const dbPath = tempDbPath();
	const ids = {
		project: randomUUID(),
		agent: randomUUID(),
		run: randomUUID(),
		failedRun: randomUUID(),
		chat: randomUUID(),
		board: randomUUID(),
		task: randomUUID(),
		request: randomUUID(),
	};
	const at = "2026-12-21T10:00:00.000Z";
	const old = databaseAt(dbPath, "0011_permissions");
	const insert = (sql: string, ...values: unknown[]) =>
		old.prepare(sql).run(...values);
	const profile = JSON.stringify({
		systemPrompt: "",
		skills: [],
		mcpServers: {},
	});
	insert("insert into projects (id, name) values (?, 'Checkout')", ids.project);
	insert(
		"insert into project_repos (project_id, kind, key, default_branch) values (?, 'github', 'acme/api', 'main')",
		ids.project,
	);
	insert(
		"insert into context_entries (id, project_id, title, body) values (?, ?, 'Style', 'Tabs.')",
		randomUUID(),
		ids.project,
	);
	insert("insert into companion (id, profile) values (1, ?)", profile);
	insert(
		"insert into agents (id, name, profile) values (?, 'Scout', ?)",
		ids.agent,
		profile,
	);
	insert(
		"insert into memory_notes (id, agent_id, name, body, updated_at) values (?, ?, 'notes', 'Body.', ?)",
		randomUUID(),
		ids.agent,
		at,
	);
	insert(
		`insert into runs (id, project_id, repo_kind, repo_key, repo_default_branch, agent_id, agent_name, brief, state, head, started_at, ended_at)
		values (?, ?, 'github', 'acme/api', 'main', ?, 'Scout', 'add a line', 'succeeded', 'f00d', ?, ?)`,
		ids.run,
		ids.project,
		ids.agent,
		at,
		at,
	);
	insert(
		`insert into runs (id, project_id, repo_kind, repo_key, repo_default_branch, agent_id, agent_name, brief, state, reason, message, started_at, ended_at)
		values (?, ?, 'github', 'acme/api', 'main', ?, 'Scout', 'add a test', 'failed', 'cancelled', 'cancelled by user', ?, ?)`,
		ids.failedRun,
		ids.project,
		ids.agent,
		at,
		at,
	);
	const part = JSON.stringify({ kind: "text", text: "done" });
	insert(
		"insert into run_parts (run_id, part, at) values (?, ?, ?)",
		ids.run,
		part,
		at,
	);
	insert(
		`insert into chats (id, title, agent_kind, agent_id, agent_name, project_id, claude_session_id, status, created_at, updated_at)
		values (?, 'Scout chat', 'agent', ?, 'Scout', ?, 'session-1', 'idle', ?, ?)`,
		ids.chat,
		ids.agent,
		ids.project,
		at,
		at,
	);
	insert(
		"insert into chat_messages (id, chat_id, role, parts, status, created_at) values (?, ?, 'user', ?, 'done', ?)",
		randomUUID(),
		ids.chat,
		`[${part}]`,
		at,
	);
	insert(
		"insert into boards (id, name, status_labels, last_synced_at, created_at) values (?, 'Launch', ?, ?, ?)",
		ids.board,
		JSON.stringify({
			backlog: [],
			ready: ["status: ready"],
			in_progress: [],
			in_review: [],
			done: [],
		}),
		at,
		at,
	);
	insert(
		"insert into board_projects (board_id, project_id) values (?, ?)",
		ids.board,
		ids.project,
	);
	insert(
		`insert into tasks (id, project_id, repo_key, number, issue_url, issue_state, title, body, labels, assignees, agent_id, created_at, updated_at)
		values (?, ?, 'acme/api', 12, 'https://github.com/acme/api/issues/12', 'open', 'Fix the login', 'It fails.', ?, '[]', ?, ?, ?)`,
		ids.task,
		ids.project,
		JSON.stringify(["status: ready"]),
		ids.agent,
		at,
		at,
	);
	insert(
		"insert into task_events (task_id, at, kind, data) values (?, ?, 'assigned', ?)",
		ids.task,
		at,
		JSON.stringify({
			agent: { id: ids.agent, name: "Scout" },
			by: { kind: "person" },
		}),
	);
	insert(
		"insert into permission_levels (subject, key, level) values (?, 'edit', 'allow')",
		ids.agent,
	);
	insert(
		"insert into permission_rules (id, subject, effect, kind, pattern, scope, created_at) values (?, ?, 'allow', 'command', 'make test', ?, ?)",
		randomUUID(),
		ids.agent,
		JSON.stringify({ kind: "all" }),
		at,
	);
	const action = JSON.stringify({ kind: "command", target: "make lint" });
	insert(
		`insert into permission_requests (id, subject, agent_name, owner_kind, owner_id, owner_label, project_id, call_id, tool, input, action, risky, state, state_kind, created_at)
		values (?, ?, 'Scout', 'run', ?, 'add a test', ?, 'call-1', 'Bash', ?, ?, 0, ?, 'withdrawn', ?)`,
		ids.request,
		ids.agent,
		ids.failedRun,
		ids.project,
		JSON.stringify({ command: "make lint" }),
		action,
		JSON.stringify({ kind: "withdrawn", reason: "The run was cancelled.", at }),
		at,
	);
	insert(
		`insert into permission_decisions (at, subject, agent_name, owner_kind, owner_id, owner_label, call_id, tool, action, outcome, by, by_type, request_id)
		values (?, ?, 'Scout', 'run', ?, 'add a test', 'call-1', 'Bash', ?, 'cancelled', ?, 'nobody', ?)`,
		at,
		ids.agent,
		ids.failedRun,
		action,
		JSON.stringify({ type: "nobody", reason: "The run was cancelled." }),
		ids.request,
	);
	insert(
		"insert into events (type, at, data) values ('board.changed', ?, ?)",
		at,
		JSON.stringify({ boardId: ids.board }),
	);
	const tables = (
		old
			.prepare(
				"select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '__drizzle%' order by name",
			)
			.all() as { name: string }[]
	).map(({ name }) => name);
	const dump = (db: BetterSqlite3.Database) =>
		Object.fromEntries(
			tables.map((table) => [
				table,
				withoutWorkflowColumns(
					table,
					db.prepare(`select * from ${table} order by rowid`).all(),
				),
			]),
		);
	const before = dump(old);
	expect(
		tables.filter((table) => before[table]?.length === 0),
		"every table holds a row before the upgrade",
	).toEqual([]);
	old.close();

	const gateDir = join(dirname(dbPath), "gate");
	mkdirSync(gateDir, { recursive: true });
	const server = await startFresh(dbPath, {
		github: github.config,
		runtime: { kind: "stub" },
	});
	const upgraded = new BetterSqlite3(dbPath, { readonly: true });
	onTestFinished(() => {
		upgraded.close();
	});
	const after = dump(upgraded);
	expect({
		...after,
		runs: after.runs?.map((row) => {
			const { task_id, factory_id, ...rest } = row as Record<string, unknown>;
			expect([task_id, factory_id], "an old run was started by hand").toEqual([
				null,
				null,
			]);
			return rest;
		}),
		// The start itself appends server.started.
		events: after.events?.slice(0, 1),
	}).toEqual(before);
	expect(upgraded.pragma("foreign_key_check"), "no dangling reference").toEqual(
		[],
	);

	const api = hc<AppType>(server.url.href).api;
	const runs = await api.runs.$get();
	if (runs.status !== 200) throw new Error("expected 200");
	expect(
		(await runs.json()).runs.map((run) => [run.id, run.task]),
		"no factory existed, so nothing started on the upgrade",
	).toEqual([
		[ids.failedRun, undefined],
		[ids.run, undefined],
	]);
	const created = await api.factories.$post({ json: { boardId: ids.board } });
	if (created.status !== 201) throw new Error("expected 201");
	const { factory } = await created.json();
	await api.factories[":factoryId"].$put({
		param: { factoryId: factory.id },
		json: { on: true },
	});
	await vi.waitFor(async () => {
		const response = await api.runs.$get();
		if (response.status !== 200) throw new Error("expected 200");
		const started = (await response.json()).runs.find(
			(run) => run.task?.id === ids.task,
		);
		expect(started).toMatchObject({
			agent: { id: ids.agent, name: "Scout" },
			task: { factoryId: factory.id },
			state: { kind: "succeeded" },
		});
	});
});

test("every factory row stored before queue order and Pause all existed is still there after the upgrade, and a retried task still goes first", async () => {
	const github = await startGitHubStub({
		"acme/api": { defaultBranch: "main" },
	});
	onTestFinished(() => github.close());
	const dbPath = tempDbPath();
	const ids = {
		project: randomUUID(),
		agent: randomUUID(),
		board: randomUUID(),
		factory: randomUUID(),
		retried: randomUUID(),
		queued: randomUUID(),
		failedRun: randomUUID(),
	};
	const at = "2026-12-23T10:00:00.000Z";
	const old = databaseAt(dbPath, "0012_factories");
	const insert = (sql: string, ...values: unknown[]) =>
		old.prepare(sql).run(...values);
	const profile = JSON.stringify({
		systemPrompt: "",
		skills: [],
		mcpServers: {},
	});
	insert("insert into projects (id, name) values (?, 'Checkout')", ids.project);
	insert(
		"insert into project_repos (project_id, kind, key, default_branch) values (?, 'github', 'acme/api', 'main')",
		ids.project,
	);
	insert(
		"insert into agents (id, name, profile) values (?, 'Scout', ?)",
		ids.agent,
		profile,
	);
	insert(
		"insert into permission_levels (subject, key, level) values (?, 'edit', 'allow')",
		ids.agent,
	);
	insert(
		"insert into boards (id, name, status_labels, last_synced_at, created_at) values (?, 'Launch', ?, ?, ?)",
		ids.board,
		JSON.stringify({
			backlog: [],
			ready: ["status: ready"],
			in_progress: [],
			in_review: [],
			done: [],
		}),
		new Date().toISOString(),
		at,
	);
	insert(
		"insert into board_projects (board_id, project_id) values (?, ?)",
		ids.board,
		ids.project,
	);
	for (const [id, number] of [
		[ids.queued, 11],
		[ids.retried, 12],
	] as const) {
		insert(
			`insert into tasks (id, project_id, repo_key, number, issue_url, issue_state, title, body, labels, assignees, agent_id, created_at, updated_at)
			values (?, ?, 'acme/api', ?, ?, 'open', ?, '', ?, '[]', ?, ?, ?)`,
			id,
			ids.project,
			number,
			`https://github.com/acme/api/issues/${number}`,
			`Task ${number}`,
			JSON.stringify(["status: ready"]),
			ids.agent,
			at,
			at,
		);
		insert(
			"insert into task_events (task_id, at, kind, data) values (?, ?, 'assigned', ?)",
			id,
			at,
			JSON.stringify({
				agent: { id: ids.agent, name: "Scout" },
				by: { kind: "person" },
			}),
		);
	}
	insert(
		'insert into factories (id, board_id, "on", run_limit, created_at) values (?, ?, 0, 1, ?)',
		ids.factory,
		ids.board,
		at,
	);
	insert("insert into factory_settings (id, run_limit) values (1, 3)");
	insert(
		`insert into runs (id, project_id, repo_kind, repo_key, repo_default_branch, agent_id, agent_name, brief, state, reason, message, started_at, ended_at, task_id, factory_id)
		values (?, ?, 'github', 'acme/api', 'main', ?, 'Scout', 'Work on acme/api#12', 'failed', 'interrupted', 'the server stopped', ?, ?, ?, ?)`,
		ids.failedRun,
		ids.project,
		ids.agent,
		at,
		at,
		ids.retried,
		ids.factory,
	);
	insert(
		"insert into factory_retries (run_id, at) values (?, ?)",
		ids.failedRun,
		at,
	);
	insert(
		"insert into events (type, at, data) values ('factory.changed', ?, ?)",
		at,
		JSON.stringify({ factoryId: ids.factory }),
	);
	const tables = [
		"factories",
		"factory_settings",
		"factory_retries",
		"runs",
		"tasks",
		"task_events",
	];
	const dump = (db: BetterSqlite3.Database) =>
		Object.fromEntries(
			tables.map((table) => [
				table,
				withoutWorkflowColumns(
					table,
					db.prepare(`select * from ${table} order by rowid`).all(),
				),
			]),
		);
	const before = dump(old);
	old.close();

	const server = await startFresh(dbPath, {
		github: github.config,
		runtime: { kind: "stub" },
	});
	const upgraded = new BetterSqlite3(dbPath, { readonly: true });
	onTestFinished(() => {
		upgraded.close();
	});
	const after = dump(upgraded);
	expect(after.factory_settings, "Pause all starts off").toEqual([
		{ id: 1, run_limit: 3, paused: 0 },
	]);
	expect({ ...after, factory_settings: before.factory_settings }).toEqual(
		before,
	);
	expect(upgraded.pragma("foreign_key_check"), "no dangling reference").toEqual(
		[],
	);

	const api = hc<AppType>(server.url.href).api;
	const listed = await api.factories.$get();
	if (listed.status !== 200) throw new Error("expected 200");
	const list = await listed.json();
	expect(list.paused).toBe(false);
	expect(list.limit.runLimit).toBe(3);
	const read = await api.factories[":factoryId"].$get({
		param: { factoryId: ids.factory },
	});
	if (read.status !== 200) throw new Error("expected 200");
	expect(
		(await read.json()).factory.tasks.map((entry) => [
			entry.task.issue.number,
			entry.state,
		]),
		"the task retried before the upgrade still waits first",
	).toEqual([
		[12, "queued"],
		[11, "queued"],
	]);
});

test("every row stored before pull requests existed is still there after the upgrade, and a task that finished before it waits for a person to ask for its pull request", async () => {
	const github = await startGitHubStub({
		"acme/api": { defaultBranch: "main" },
	});
	onTestFinished(() => github.close());
	const dbPath = tempDbPath();
	const ids = {
		project: randomUUID(),
		agent: randomUUID(),
		board: randomUUID(),
		factory: randomUUID(),
		finishedTask: randomUUID(),
		blockedTask: randomUUID(),
		finishedRun: randomUUID(),
		failedRun: randomUUID(),
		handRun: randomUUID(),
	};
	const at = "2026-12-25T10:00:00.000Z";
	const old = databaseAt(dbPath, "0013_factory_queue");
	const insert = (sql: string, ...values: unknown[]) =>
		old.prepare(sql).run(...values);
	insert("insert into projects (id, name) values (?, 'Checkout')", ids.project);
	insert(
		"insert into project_repos (project_id, kind, key, default_branch) values (?, 'github', 'acme/api', 'main')",
		ids.project,
	);
	insert(
		"insert into agents (id, name, profile) values (?, 'Scout', ?)",
		ids.agent,
		JSON.stringify({ systemPrompt: "", skills: [], mcpServers: {} }),
	);
	insert(
		"insert into boards (id, name, status_labels, last_synced_at, created_at) values (?, 'Launch', ?, ?, ?)",
		ids.board,
		JSON.stringify({
			backlog: [],
			ready: ["status: ready"],
			in_progress: [],
			in_review: [],
			done: [],
		}),
		new Date().toISOString(),
		at,
	);
	insert(
		"insert into board_projects (board_id, project_id) values (?, ?)",
		ids.board,
		ids.project,
	);
	for (const [id, number] of [
		[ids.finishedTask, 21],
		[ids.blockedTask, 22],
	] as const) {
		insert(
			`insert into tasks (id, project_id, repo_key, number, issue_url, issue_state, title, body, labels, assignees, agent_id, created_at, updated_at)
			values (?, ?, 'acme/api', ?, ?, 'open', ?, '', ?, '[]', ?, ?, ?)`,
			id,
			ids.project,
			number,
			`https://github.com/acme/api/issues/${number}`,
			`Task ${number}`,
			JSON.stringify(["status: ready"]),
			ids.agent,
			at,
			at,
		);
	}
	insert(
		'insert into factories (id, board_id, "on", run_limit, created_at) values (?, ?, 0, 1, ?)',
		ids.factory,
		ids.board,
		at,
	);
	const runColumns =
		"id, project_id, repo_kind, repo_key, repo_default_branch, agent_id, agent_name, brief, state, head, reason, message, started_at, ended_at, task_id, factory_id";
	insert(
		`insert into runs (${runColumns}) values (?, ?, 'github', 'acme/api', 'main', ?, 'Scout', 'Work on acme/api#21', 'succeeded', ?, null, null, ?, ?, ?, ?)`,
		ids.finishedRun,
		ids.project,
		ids.agent,
		"a".repeat(40),
		at,
		at,
		ids.finishedTask,
		ids.factory,
	);
	insert(
		`insert into runs (${runColumns}) values (?, ?, 'github', 'acme/api', 'main', ?, 'Scout', 'Work on acme/api#22', 'failed', null, 'agent_failed', 'it broke', ?, ?, ?, ?)`,
		ids.failedRun,
		ids.project,
		ids.agent,
		at,
		at,
		ids.blockedTask,
		ids.factory,
	);
	insert(
		`insert into runs (${runColumns}) values (?, ?, 'github', 'acme/api', 'main', ?, 'Scout', 'By hand', 'succeeded', ?, null, null, ?, ?, null, null)`,
		ids.handRun,
		ids.project,
		ids.agent,
		"b".repeat(40),
		at,
		at,
	);
	insert(
		"insert into run_parts (run_id, part, at) values (?, ?, ?)",
		ids.finishedRun,
		JSON.stringify({ kind: "text", text: "Done" }),
		at,
	);
	const tables = [
		"projects",
		"project_repos",
		"agents",
		"boards",
		"tasks",
		"factories",
		"runs",
		"run_parts",
	];
	const dump = (db: BetterSqlite3.Database) =>
		Object.fromEntries(
			tables.map((table) => [
				table,
				withoutWorkflowColumns(
					table,
					db.prepare(`select * from ${table} order by rowid`).all(),
				),
			]),
		);
	const before = dump(old);
	old.close();

	const server = await startFresh(dbPath, {
		github: github.config,
		runtime: { kind: "stub" },
	});
	const upgraded = new BetterSqlite3(dbPath, { readonly: true });
	onTestFinished(() => {
		upgraded.close();
	});
	expect(dump(upgraded)).toEqual(before);
	expect(
		upgraded.prepare("select run_id, state, at from pull_requests").all(),
		"only the finished factory run gets a row, and it waits",
	).toEqual([{ run_id: ids.finishedRun, state: "held", at }]);
	expect(upgraded.pragma("foreign_key_check"), "no dangling reference").toEqual(
		[],
	);

	const api = hc<AppType>(server.url.href).api;
	const detail = async () => {
		const read = await api.factories[":factoryId"].$get({
			param: { factoryId: ids.factory },
		});
		if (read.status !== 200) throw new Error("expected 200");
		const { factory } = await read.json();
		return factory.tasks.find((entry) => entry.task.id === ids.finishedTask);
	};
	expect(await detail()).toMatchObject({
		state: "finished",
		pullRequest: { state: "held" },
	});
	expect(
		github.requests.filter((path) => path.includes("/pulls")),
		"nothing goes to GitHub for work finished before the upgrade",
	).toEqual([]);

	const asked = await api["pull-requests"][":runId"].open.$post({
		param: { runId: ids.finishedRun },
	});
	expect(asked.status).toBe(200);
	await vi.waitFor(
		async () => {
			expect(await detail()).toMatchObject({
				pullRequest: { state: "failed", step: "push" },
			});
		},
		{ timeout: 10_000, interval: 20 },
	);
});

test("every row stored before workflows existed is still there after the upgrade, an old run reads as one agent's work, and Retry of an old blocked task starts the workflow from its entry step", async () => {
	const github = await startGitHubStub({
		"acme/api": { defaultBranch: "main" },
	});
	onTestFinished(() => github.close());
	const dbPath = tempDbPath();
	const ids = {
		project: randomUUID(),
		agent: randomUUID(),
		board: randomUUID(),
		factory: randomUUID(),
		finishedTask: randomUUID(),
		blockedTask: randomUUID(),
		finishedRun: randomUUID(),
		failedRun: randomUUID(),
		handRun: randomUUID(),
	};
	const at = "2026-12-01T10:00:00.000Z";
	const old = databaseAt(dbPath, "0014_pull_requests");
	const insert = (sql: string, ...values: unknown[]) =>
		old.prepare(sql).run(...values);
	insert("insert into projects (id, name) values (?, 'Checkout')", ids.project);
	insert(
		"insert into project_repos (project_id, kind, key, default_branch) values (?, 'github', 'acme/api', 'main')",
		ids.project,
	);
	insert(
		"insert into agents (id, name, profile) values (?, 'Scout', ?)",
		ids.agent,
		JSON.stringify({ systemPrompt: "", skills: [], mcpServers: {} }),
	);
	insert(
		"insert into permission_levels (subject, key, level) values (?, 'edit', 'allow')",
		ids.agent,
	);
	insert(
		"insert into boards (id, name, status_labels, last_synced_at, created_at) values (?, 'Launch', ?, ?, ?)",
		ids.board,
		JSON.stringify({
			backlog: [],
			ready: ["status: ready"],
			in_progress: [],
			in_review: [],
			done: [],
		}),
		new Date().toISOString(),
		at,
	);
	insert(
		"insert into board_projects (board_id, project_id) values (?, ?)",
		ids.board,
		ids.project,
	);
	for (const [id, number] of [
		[ids.finishedTask, 21],
		[ids.blockedTask, 22],
	] as const) {
		insert(
			`insert into tasks (id, project_id, repo_key, number, issue_url, issue_state, title, body, labels, assignees, agent_id, created_at, updated_at)
			values (?, ?, 'acme/api', ?, ?, 'open', ?, '', ?, '[]', ?, ?, ?)`,
			id,
			ids.project,
			number,
			`https://github.com/acme/api/issues/${number}`,
			`Task ${number}`,
			JSON.stringify(["status: ready"]),
			ids.agent,
			at,
			at,
		);
		insert(
			"insert into task_events (task_id, at, kind, data) values (?, ?, 'assigned', ?)",
			id,
			at,
			JSON.stringify({
				agent: { id: ids.agent, name: "Scout" },
				by: { kind: "person" },
			}),
		);
	}
	insert(
		'insert into factories (id, board_id, "on", run_limit, created_at) values (?, ?, 1, 1, ?)',
		ids.factory,
		ids.board,
		at,
	);
	const runColumns =
		"id, project_id, repo_kind, repo_key, repo_default_branch, agent_id, agent_name, brief, state, head, reason, message, started_at, ended_at, task_id, factory_id";
	insert(
		`insert into runs (${runColumns}) values (?, ?, 'github', 'acme/api', 'main', ?, 'Scout', 'Work on acme/api#21', 'succeeded', ?, null, null, ?, ?, ?, ?)`,
		ids.finishedRun,
		ids.project,
		ids.agent,
		"a".repeat(40),
		at,
		at,
		ids.finishedTask,
		ids.factory,
	);
	insert(
		`insert into runs (${runColumns}) values (?, ?, 'github', 'acme/api', 'main', ?, 'Scout', 'Work on acme/api#22', 'failed', null, 'interrupted', 'the server stopped during the run', ?, ?, ?, ?)`,
		ids.failedRun,
		ids.project,
		ids.agent,
		at,
		at,
		ids.blockedTask,
		ids.factory,
	);
	insert(
		`insert into runs (${runColumns}) values (?, ?, 'github', 'acme/api', 'main', ?, 'Scout', 'By hand', 'succeeded', ?, null, null, ?, ?, null, null)`,
		ids.handRun,
		ids.project,
		ids.agent,
		"b".repeat(40),
		at,
		at,
	);
	insert(
		"insert into run_parts (run_id, part, at) values (?, ?, ?)",
		ids.finishedRun,
		JSON.stringify({ kind: "text", text: "Done" }),
		at,
	);
	insert(
		"insert into pull_requests (run_id, state, at) values (?, 'held', ?)",
		ids.finishedRun,
		at,
	);
	const tables = [
		"projects",
		"project_repos",
		"agents",
		"boards",
		"tasks",
		"task_events",
		"factories",
		"runs",
		"run_parts",
		"pull_requests",
	];
	const dump = (db: BetterSqlite3.Database) =>
		Object.fromEntries(
			tables.map((table) => [
				table,
				withoutWorkflowColumns(
					table,
					db.prepare(`select * from ${table} order by rowid`).all(),
				),
			]),
		);
	const before = dump(old);
	expect(
		tables.filter((table) => before[table]?.length === 0),
		"every table holds a row before the upgrade",
	).toEqual([]);
	old.close();

	const server = await startFresh(dbPath, {
		github: github.config,
		runtime: { kind: "stub" },
	});
	const upgraded = new BetterSqlite3(dbPath, { readonly: true });
	onTestFinished(() => {
		upgraded.close();
	});
	const after = dump(upgraded);
	expect({ ...after, runs: after.runs?.slice(0, 3) }).toEqual(before);
	expect(upgraded.prepare("select count(*) as n from run_steps").get()).toEqual(
		{ n: 0 },
	);
	expect(upgraded.prepare("select id from workflows").all()).toEqual([
		{ id: seedWorkflow.id },
	]);
	expect(upgraded.pragma("foreign_key_check"), "no dangling reference").toEqual(
		[],
	);

	const api = hc<AppType>(server.url.href).api;
	const detail = async () => {
		const read = await api.factories[":factoryId"].$get({
			param: { factoryId: ids.factory },
		});
		if (read.status !== 200) throw new Error("expected 200");
		return (await read.json()).factory;
	};
	const factory = await detail();
	expect(factory).toMatchObject({ fixRounds: 2, stepAgents: {} });
	const finished = factory.tasks.find(
		(entry) => entry.task.id === ids.finishedTask,
	);
	expect(finished).toMatchObject({ state: "finished" });
	expect(finished?.run?.workflow, "an old run follows no workflow").toBe(
		undefined,
	);

	const retried = await api.factories[":factoryId"].tasks[
		":taskId"
	].retry.$post({
		param: { factoryId: ids.factory, taskId: ids.blockedTask },
	});
	expect(retried.status).toBe(200);
	await vi.waitFor(
		async () => {
			const entry = (await detail()).tasks.find(
				(candidate) => candidate.task.id === ids.blockedTask,
			);
			expect(entry?.state).toBe("finished");
			expect(entry?.run?.resumedFrom).toBe(undefined);
			expect(
				entry?.run?.workflow?.steps.map(
					(visit) => `${visit.step} ${visit.handoff?.to}`,
				),
				"the old run had no handoff to carry on from, so the workflow starts at its entry step",
			).toEqual(["implement review", "review done"]);
		},
		{ timeout: 10_000, interval: 20 },
	);
}, 30_000);

test("every row stored before questions existed is still there after the upgrade, and a run and a chat that waited on a request still wait on it", async () => {
	const dbPath = tempDbPath();
	const ids = {
		project: randomUUID(),
		agent: randomUUID(),
		run: randomUUID(),
		chat: randomUUID(),
		runRequest: randomUUID(),
		chatRequest: randomUUID(),
	};
	const at = "2026-12-20T10:00:00.000Z";
	const old = databaseAt(dbPath, "0015_workflows");
	const insert = (sql: string, ...values: unknown[]) =>
		old.prepare(sql).run(...values);
	insert("insert into projects (id, name) values (?, 'Checkout')", ids.project);
	insert(
		"insert into project_repos (project_id, kind, key, default_branch) values (?, 'github', 'acme/api', 'main')",
		ids.project,
	);
	insert(
		"insert into agents (id, name, profile) values (?, 'Scout', ?)",
		ids.agent,
		JSON.stringify({ systemPrompt: "", skills: [], mcpServers: {} }),
	);
	insert(
		`insert into runs (id, project_id, repo_kind, repo_key, repo_default_branch, agent_id, agent_name, brief, state, started_at, claude_session_id, waiting_since)
		values (?, ?, 'github', 'acme/api', 'main', ?, 'Scout', 'add a line', 'running', ?, 'session-run', ?)`,
		ids.run,
		ids.project,
		ids.agent,
		at,
		at,
	);
	insert(
		"insert into run_parts (run_id, part, at) values (?, ?, ?)",
		ids.run,
		JSON.stringify({
			kind: "tool_call",
			callId: "call-1",
			name: "Edit",
			input: { file_path: "README.md" },
		}),
		at,
	);
	insert(
		`insert into chats (id, title, agent_kind, agent_id, agent_name, project_id, claude_session_id, status, created_at, updated_at)
		values (?, 'Scout chat', 'agent', ?, 'Scout', ?, 'session-chat', 'waiting', ?, ?)`,
		ids.chat,
		ids.agent,
		ids.project,
		at,
		at,
	);
	insert(
		"insert into chat_messages (id, chat_id, role, parts, status, created_at) values (?, ?, 'assistant', '[]', 'streaming', ?)",
		randomUUID(),
		ids.chat,
		at,
	);
	const request = (
		id: string,
		ownerKind: string,
		ownerId: string,
		tool: string,
		input: object,
		action: object,
	) =>
		insert(
			`insert into permission_requests (id, subject, agent_name, owner_kind, owner_id, owner_label, project_id, call_id, tool, input, action, risky, state, state_kind, created_at)
			values (?, ?, 'Scout', ?, ?, 'add a line', ?, ?, ?, ?, ?, 0, '{"kind":"waiting"}', 'waiting', ?)`,
			id,
			ids.agent,
			ownerKind,
			ownerId,
			ids.project,
			`call-${id}`,
			tool,
			JSON.stringify(input),
			JSON.stringify(action),
			at,
		);
	request(
		ids.runRequest,
		"run",
		ids.run,
		"Edit",
		{ file_path: "README.md" },
		{ kind: "edit", target: "README.md" },
	);
	request(
		ids.chatRequest,
		"chat",
		ids.chat,
		"Bash",
		{ command: "make test" },
		{ kind: "command", target: "make test" },
	);
	insert(
		`insert into permission_decisions (at, subject, agent_name, owner_kind, owner_id, owner_label, call_id, tool, action, outcome, by, by_type)
		values (?, ?, 'Scout', 'run', ?, 'add a line', 'call-0', 'Read', ?, 'allowed', ?, 'level')`,
		at,
		ids.agent,
		ids.run,
		JSON.stringify({ kind: "read", target: "README.md" }),
		JSON.stringify({ type: "level", kind: "read", level: "allow" }),
	);
	insert(
		"insert into events (type, at, data) values ('run.changed', ?, ?)",
		at,
		JSON.stringify({ runId: ids.run }),
	);
	const tables = (
		old
			.prepare(
				"select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '__drizzle%'",
			)
			.all() as { name: string }[]
	).map(({ name }) => name);
	const dump = (db: BetterSqlite3.Database) =>
		Object.fromEntries(
			tables.map((table) => [
				table,
				db.prepare(`select * from ${table} order by rowid`).all(),
			]),
		);
	const before = dump(old);
	old.close();

	const server = await startFresh(dbPath);
	const upgraded = new BetterSqlite3(dbPath, { readonly: true });
	onTestFinished(() => {
		upgraded.close();
	});
	const after = dump(upgraded);
	expect({
		...after,
		// The start itself appends server.started and seeds the workflow.
		events: after.events?.slice(0, 1),
		workflows: after.workflows?.filter(
			(row) => (row as { id: string }).id !== seedWorkflow.id,
		),
	}).toEqual(before);
	expect(upgraded.prepare("select count(*) as n from questions").get()).toEqual(
		{ n: 0 },
	);

	const api = hc<AppType>(server.url.href).api;
	const run = await api.runs[":runId"].$get({ param: { runId: ids.run } });
	if (run.status !== 200) throw new Error("expected 200");
	expect((await run.json()).run.state).toEqual({ kind: "waiting", since: at });
	const chat = await api.chats[":chatId"].$get({ param: { chatId: ids.chat } });
	if (chat.status !== 200) throw new Error("expected 200");
	expect((await chat.json()).chat.status).toBe("waiting");
	const waiting = await api.permissions.requests.$get({
		query: { waiting: "true" },
	});
	if (waiting.status !== 200) throw new Error("expected 200");
	expect((await waiting.json()).requests.map((row) => row.id).sort()).toEqual(
		[ids.runRequest, ids.chatRequest].sort(),
	);
	const questions = await api.questions.$get({ query: { waiting: "true" } });
	if (questions.status !== 200) throw new Error("expected 200");
	expect((await questions.json()).questions).toEqual([]);
});
