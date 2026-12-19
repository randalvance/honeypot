import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { hc } from "hono/client";
import { expect, onTestFinished, test, vi } from "vitest";
import type { AppType } from "../src/app.ts";
import type { PermissionRequest } from "../src/modules/permissions/model.ts";
import type { TranscriptPart } from "../src/modules/runs/model.ts";
import { git } from "./git.ts";
import { startGitHubStub } from "./github-stub.ts";
import { errorOf, startFresh, tempDbPath } from "./support.ts";

const timeout = 20_000;
const wait = { timeout: 10_000, interval: 20 };

async function serve({
	dbPath = tempDbPath(),
	gated = false,
}: {
	dbPath?: string;
	gated?: boolean;
} = {}) {
	const github = await startGitHubStub({
		"acme/api": { defaultBranch: "main" },
	});
	onTestFinished(() => github.close());
	const gateDir = join(dirname(dbPath), "gate");
	mkdirSync(gateDir, { recursive: true });
	const server = await startFresh(dbPath, {
		github: github.config,
		runtime: gated ? { kind: "stub", gateDir } : { kind: "stub" },
	});
	return {
		dbPath,
		gateDir,
		server,
		workspaceDir: join(dirname(dbPath), "workspace"),
		api: hc<AppType>(server.url.href).api,
	};
}

type Served = Awaited<ReturnType<typeof serve>>;
type Api = Served["api"];

async function startChat(api: Api, message: string, agentId?: string) {
	const response = await api.chats.$post({
		json: {
			message,
			...(agentId === undefined
				? {}
				: { agent: { kind: "agent" as const, agentId } }),
		},
	});
	if (response.status !== 201) throw new Error(`chat ${response.status}`);
	return (await response.json()).chat;
}

async function readChat(api: Api, chatId: string) {
	const response = await api.chats[":chatId"].$get({ param: { chatId } });
	if (response.status !== 200) throw new Error(`chat ${response.status}`);
	return response.json();
}

function chatIs(api: Api, chatId: string, status: string) {
	return vi.waitFor(async () => {
		const detail = await readChat(api, chatId);
		expect(detail.chat.status).toBe(status);
		return detail;
	}, wait);
}

async function waitingOf(
	api: Api,
	owner: { chatId: string } | { runId: string },
): Promise<PermissionRequest[]> {
	const response = await api.permissions.requests.$get({
		query: { waiting: "true", ...owner },
	});
	if (response.status !== 200) throw new Error(`requests ${response.status}`);
	return (await response.json()).requests as PermissionRequest[];
}

/** The one request the chat or run waits on. */
function asked(api: Api, owner: { chatId: string } | { runId: string }) {
	return vi.waitFor(async () => {
		const [request, ...more] = await waitingOf(api, owner);
		if (request === undefined) throw new Error("nothing is waiting");
		expect(more, "one request waits at a time").toEqual([]);
		return request;
	}, wait);
}

type AnswerJson = Parameters<
	Api["permissions"]["requests"][":requestId"]["answer"]["$post"]
>[0]["json"];

function answer(api: Api, requestId: string, json: AnswerJson) {
	return api.permissions.requests[":requestId"].answer.$post({
		param: { requestId },
		json,
	});
}

async function readRequest(api: Api, requestId: string) {
	const response = await api.permissions.requests[":requestId"].$get({
		param: { requestId },
	});
	if (response.status !== 200) throw new Error(`request ${response.status}`);
	return (await response.json()).request as PermissionRequest;
}

async function history(
	api: Api,
	query: { chatId?: string; runId?: string; subject?: string },
) {
	const response = await api.permissions.decisions.$get({ query });
	if (response.status !== 200) throw new Error(`decisions ${response.status}`);
	return (await response.json()).decisions;
}

function results(parts: readonly TranscriptPart[]) {
	return parts.flatMap((part) =>
		part.kind === "tool_result" ? [part.output] : [],
	);
}

async function lastParts(api: Api, chatId: string) {
	return (await readChat(api, chatId)).messages.at(-1)?.parts ?? [];
}

