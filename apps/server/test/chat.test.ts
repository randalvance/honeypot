import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { hc } from "hono/client";
import { expect, onTestFinished, test, vi } from "vitest";
import type { AppType } from "../src/app.ts";
import type { RuntimeConfig } from "../src/modules/runs/runtime.ts";
import { stubChatGateFile } from "../src/modules/runs/stub.ts";
import { initRepo } from "./git.ts";
import { startGitHubStub } from "./github-stub.ts";
import {
	errorOf,
	headSeq,
	readEvents,
	startFresh,
	tempDbPath,
} from "./support.ts";

const timeout = 20_000;

async function serve({
	dbPath = tempDbPath(),
	gated = false,
}: {
	dbPath?: string;
	gated?: boolean;
} = {}) {
	const gateDir = join(dirname(dbPath), "gate");
	mkdirSync(gateDir, { recursive: true });
	const runtime: RuntimeConfig = gated
		? { kind: "stub", gateDir }
		: { kind: "stub" };
	const server = await startFresh(dbPath, { runtime });
	return {
		dbPath,
		gateDir,
		server,
		api: hc<AppType>(server.url.href).api,
	};
}

type Api = Awaited<ReturnType<typeof serve>>["api"];

async function readChat(api: Api, chatId: string) {
	const res = await api.chats[":chatId"].$get({ param: { chatId } });
	if (res.status !== 200) throw new Error(`get chat answered ${res.status}`);
	return await res.json();
}

function settled(api: Api, chatId: string) {
	return vi.waitFor(
		async () => {
			const detail = await readChat(api, chatId);
			if (detail.chat.status === "running") throw new Error("still running");
			return detail;
		},
		{ timeout: 10_000, interval: 20 },
	);
}

test(
	"creating a chat streams chat.part events over SSE, persists messages and session id, and resumes on follow-up",
	async () => {
		const { server, api } = await serve();
		const before = await headSeq(server.url);

		const createdRes = await api.chats.$post({
			json: { message: "Explain the event log\nwith examples" },
		});
		expect(createdRes.status).toBe(201);
		if (createdRes.status !== 201) throw new Error("expected 201");
		const created = await createdRes.json();
		expect(created.chat).toMatchObject({
			title: "Explain the event log",
			agent: { kind: "companion" },
			status: "running",
		});
		expect(created.messages).toHaveLength(2);
		const assistantId = created.messages[1]?.id;
		expect(assistantId).toBeDefined();

		const afterFirst = await settled(api, created.chat.id);
		expect(afterFirst.chat.status).toBe("idle");
		expect(afterFirst.chat.claudeSessionId).toBe(
			`stub-session-${created.chat.id}`,
		);
		expect(afterFirst.messages).toHaveLength(2);
		expect(afterFirst.messages[0]).toMatchObject({
			role: "user",
			status: "done",
			parts: [{ kind: "text", text: "Explain the event log\nwith examples" }],
		});
		expect(afterFirst.messages[1]).toMatchObject({
			id: assistantId,
			role: "assistant",
			status: "done",
		});
		expect(afterFirst.messages[1]?.parts.map((p) => p.kind)).toEqual([
			"reasoning",
			"tool_call",
			"tool_result",
			"text",
		]);
		expect(afterFirst.messages[1]?.parts[3]).toEqual({
			kind: "text",
			text: "Echo: Explain the event log\nwith examples",
		});

		const events = await readEvents(server.url, { after: before, count: 6 });
		expect(events.map((e) => e.type)).toEqual([
			"chat.changed",
			"chat.part",
			"chat.part",
			"chat.part",
			"chat.part",
			"chat.changed",
		]);
		expect(
			events.filter((e) => e.type === "chat.part").map((e) => e.part.kind),
		).toEqual(["reasoning", "tool_call", "tool_result", "text"]);
		expect(await headSeq(server.url)).toBe(before + 6);

		const listRes = await api.chats.$get();
		expect(listRes.status).toBe(200);
		if (listRes.status !== 200) throw new Error("expected 200");
		expect((await listRes.json()).chats).toEqual([afterFirst.chat]);

		const followUpRes = await api.chats[":chatId"].messages.$post({
			param: { chatId: created.chat.id },
			json: { message: "Now show replay" },
		});
		expect(followUpRes.status).toBe(201);
		const afterSecond = await settled(api, created.chat.id);
		expect(afterSecond.chat.status).toBe("idle");
		expect(afterSecond.chat.claudeSessionId).toBe(
			`stub-session-${created.chat.id}`,
		);
		expect(afterSecond.messages).toHaveLength(4);
		expect(afterSecond.messages[3]?.parts.at(-1)).toEqual({
			kind: "text",
			text: `Resumed (stub-session-${created.chat.id}): Now show replay`,
		});
	},
	timeout,
);

