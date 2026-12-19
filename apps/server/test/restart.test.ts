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
				db.prepare(`select * from ${table} order by rowid`).all(),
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
			const { claude_session_id, waiting_since, ...rest } = row as Record<
				string,
				unknown
			>;
			expect([claude_session_id, waiting_since]).toEqual([null, null]);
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
			db.prepare(`select * from ${table} order by rowid`).all(),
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
				db.prepare(`select * from ${table} order by rowid`).all(),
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
			const { claude_session_id, waiting_since, ...rest } = row as Record<
				string,
				unknown
			>;
			expect([claude_session_id, waiting_since]).toEqual([null, null]);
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