/** Waits for a file the stub holds on, then deletes it, which lets the stub go on. */
async function release(gateDir: string, name: string) {
	const file = join(gateDir, name);
	await vi.waitFor(() => expect(existsSync(file)).toBe(true), wait);
	await rm(file);
}

function commandLog(served: Served, chatId: string): string[] {
	const log = join(
		served.workspaceDir,
		"chats",
		`chat-${chatId}`,
		"scratch",
		"stub-commands.log",
	);
	return existsSync(log)
		? readFileSync(log, "utf8").split("\n").filter(Boolean)
		: [];
}

async function newAgent(api: Api, name = "Scout") {
	const response = await api.agents.$post({
		json: { name, profile: { systemPrompt: "", skills: [], mcpServers: {} } },
	});
	if (response.status !== 201) throw new Error(`agent ${response.status}`);
	return (await response.json()).agent;
}

async function levelsOf(api: Api, subject: string) {
	const response = await api.permissions.subjects[":subject"].$get({
		param: { subject },
	});
	if (response.status !== 200)
		throw new Error(`permissions ${response.status}`);
	const { levels } = await response.json();
	return Object.fromEntries(levels.map((row) => [row.kind, row.level]));
}

function setLevel(
	api: Api,
	subject: string,
	key: string,
	level: string | null,
) {
	return api.permissions.subjects[":subject"].levels.$put({
		param: { subject },
		json: { key, level } as never,
	});
}

test(
	"a command asks first, the chat says it waits, and Allow once runs that call once and no other",
	async () => {
		const { api } = await serve();
		const chat = await startChat(api, "bash make test");

		const request = await asked(api, { chatId: chat.id });
		expect(request).toMatchObject({
			subject: "companion",
			agentName: "Companion",
			owner: { kind: "chat", chatId: chat.id },
			ownerLabel: "bash make test",
			tool: "Bash",
			input: { command: "make test" },
			action: { kind: "command", target: "make test" },
			risky: false,
			state: { kind: "waiting" },
		});
		const waiting = await chatIs(api, chat.id, "waiting");
		expect(
			results(waiting.messages[1]?.parts ?? []),
			"nothing ran before the answer",
		).toHaveLength(1);
		const busy = await api.chats[":chatId"].messages.$post({
			param: { chatId: chat.id },
			json: { message: "never mind" },
		});
		expect(busy.status).toBe(409);
		expect((await errorOf(busy)).code).toBe("conflict");

		const answered = await answer(api, request.id, { decision: "allow" });
		expect(answered.status).toBe(200);
		const done = await chatIs(api, chat.id, "idle");
		expect(done.messages).toHaveLength(2);
		expect(results(done.messages[1]?.parts ?? []).at(-1)).toBe(
			"ran make test (1 time)",
		);
		expect((await readRequest(api, request.id)).state).toMatchObject({
			kind: "allowed",
			by: { type: "person" },
			run: "finished",
		});
		expect(await history(api, { chatId: chat.id })).toMatchObject([
			{
				outcome: "allowed",
				by: { type: "person" },
				action: { kind: "command", target: "make test" },
				requestId: request.id,
			},
			{ outcome: "allowed", by: { type: "level", kind: "read" } },
		]);

		const again = await api.chats[":chatId"].messages.$post({
			param: { chatId: chat.id },
			json: { message: "bash make test" },
		});
		expect(again.status).toBe(201);
		const second = await asked(api, { chatId: chat.id });
		expect(second.id, "a one-time approval is spent").not.toBe(request.id);
	},
	timeout,
);