test(
	"rejects concurrent send while running with 409 conflict and stops a held turn cleanly",
	async () => {
		const { api, gateDir } = await serve({ gated: true });

		const createdRes = await api.chats.$post({
			json: { message: "Hold this turn" },
		});
		expect(createdRes.status).toBe(201);
		if (createdRes.status !== 201) throw new Error("expected 201");
		const { chat } = await createdRes.json();

		await vi.waitFor(
			() => expect(existsSync(stubChatGateFile(gateDir, chat.id))).toBe(true),
			{ timeout: 10_000, interval: 20 },
		);

		const concurrent = await api.chats[":chatId"].messages.$post({
			param: { chatId: chat.id },
			json: { message: "Second message while busy" },
		});
		expect(concurrent.status).toBe(409);
		expect((await errorOf(concurrent)).code).toBe("conflict");

		const stopRes = await api.chats[":chatId"].stop.$post({
			param: { chatId: chat.id },
		});
		expect(stopRes.status).toBe(200);
		if (stopRes.status !== 200) throw new Error("expected 200");
		expect((await stopRes.json()).chat.status).toBe("idle");

		const detail = await readChat(api, chat.id);
		expect(detail.chat.status).toBe("idle");
		expect(detail.messages[1]?.status).toBe("stopped");
		expect(detail.messages[1]?.parts.map((p) => p.kind)).toEqual([
			"reasoning",
			"tool_call",
			"tool_result",
		]);
	},
	timeout,
);

test(
	"server restart while a chat turn is held recovers the chat as failed and replays all earlier events in order",
	async () => {
		const dbPath = tempDbPath();
		const first = await serve({ dbPath, gated: true });
		const startSeq = await headSeq(first.server.url);

		const createdRes = await first.api.chats.$post({
			json: { message: "Interrupted turn" },
		});
		expect(createdRes.status).toBe(201);
		if (createdRes.status !== 201) throw new Error("expected 201");
		const { chat } = await createdRes.json();

		await vi.waitFor(
			() =>
				expect(existsSync(stubChatGateFile(first.gateDir, chat.id))).toBe(true),
			{ timeout: 10_000, interval: 20 },
		);

		await first.server.stop();
		const second = await serve({ dbPath, gated: true });

		const recovered = await readChat(second.api, chat.id);
		expect(recovered.chat.status).toBe("failed");
		expect(recovered.chat.error).toBe("the server stopped during the turn");
		expect(recovered.messages[1]?.status).toBe("stopped");
		expect(recovered.messages[1]?.parts.map((p) => p.kind)).toEqual([
			"reasoning",
			"tool_call",
			"tool_result",
		]);

		const head = await headSeq(second.server.url);
		const replay = await readEvents(second.server.url, {
			after: startSeq,
			count: head - startSeq,
		});
		expect(replay.map((e) => e.type)).toEqual([
			"chat.changed",
			"chat.part",
			"chat.part",
			"chat.part",
			"server.started",
			"chat.changed",
		]);
	},
	timeout,
);