test(
	"Deny with a note hands the note to the agent, the action does not run, and the turn goes on",
	async () => {
		const served = await serve();
		const { api } = served;
		const chat = await startChat(api, "bash make deploy\nbash make test");

		const request = await asked(api, { chatId: chat.id });
		const denied = await answer(api, request.id, {
			decision: "deny",
			note: "Not on a Friday.",
		});
		expect(denied.status).toBe(200);

		const next = await asked(api, { chatId: chat.id });
		expect(next.action.target).toBe("make test");
		const parts = await lastParts(api, chat.id);
		expect(parts.at(-2)).toMatchObject({
			kind: "tool_result",
			isError: true,
			output: 'Denied by the owner. Their note: "Not on a Friday."',
		});
		expect(commandLog(served, chat.id)).toEqual([]);
		expect((await readRequest(api, request.id)).state).toMatchObject({
			kind: "denied",
			by: { type: "person", note: "Not on a Friday." },
			delivered: true,
		});
	},
	timeout,
);

test(
	"Always allow saves the rule shown, later matching calls run without asking, and a risky action offers no rule",
	async () => {
		const { api } = await serve();
		const chat = await startChat(api, "bash make test");
		const request = await asked(api, { chatId: chat.id });
		expect(request.ruleChoices.map((choice) => choice.pattern)).toContain(
			"make *",
		);

		const answered = await answer(api, request.id, {
			decision: "allow",
			rule: { pattern: "make *", scope: { kind: "all" } },
		});
		expect(answered.status).toBe(200);
		await chatIs(api, chat.id, "idle");
		const permissions = await api.permissions.subjects[":subject"].$get({
			param: { subject: "companion" },
		});
		if (permissions.status !== 200) throw new Error("expected 200");
		const { rules } = await permissions.json();
		expect(rules).toMatchObject([
			{
				effect: "allow",
				kind: "command",
				pattern: "make *",
				scope: { kind: "all" },
				requestId: request.id,
			},
		]);

		const other = await startChat(api, "bash make build\nbash rm -rf dist");
		const risky = await asked(api, { chatId: other.id });
		expect(risky).toMatchObject({
			action: { target: "rm -rf dist" },
			risky: true,
			ruleChoices: [],
		});
		expect(results(await lastParts(api, other.id)).at(-1)).toBe(
			"ran make build (1 time)",
		);
		expect((await history(api, { chatId: other.id }))[0]).toMatchObject({
			outcome: "allowed",
			by: { type: "rule", pattern: "make *", ruleId: rules[0]?.id },
		});

		const refused = await answer(api, risky.id, {
			decision: "allow",
			rule: { pattern: "rm *", scope: { kind: "all" } },
		});
		expect(refused.status).toBe(400);
		expect((await readRequest(api, risky.id)).state.kind).toBe("waiting");
	},
	timeout,
);

test(
	"the first answer wins and the second is told so",
	async () => {
		const served = await serve();
		const { api } = served;
		const chat = await startChat(api, "bash make test");
		const request = await asked(api, { chatId: chat.id });

		const [allow, deny] = await Promise.all([
			answer(api, request.id, { decision: "allow" }),
			answer(api, request.id, { decision: "deny" }),
		]);
		expect([allow.status, deny.status].sort()).toEqual([200, 409]);
		const loser = allow.status === 409 ? allow : deny;
		expect(await errorOf(loser)).toMatchObject({
			code: "conflict",
			message: "this request was already answered. The first answer stands.",
		});

		await chatIs(api, chat.id, "idle");
		const stands = await readRequest(api, request.id);
		expect(stands.state.kind).toBe(allow.status === 200 ? "allowed" : "denied");
		expect(commandLog(served, chat.id)).toEqual(
			allow.status === 200 ? ["make test"] : [],
		);
		const late = await answer(api, request.id, { decision: "allow" });
		expect(late.status).toBe(409);
		expect(commandLog(served, chat.id).length).toBeLessThanOrEqual(1);
	},
	timeout,
);