test(
	"deleting a chat removes it and subsequent reads return 404",
	async () => {
		const { api } = await serve();
		const createdRes = await api.chats.$post({
			json: { message: "Disposable chat" },
		});
		expect(createdRes.status).toBe(201);
		if (createdRes.status !== 201) throw new Error("expected 201");
		const { chat } = await createdRes.json();
		await settled(api, chat.id);

		const deleted = await api.chats[":chatId"].$delete({
			param: { chatId: chat.id },
		});
		expect(deleted.status).toBe(204);

		const readAfter = await api.chats[":chatId"].$get({
			param: { chatId: chat.id },
		});
		expect(readAfter.status).toBe(404);
		expect((await errorOf(readAfter)).code).toBe("not_found");

		const missingStop = await api.chats[":chatId"].stop.$post({
			param: { chatId: randomUUID() },
		});
		expect(missingStop.status).toBe(404);
	},
	timeout,
);

test(
	"a failed chat turn persists its error and recovers on a follow-up message",
	async () => {
		const { api } = await serve();

		const created = await api.chats.$post({
			json: { message: "fail: rate limit exceeded" },
		});
		expect(created.status).toBe(201);
		if (created.status !== 201) throw new Error("expected 201");
		const { chat } = await created.json();

		const failed = await settled(api, chat.id);
		expect(failed.chat.status).toBe("failed");
		expect(failed.chat.error).toBe("rate limit exceeded");
		expect(failed.messages[1]?.status).toBe("error");
		expect(failed.messages[1]?.parts).toEqual([
			{
				kind: "reasoning",
				text: "Planning response for: fail: rate limit exceeded",
			},
			expect.objectContaining({ kind: "tool_call", name: "Read" }),
			expect.objectContaining({ kind: "tool_result", isError: false }),
		]);

		const recovered = await api.chats[":chatId"].messages.$post({
			param: { chatId: chat.id },
			json: { message: "Try again" },
		});
		expect(recovered.status).toBe(201);

		const done = await settled(api, chat.id);
		expect(done.chat.status).toBe("idle");
		expect(done.chat.error).toBeUndefined();
		expect(done.messages).toHaveLength(4);
		expect(done.messages[3]?.status).toBe("done");
		expect(done.messages[3]?.parts).toContainEqual({
			kind: "text",
			text: `Resumed (stub-session-${chat.id}): Try again`,
		});
	},
	timeout,
);

test(
	"a chat bound to an agent, project, and repo stores their snapshots and rejects invalid inputs",
	async () => {
		const github = await startGitHubStub({
			"acme/api": { defaultBranch: "main" },
		});
		onTestFinished(() => github.close());
		const dbPath = tempDbPath();
		const server = await startFresh(dbPath, {
			github: github.config,
			runtime: { kind: "stub" },
		});
		const api = hc<AppType>(server.url.href).api;

		const projectRes = await api.projects.$post({
			json: { name: "Checkout", repos: ["acme/api"] },
		});
		expect(projectRes.status).toBe(201);
		if (projectRes.status !== 201) throw new Error("expected 201");
		const { project } = await projectRes.json();

		const agentRes = await api.agents.$post({
			json: {
				name: "Scout",
				profile: { systemPrompt: "", skills: [], mcpServers: {} },
			},
		});
		expect(agentRes.status).toBe(201);
		if (agentRes.status !== 201) throw new Error("expected 201");
		const { agent } = await agentRes.json();

		const beforeBad = await headSeq(server.url);
		const repoWithoutProject = await fetch(new URL("/api/chats", server.url), {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify({ repo: "acme/api", message: "hello" }),
		});
		expect(repoWithoutProject.status).toBe(400);
		expect((await errorOf(repoWithoutProject)).code).toBe("invalid_request");

		const missingAgent = await api.chats.$post({
			json: {
				agent: { kind: "agent", agentId: randomUUID() },
				message: "hello",
			},
		});
		expect(missingAgent.status).toBe(404);
		expect((await errorOf(missingAgent)).code).toBe("not_found");
		expect(await headSeq(server.url), "rejected calls log nothing").toBe(
			beforeBad,
		);

		const created = await api.chats.$post({
			json: {
				agent: { kind: "agent", agentId: agent.id },
				projectId: project.id,
				repo: "acme/api",
				message: "Inspect checkout",
			},
		});
		expect(created.status).toBe(201);
		if (created.status !== 201) throw new Error("expected 201");
		const { chat } = await created.json();
		expect(chat.agent).toEqual({
			kind: "agent",
			agentId: agent.id,
			name: "Scout",
		});
		expect(chat.projectId).toBe(project.id);
		expect(chat.repo).toEqual({
			kind: "github",
			owner: "acme",
			name: "api",
			defaultBranch: "main",
		});
		const done = await settled(api, chat.id);
		expect(done.chat.status).toBe("idle");
	},
	timeout,
);