test(
	"a new rule answers the same agent's waiting requests that it covers, and the history says so",
	async () => {
		const { api } = await serve();
		const scout = await newAgent(api, "Scout");
		const builder = await newAgent(api, "Builder");
		const first = await startChat(api, "bash make test", scout.id);
		const second = await startChat(api, "bash make lint", scout.id);
		const unrelated = await startChat(api, "bash npm publish", scout.id);
		const others = await startChat(api, "bash make test", builder.id);
		const requests = await Promise.all(
			[first, second, unrelated, others].map((chat) =>
				asked(api, { chatId: chat.id }),
			),
		);

		const saved = await api.permissions.subjects[":subject"].rules.$post({
			param: { subject: scout.id },
			json: {
				effect: "allow",
				kind: "command",
				pattern: "make *",
				scope: { kind: "all" },
			},
		});
		expect(saved.status).toBe(201);
		if (saved.status !== 201) throw new Error("expected 201");
		const { rule } = await saved.json();

		await chatIs(api, first.id, "idle");
		await chatIs(api, second.id, "idle");
		expect(results(await lastParts(api, first.id)).at(-1)).toBe(
			"ran make test (1 time)",
		);
		expect((await history(api, { chatId: second.id }))[0]).toMatchObject({
			outcome: "allowed",
			by: { type: "rule", ruleId: rule.id, late: true },
			requestId: requests[1]?.id,
		});
		expect((await readChat(api, unrelated.id)).chat.status).toBe("waiting");
		expect(
			(await readChat(api, others.id)).chat.status,
			"another agent's request is not answered",
		).toBe("waiting");
	},
	timeout,
);

test(
	"moving a level to Allow leaves a waiting request waiting, and moving it to Deny denies it",
	async () => {
		const served = await serve();
		const { api } = served;
		expect(await levelsOf(api, "companion")).toMatchObject({
			read: "allow",
			edit: "ask",
			command: "ask",
			commit: "allow",
			network: "deny",
			other: "ask",
			"mcp:honeypot": "allow",
		});
		const chat = await startChat(api, "bash make test");
		const request = await asked(api, { chatId: chat.id });

		expect((await setLevel(api, "companion", "command", "allow")).status).toBe(
			200,
		);
		expect((await readRequest(api, request.id)).state.kind).toBe("waiting");
		expect((await readChat(api, chat.id)).chat.status).toBe("waiting");

		expect((await setLevel(api, "companion", "command", "deny")).status).toBe(
			200,
		);
		await chatIs(api, chat.id, "idle");
		expect((await readRequest(api, request.id)).state).toMatchObject({
			kind: "denied",
			by: { type: "level", kind: "command", level: "deny", late: true },
		});
		expect(commandLog(served, chat.id)).toEqual([]);
		expect(results(await lastParts(api, chat.id)).at(-1)).toContain(
			"Run commands is set to Deny for you",
		);

		expect((await setLevel(api, "companion", "command", null)).status).toBe(
			200,
		);
		expect((await levelsOf(api, "companion")).command).toBe("ask");
	},
	timeout,
);

test(
	"the network stays denied whatever is set, a deny rule beats an allow rule, and an unknown tool asks",
	async () => {
		const served = await serve();
		const { api } = served;
		const fixed = await setLevel(api, "companion", "network", "allow");
		expect(fixed.status).toBe(400);
		expect((await levelsOf(api, "companion")).network).toBe("deny");
		for (const [effect, pattern] of [
			["allow", "make *"],
			["deny", "make deploy*"],
		] as const) {
			const saved = await api.permissions.subjects[":subject"].rules.$post({
				param: { subject: "companion" },
				json: { effect, kind: "command", pattern, scope: { kind: "all" } },
			});
			expect(saved.status).toBe(201);
		}

		const chat = await startChat(
			api,
			[
				"fetch https://example.com/",
				"bash make deploy",
				"bash make test && make deploy",
				"bash make test",
				"subagent bash npm test",
				"mcp tracker create_issue {}",
			].join("\n"),
		);
		const request = await asked(api, { chatId: chat.id });
		expect(request).toMatchObject({
			tool: "mcp__tracker__create_issue",
			action: { kind: "mcp:tracker" },
		});
		expect(commandLog(served, chat.id)).toEqual(["make test"]);
		const parts = await lastParts(api, chat.id);
		const [, fetched, deployed, chained, , subagent] = results(parts);
		expect(fetched).toContain("Use the network is set to Deny");
		expect(deployed).toContain("Denied by a saved rule (make deploy*)");
		expect(chained).toContain("Denied by a saved rule (make deploy*)");
		expect(subagent).toContain("a subagent cannot ask");
		expect(
			(await history(api, { chatId: chat.id })).map((row) => [
				row.action.target,
				row.outcome,
				row.by.type,
			]),
		).toEqual([
			["npm test", "denied", "nobody"],
			["make test", "allowed", "rule"],
			["make test && make deploy", "denied", "rule"],
			["make deploy", "denied", "rule"],
			["example.com/", "denied", "level"],
			[expect.any(String), "allowed", "level"],
		]);
	},
	timeout,
);

test(
	"stopping the chat, or choosing Stop task, withdraws the request and nothing runs",
	async () => {
		const served = await serve();
		const { api } = served;
		const stopped = await startChat(api, "bash make test");
		const first = await asked(api, { chatId: stopped.id });
		const stop = await api.chats[":chatId"].stop.$post({
			param: { chatId: stopped.id },
		});
		expect(stop.status).toBe(200);
		expect((await readRequest(api, first.id)).state).toMatchObject({
			kind: "withdrawn",
			reason: "The chat was stopped.",
		});
		const late = await answer(api, first.id, { decision: "allow" });
		expect(late.status).toBe(409);

		const chat = await startChat(api, "bash make test");
		const second = await asked(api, { chatId: chat.id });
		const task = await answer(api, second.id, { decision: "stop" });
		expect(task.status).toBe(200);
		const detail = await chatIs(api, chat.id, "idle");
		expect(detail.messages[1]?.status).toBe("stopped");
		expect((await readRequest(api, second.id)).state.kind).toBe("withdrawn");
		expect(await waitingOf(api, { chatId: chat.id })).toEqual([]);
		expect(commandLog(served, chat.id)).toEqual([]);
		expect((await history(api, { chatId: chat.id }))[0]).toMatchObject({
			outcome: "cancelled",
			by: { type: "nobody" },
		});

		const resumed = await api.chats[":chatId"].messages.$post({
			param: { chatId: chat.id },
			json: { message: "read notes.txt" },
		});
		expect(resumed.status, "a stopped chat takes a new message").toBe(201);
	},
	timeout,
);

async function startRun(api: Api, brief: string) {
	const project = await api.projects.$post({
		json: { name: "Checkout", repos: ["acme/api"] },
	});
	if (project.status !== 201) throw new Error(`project ${project.status}`);
	const agent = await newAgent(api);
	const started = await api.runs.$post({
		json: {
			projectId: (await project.json()).project.id,
			agentId: agent.id,
			repo: "acme/api",
			brief,
		},
	});
	if (started.status !== 201) throw new Error(`run ${started.status}`);
	return { run: (await started.json()).run, agent };
}

async function readRun(api: Api, runId: string) {
	const response = await api.runs[":runId"].$get({ param: { runId } });
	if (response.status !== 200) throw new Error(`run ${response.status}`);
	return (await response.json()).run;
}

function runIs(api: Api, runId: string, kind: string) {
	return vi.waitFor(async () => {
		const run = await readRun(api, runId);
		expect(run.state.kind).toBe(kind);
		return run;
	}, wait);
}

test(
	"a run asks before it edits, says it waits, and commits the edit once it is allowed",
	async () => {
		const { api } = await serve();
		const { run, agent } = await startRun(api, "add a line");

		const request = await asked(api, { runId: run.id });
		expect(request).toMatchObject({
			subject: agent.id,
			agentName: "Scout",
			owner: { kind: "run", runId: run.id },
			ownerLabel: "add a line",
			tool: "Edit",
			action: { kind: "edit", target: "README.md" },
		});
		const waiting = await runIs(api, run.id, "waiting");
		expect(await git(waiting.worktree, "status", "--porcelain")).toBe("");

		expect((await answer(api, request.id, { decision: "allow" })).status).toBe(
			200,
		);
		const done = await runIs(api, run.id, "succeeded");
		expect(await git(done.worktree, "show", "--stat", "--format=")).toContain(
			"README.md",
		);
	},
	timeout,
);