test(
	"a chat on a local repo is given that folder to read, and git in a chat's working folder finds no repo above it",
	async () => {
		const dbPath = tempDbPath();
		const checkout = join(dirname(dbPath), "honeypot-checkout");
		await initRepo(checkout, "main");
		const folder = join(dirname(dbPath), "billing");
		await initRepo(folder, "trunk");
		const server = await startFresh(dbPath, {
			workspaceDir: join(checkout, ".data", "workspace"),
		});
		const api = hc<AppType>(server.url.href).api;

		const projectRes = await api.projects.$post({
			json: { name: "Billing", repos: [folder] },
		});
		if (projectRes.status !== 201) throw new Error("expected 201");
		const { project } = await projectRes.json();
		const [repo] = project.repos;
		if (repo.kind !== "local") throw new Error("expected a local repo");

		const workspaceOf = async (json: {
			projectId?: string;
			repo?: string;
			message: string;
		}) => {
			const created = await api.chats.$post({ json });
			if (created.status !== 201) throw new Error("expected 201");
			const { chat } = await created.json();
			const { parts } = (await settled(api, chat.id)).messages[1] ?? {
				parts: [],
			};
			return {
				call: parts.find((part) => part.kind === "tool_call"),
				result: parts.find((part) => part.kind === "tool_result"),
			};
		};
		const accessOf = (call: Awaited<ReturnType<typeof workspaceOf>>["call"]) =>
			(call?.kind === "tool_call" ? call.input : {}) as {
				cwd?: string;
				access?: { write: string[]; read: string[] };
			};

		const onRepo = await workspaceOf({
			projectId: project.id,
			repo: repo.path,
			message: "What's in this repo?",
		});
		expect(onRepo.call).toMatchObject({ input: { repoPath: repo.path } });
		const { cwd } = accessOf(onRepo.call);
		expect(
			accessOf(onRepo.call).access,
			"the chat writes only its own folder and reads only the project's",
		).toEqual({
			write: [cwd],
			read: [repo.path],
			commands: { read: [], write: [] },
		});
		expect(onRepo.result).toMatchObject({
			output: expect.stringMatching(/outside any Git repo$/),
		});

		const odd = join(dirname(dbPath), "bill(ing)*");
		await initRepo(odd, "main");
		const oddRes = await api.projects.$post({
			json: { name: "Odd", repos: [odd] },
		});
		if (oddRes.status !== 201) throw new Error("expected 201");
		const oddProject = (await oddRes.json()).project;
		const [oddRepo] = oddProject.repos;
		if (oddRepo.kind !== "local") throw new Error("expected a local repo");
		expect(
			(
				await workspaceOf({
					projectId: oddProject.id,
					repo: oddRepo.path,
					message: "hello",
				})
			).call,
			"a path that a permission rule would read as a pattern is not handed over",
		).not.toMatchObject({ input: { repoPath: expect.anything() } });

		const onNothing = await workspaceOf({ message: "hello" });
		expect(accessOf(onNothing.call).access).toMatchObject({ read: [] });
		expect(
			accessOf(onNothing.call).access?.write,
			"each chat has a folder of its own",
		).not.toEqual([cwd]);
		expect(
			onNothing.call,
			"a chat with no repo is given no folder",
		).not.toMatchObject({ input: { repoPath: expect.anything() } });
		expect(onNothing.result).toMatchObject({
			output: expect.stringMatching(/outside any Git repo$/),
		});
	},
	timeout,
);