test(
	"cancelling a waiting run withdraws its request",
	async () => {
		const { api } = await serve();
		const { run } = await startRun(api, "add a line");
		const request = await asked(api, { runId: run.id });
		await runIs(api, run.id, "waiting");

		const cancelled = await api.runs[":runId"].cancel.$post({
			param: { runId: run.id },
		});
		expect(cancelled.status).toBe(200);
		expect((await readRun(api, run.id)).state).toMatchObject({
			kind: "failed",
			reason: "cancelled",
		});
		expect((await readRequest(api, request.id)).state.kind).toBe("withdrawn");
		expect((await answer(api, request.id, { decision: "allow" })).status).toBe(
			409,
		);
	},
	timeout,
);

test(
	"deleting an agent cancels its waiting run and withdraws the request",
	async () => {
		const { api } = await serve();
		const { run, agent } = await startRun(api, "add a line");
		const request = await asked(api, { runId: run.id });
		await runIs(api, run.id, "waiting");

		const deleted = await api.agents[":agentId"].$delete({
			param: { agentId: agent.id },
		});
		expect(deleted.status).toBe(204);
		expect((await readRun(api, run.id)).state).toMatchObject({
			kind: "failed",
			reason: "cancelled",
			message: expect.stringContaining("the agent was deleted"),
		});
		expect((await readRequest(api, request.id)).state.kind).toBe("withdrawn");
		expect(await waitingOf(api, { runId: run.id })).toEqual([]);
	},
	timeout,
);

test(
	"a working run whose agent was deleted ends instead of asking",
	async () => {
		const served = await serve({ gated: true });
		const { api } = served;
		const { run, agent } = await startRun(
			api,
			"add a line\nbash hold gate\nedit notes.md more",
		);
		const first = await asked(api, { runId: run.id });
		await runIs(api, run.id, "waiting");
		expect((await setLevel(api, agent.id, "command", "allow")).status).toBe(
			200,
		);
		expect((await answer(api, first.id, { decision: "allow" })).status).toBe(
			200,
		);
		const gate = `${run.id}-gate.held`;
		await vi.waitFor(
			() => expect(existsSync(join(served.gateDir, gate))).toBe(true),
			wait,
		);
		const deleted = await api.agents[":agentId"].$delete({
			param: { agentId: agent.id },
		});
		expect(deleted.status).toBe(204);
		expect((await readRun(api, run.id)).state.kind).toBe("running");
		await release(served.gateDir, gate);

		expect((await runIs(api, run.id, "failed")).state).toMatchObject({
			reason: "cancelled",
			message: expect.stringContaining("the agent was deleted"),
		});
		expect(await waitingOf(api, { runId: run.id })).toEqual([]);
	},
	timeout,
);

test(
	"a chat that waits when the server stops still asks after the restart, and the answer carries the work on",
	async () => {
		const dbPath = tempDbPath();
		const first = await serve({ dbPath });
		const chat = await startChat(first.api, "bash make test");
		const request = await asked(first.api, { chatId: chat.id });
		await chatIs(first.api, chat.id, "waiting");
		await first.server.stop();

		const second = await serve({ dbPath });
		expect((await readChat(second.api, chat.id)).chat.status).toBe("waiting");
		expect(await waitingOf(second.api, { chatId: chat.id })).toMatchObject([
			{ id: request.id, state: { kind: "waiting" } },
		]);
		expect(commandLog(second, chat.id)).toEqual([]);

		expect(
			(await answer(second.api, request.id, { decision: "allow" })).status,
		).toBe(200);
		const done = await chatIs(second.api, chat.id, "idle");
		expect(done.messages).toHaveLength(2);
		expect(done.messages[1]?.status).toBe("done");
		expect(results(done.messages[1]?.parts ?? []).at(-1)).toBe(
			"ran make test (1 time)",
		);
		expect(commandLog(second, chat.id)).toEqual(["make test"]);
	},
	timeout,
);

test(
	"a run that waits when the server stops still asks after the restart, and the answer carries the work on",
	async () => {
		const dbPath = tempDbPath();
		const first = await serve({ dbPath });
		const { run } = await startRun(first.api, "add a line");
		const request = await asked(first.api, { runId: run.id });
		await runIs(first.api, run.id, "waiting");
		await first.server.stop();

		const second = await serve({ dbPath });
		expect((await readRun(second.api, run.id)).state.kind).toBe("waiting");
		expect(
			(await answer(second.api, request.id, { decision: "allow" })).status,
		).toBe(200);
		const done = await runIs(second.api, run.id, "succeeded");
		expect(await git(done.worktree, "show", "HEAD:README.md")).toContain(
			"add a line",
		);
		expect(
			(await git(done.worktree, "show", "HEAD:README.md")).match(/add a line/g),
		).toHaveLength(1);
	},
	timeout,
);

test(
	"a stop after the answer and before the action runs the action once after the restart",
	async () => {
		const dbPath = tempDbPath();
		const first = await serve({ dbPath, gated: true });
		const chat = await startChat(first.api, "bash make test");
		const request = await asked(first.api, { chatId: chat.id });
		await chatIs(first.api, chat.id, "waiting");
		// The resumed session holds here, so the answer is stored and the call is not made.
		writeFileSync(join(first.gateDir, `chat-${chat.id}.resume.held`), "");
		expect(
			(await answer(first.api, request.id, { decision: "allow" })).status,
		).toBe(200);
		await chatIs(first.api, chat.id, "running");
		await first.server.stop();
		expect(commandLog(first, chat.id)).toEqual([]);

		const second = await serve({ dbPath, gated: true });
		expect((await readRequest(second.api, request.id)).state).toMatchObject({
			kind: "allowed",
			run: "pending",
		});
		expect(commandLog(second, chat.id)).toEqual([]);
		await rm(join(second.gateDir, `chat-${chat.id}.resume.held`));
		await release(second.gateDir, `chat-${chat.id}.held`);

		const done = await chatIs(second.api, chat.id, "idle");
		expect(results(done.messages[1]?.parts ?? []).at(-1)).toBe(
			"ran make test (1 time)",
		);
		expect(commandLog(second, chat.id)).toEqual(["make test"]);
		expect((await readRequest(second.api, request.id)).state).toMatchObject({
			kind: "allowed",
			run: "finished",
		});
		expect(
			(await history(second.api, { chatId: chat.id })).filter(
				(row) => row.action.target === "make test",
			),
			"the history has the action once",
		).toHaveLength(1);
	},
	timeout,
);

test(
	"an approval that survives a restart is spent by its call, and the next call asks",
	async () => {
		const dbPath = tempDbPath();
		const first = await serve({ dbPath, gated: true });
		const chat = await startChat(first.api, "bash make test\nbash make deploy");
		const request = await asked(first.api, { chatId: chat.id });
		await chatIs(first.api, chat.id, "waiting");
		writeFileSync(join(first.gateDir, `chat-${chat.id}.resume.held`), "");
		await answer(first.api, request.id, { decision: "allow" });
		await chatIs(first.api, chat.id, "running");
		await first.server.stop();

		const second = await serve({ dbPath, gated: true });
		await rm(join(second.gateDir, `chat-${chat.id}.resume.held`));
		const next = await asked(second.api, { chatId: chat.id });
		expect(next.action.target).toBe("make deploy");
		expect(commandLog(second, chat.id)).toEqual(["make test"]);
	},
	timeout,
);

test(
	"an approval that survives a restart does not cover a call with another input",
	async () => {
		const dbPath = tempDbPath();
		const first = await serve({ dbPath, gated: true });
		const chat = await startChat(first.api, "bash drift make test");
		const request = await asked(first.api, { chatId: chat.id });
		await chatIs(first.api, chat.id, "waiting");
		writeFileSync(join(first.gateDir, `chat-${chat.id}.resume.held`), "");
		await answer(first.api, request.id, { decision: "allow" });
		await chatIs(first.api, chat.id, "running");
		await first.server.stop();

		const second = await serve({ dbPath, gated: true });
		await rm(join(second.gateDir, `chat-${chat.id}.resume.held`));
		const next = await asked(second.api, { chatId: chat.id });
		expect(next.id).not.toBe(request.id);
		expect(next.action.target).toBe("drift make test --changed");
		expect(commandLog(second, chat.id), "nothing ran").toEqual([]);
		expect(
			(await readRequest(second.api, request.id)).state,
			"the approval stays unspent",
		).toMatchObject({ kind: "allowed", run: "pending" });
	},
	timeout,
);

test(
	"a stop after a denial and before the agent hears it delivers the denial after the restart",
	async () => {
		const dbPath = tempDbPath();
		const first = await serve({ dbPath, gated: true });
		const chat = await startChat(first.api, "bash make test");
		const request = await asked(first.api, { chatId: chat.id });
		await chatIs(first.api, chat.id, "waiting");
		writeFileSync(join(first.gateDir, `chat-${chat.id}.resume.held`), "");
		await answer(first.api, request.id, { decision: "deny", note: "No." });
		await chatIs(first.api, chat.id, "running");
		await first.server.stop();

		const second = await serve({ dbPath, gated: true });
		await rm(join(second.gateDir, `chat-${chat.id}.resume.held`));
		await release(second.gateDir, `chat-${chat.id}.held`);
		const done = await chatIs(second.api, chat.id, "idle");
		expect(results(done.messages[1]?.parts ?? []).at(-1)).toBe(
			'Denied by the owner. Their note: "No."',
		);
		expect(commandLog(second, chat.id)).toEqual([]);
	},
	timeout,
);

test(
	"a stop while an allowed action runs does not run it again, and the chat says nobody knows whether it finished",
	async () => {
		const dbPath = tempDbPath();
		const first = await serve({ dbPath, gated: true });
		const chat = await startChat(first.api, "bash hold slow");
		const request = await asked(first.api, { chatId: chat.id });
		await chatIs(first.api, chat.id, "waiting");
		await answer(first.api, request.id, { decision: "allow" });
		await vi.waitFor(
			() =>
				expect(
					existsSync(join(first.gateDir, `chat-${chat.id}-slow.held`)),
				).toBe(true),
			wait,
		);
		expect((await readRequest(first.api, request.id)).state).toMatchObject({
			kind: "allowed",
			run: "started",
		});
		await first.server.stop();
		await rm(join(first.gateDir, `chat-${chat.id}-slow.held`));

		const second = await serve({ dbPath, gated: true });
		const recovered = await readChat(second.api, chat.id);
		expect(recovered.chat).toMatchObject({
			status: "failed",
			error:
				"the server stopped while an action you allowed was running: hold slow. It is not known whether it finished",
		});
		expect(recovered.messages[1]?.status).toBe("stopped");
		expect((await readRequest(second.api, request.id)).state).toMatchObject({
			kind: "allowed",
			run: "unknown",
		});
		expect(await waitingOf(second.api, { chatId: chat.id })).toEqual([]);
		expect(commandLog(second, chat.id), "it is not run again").toEqual([
			"hold slow",
		]);
	},
	timeout,
);

test(
	"deleting an agent drops its levels and rules and keeps its history",
	async () => {
		const { api } = await serve();
		const agent = await newAgent(api);
		expect((await setLevel(api, agent.id, "command", "allow")).status).toBe(
			200,
		);
		const chat = await startChat(api, "bash make test", agent.id);
		await chatIs(api, chat.id, "idle");

		const removed = await api.agents[":agentId"].$delete({
			param: { agentId: agent.id },
		});
		expect(removed.status).toBe(204);
		const gone = await api.permissions.subjects[":subject"].$get({
			param: { subject: agent.id },
		});
		expect(gone.status).toBe(404);
		expect((await history(api, { subject: agent.id }))[0]).toMatchObject({
			agentName: "Scout",
			action: { target: "make test" },
			by: { type: "level", kind: "command", level: "allow" },
		});
	},
	timeout,
);
