import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { hc } from "hono/client";
import { expect, onTestFinished, test, vi } from "vitest";
import type { AppType } from "../src/app.ts";
import { cancelledText } from "../src/modules/questions/model.ts";
import type { TranscriptPart } from "../src/modules/runs/model.ts";
import {
	assign,
	factoryOn,
	gitHub,
	ok,
	ready,
	release,
	runOf,
	serve as serveFactory,
	setFactory,
	states,
	until,
} from "./factory-support.ts";
import { startGitHubStub } from "./github-stub.ts";
import { allowEdits, errorOf, startFresh, tempDbPath } from "./support.ts";

const timeout = 20_000;
const wait = { timeout: 10_000, interval: 20 };

const naming = {
	question: "How should the browser events be named?",
	context: "Every dashboard built on them will show the names.",
	options: [
		{
			label: "object.action",
			description: "Same as the server's events.",
			recommended: true,
		},
		{ label: "ui_ prefix", description: "Easy to tell apart." },
	],
	allow_text: true,
};
const askNaming = `tool ask_owner ${JSON.stringify(naming)}`;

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
	return { server, gateDir, dbPath, api: hc<AppType>(server.url.href).api };
}

/** What the stub agent was told when its session resumed with a prompt. A question's answer never comes this way. */
function told(
	dbPath: string,
	owner: { runId: string } | { chatId: string },
): string {
	const workspace = join(dirname(dbPath), "workspace");
	const file =
		"runId" in owner
			? join(workspace, "scratch", `run-${owner.runId}`, "stub-prompts.log")
			: join(
					workspace,
					"chats",
					`chat-${owner.chatId}`,
					"scratch",
					"stub-prompts.log",
				);
	return existsSync(file) ? readFileSync(file, "utf8") : "";
}

/** The result the agent got for its question's call. */
async function replyTo(
	api: Api,
	runId: string,
	question: { callId: string },
): Promise<string | undefined> {
	return (await results(api, runId)).find(
		(part) => part.callId === question.callId,
	)?.output;
}

type Api = Awaited<ReturnType<typeof serve>>["api"];

async function startRun(api: Api, url: URL, brief: string) {
	const { project } = await ok(
		api.projects.$post({ json: { name: "Checkout", repos: ["acme/api"] } }),
		201,
	);
	const { agent } = await ok(
		api.agents.$post({
			json: {
				name: "Scout",
				profile: { systemPrompt: "", skills: [], mcpServers: {} },
			},
		}),
		201,
	);
	await allowEdits(url, agent.id);
	const { run } = await ok(
		api.runs.$post({
			json: {
				projectId: project.id,
				agentId: agent.id,
				repo: "acme/api",
				brief,
			},
		}),
		201,
	);
	return run;
}

function runIs(api: Api, runId: string, kind: string) {
	return vi.waitFor(async () => {
		const { run } = await ok(api.runs[":runId"].$get({ param: { runId } }));
		expect(run.state.kind).toBe(kind);
		return run;
	}, wait);
}

async function results(api: Api, runId: string) {
	const { parts } = await ok(
		api.runs[":runId"].parts.$get({ param: { runId } }),
	);
	return parts.flatMap(({ part }: { part: TranscriptPart }) =>
		part.kind === "tool_result" ? [part] : [],
	);
}

async function waitingQuestions(
	api: Api,
	owner: { runId: string } | { chatId: string } | object = {},
) {
	return (
		await ok(api.questions.$get({ query: { waiting: "true", ...owner } }))
	).questions;
}

/** The one question the run or chat waits on. */
function asked(api: Api, owner: { runId: string } | { chatId: string }) {
	return vi.waitFor(async () => {
		const [question, ...more] = await waitingQuestions(api, owner);
		if (question === undefined) throw new Error("no question waits");
		expect(more, "one question waits at a time").toEqual([]);
		return question;
	}, wait);
}

function answer(
	api: Api,
	questionId: string,
	json: { option?: string; text?: string },
) {
	return api.questions[":questionId"].answer.$post({
		param: { questionId },
		json,
	});
}

function cancel(api: Api, questionId: string) {
	return api.questions[":questionId"].cancel.$post({ param: { questionId } });
}

async function readQuestion(api: Api, questionId: string) {
	return (
		await ok(api.questions[":questionId"].$get({ param: { questionId } }))
	).question;
}

test(
	"an agent asks, the run waits on the owner, and the owner's answer comes back as the call's result",
	async () => {
		const { api, server, dbPath } = await serve();
		const run = await startRun(
			api,
			server.url,
			`name the events\n${askNaming}`,
		);

		const question = await asked(api, { runId: run.id });
		expect(question).toMatchObject({
			agentName: "Scout",
			owner: { kind: "run", runId: run.id },
			ownerLabel: "name the events",
			text: naming.question,
			context: naming.context,
			options: naming.options,
			allowText: true,
			state: { kind: "waiting" },
		});
		await runIs(api, run.id, "waiting");
		expect(
			(await results(api, run.id)).map((part) => part.output),
			"nothing after the question ran",
		).toEqual(["Updated README.md"]);
		const permissions = await ok(
			api.permissions.requests.$get({ query: { runId: run.id } }),
		);
		expect(
			permissions.requests,
			"a question is not a permission request",
		).toEqual([]);

		const answered = await answer(api, question.id, {
			option: "object.action",
			text: "Use past tense.",
		});
		expect(answered.status).toBe(200);
		await runIs(api, run.id, "succeeded");
		expect(await replyTo(api, run.id, question)).toBe(
			[
				"The owner answered your question.",
				"They chose: object.action",
				"They wrote: Use past tense.",
			].join("\n"),
		);
		expect(
			(await results(api, run.id)).map((part) => part.output),
			"the question's call has one result",
		).toHaveLength(2);
		expect(
			told(dbPath, { runId: run.id }),
			"the session resumed with no prompt",
		).toBe("");
		expect((await readQuestion(api, question.id)).state).toMatchObject({
			kind: "answered",
			answer: { option: "object.action", text: "Use past tense." },
			delivered: true,
		});

		const again = await answer(api, question.id, { option: "ui_ prefix" });
		expect(again.status).toBe(409);
		expect((await errorOf(again)).code).toBe("conflict");
		expect(await waitingQuestions(api)).toEqual([]);
	},
	timeout,
);

test(
	"the owner cancels a question, and the agent is told no answer is coming and carries on",
	async () => {
		const { api, server } = await serve();
		const run = await startRun(
			api,
			server.url,
			`name the events\n${askNaming}`,
		);
		const question = await asked(api, { runId: run.id });

		expect((await cancel(api, question.id)).status).toBe(200);
		await runIs(api, run.id, "succeeded");
		expect(await replyTo(api, run.id, question)).toBe(cancelledText);
		expect((await readQuestion(api, question.id)).state).toMatchObject({
			kind: "cancelled",
			delivered: true,
		});
		expect((await cancel(api, question.id)).status).toBe(409);
		expect(
			(await answer(api, question.id, { option: "object.action" })).status,
		).toBe(409);
	},
	timeout,
);

test(
	"an answer that is not one of the options, a written answer the question does not take, and an unknown question are refused",
	async () => {
		const { api, server } = await serve();
		const optionsOnly = { ...naming, allow_text: false };
		const run = await startRun(
			api,
			server.url,
			`name the events\ntool ask_owner ${JSON.stringify(optionsOnly)}`,
		);
		const question = await asked(api, { runId: run.id });
		expect(question.allowText).toBe(false);

		const wrong = await answer(api, question.id, { option: "camelCase" });
		expect(wrong.status).toBe(400);
		expect((await errorOf(wrong)).code).toBe("invalid_request");
		const written = await answer(api, question.id, { text: "camelCase" });
		expect(written.status).toBe(400);
		const empty = await answer(api, question.id, {});
		expect(empty.status).toBe(400);
		const unknown = await answer(api, crypto.randomUUID(), {
			option: "object.action",
		});
		expect(unknown.status).toBe(404);
		expect((await errorOf(unknown)).code).toBe("not_found");
		expect((await readQuestion(api, question.id)).state).toEqual({
			kind: "waiting",
		});
	},
	timeout,
);

test(
	"a question with no options takes a written answer, and a question asked from a subagent is refused without asking",
	async () => {
		const { api, server } = await serve();
		const run = await startRun(
			api,
			server.url,
			[
				"open question",
				`subagent tool ask_owner ${JSON.stringify({ question: "From a subagent?" })}`,
				`tool ask_owner ${JSON.stringify({ question: "Which colour?" })}`,
			].join("\n"),
		);
		const question = await asked(api, { runId: run.id });
		expect(question).toMatchObject({
			text: "Which colour?",
			options: [],
			allowText: true,
		});
		expect((await answer(api, question.id, { text: "Teal" })).status).toBe(200);
		await runIs(api, run.id, "succeeded");
		const outputs = (await results(api, run.id)).map((part) => part.output);
		expect(outputs[1]).toMatch(/^A subagent cannot ask the owner/);
		expect(await replyTo(api, run.id, question)).toBe(
			["The owner answered your question.", "They wrote: Teal"].join("\n"),
		);
	},
	timeout,
);

test(
	"a question still waiting when the server stops is there after the restart, and its answer carries the run on",
	async () => {
		const dbPath = tempDbPath();
		const first = await serve({ dbPath });
		const run = await startRun(
			first.api,
			first.server.url,
			`name the events\n${askNaming}`,
		);
		const question = await asked(first.api, { runId: run.id });
		await runIs(first.api, run.id, "waiting");
		await first.server.stop();

		const second = await serve({ dbPath });
		await runIs(second.api, run.id, "waiting");
		expect(await waitingQuestions(second.api)).toMatchObject([
			{ id: question.id, text: naming.question },
		]);
		expect(
			(await answer(second.api, question.id, { option: "ui_ prefix" })).status,
		).toBe(200);
		await runIs(second.api, run.id, "succeeded");
		expect(await replyTo(second.api, run.id, question)).toBe(
			["The owner answered your question.", "They chose: ui_ prefix"].join(
				"\n",
			),
		);
	},
	timeout,
);

test(
	"an answer stored before a stop reaches the agent once after the restart",
	async () => {
		const dbPath = tempDbPath();
		const first = await serve({ dbPath, gated: true });
		const run = await startRun(
			first.api,
			first.server.url,
			`name the events\n${askNaming}`,
		);
		const question = await asked(first.api, { runId: run.id });
		await runIs(first.api, run.id, "waiting");
		// The resumed session holds here, so the answer is stored and the agent does not have it.
		writeFileSync(join(first.gateDir, `${run.id}.resume.held`), "");
		expect(
			(await answer(first.api, question.id, { option: "ui_ prefix" })).status,
		).toBe(200);
		await runIs(first.api, run.id, "running");
		await first.server.stop();

		const second = await serve({ dbPath, gated: true });
		expect((await readQuestion(second.api, question.id)).state).toMatchObject({
			kind: "answered",
			delivered: false,
		});
		await rm(join(second.gateDir, `${run.id}.resume.held`));
		const gate = join(second.gateDir, `${run.id}.held`);
		await vi.waitFor(() => expect(existsSync(gate)).toBe(true), wait);
		await rm(gate);
		await runIs(second.api, run.id, "succeeded");
		expect(await replyTo(second.api, run.id, question)).toBe(
			["The owner answered your question.", "They chose: ui_ prefix"].join(
				"\n",
			),
		);
		expect(
			(await results(second.api, run.id)).map((part) => part.output),
			"the agent does not ask again",
		).toEqual([
			"Updated README.md",
			["The owner answered your question.", "They chose: ui_ prefix"].join(
				"\n",
			),
		]);
		expect((await readQuestion(second.api, question.id)).state).toMatchObject({
			kind: "answered",
			delivered: true,
		});
		expect(await waitingQuestions(second.api), "nothing asks again").toEqual(
			[],
		);
	},
	timeout,
);

test(
	"after an answer, a permission the agent then asks for carries the session on with its own call, and the answer is not sent again",
	async () => {
		const { api, server } = await serve();
		const run = await startRun(
			api,
			server.url,
			`name the events\n${askNaming}\nbash echo named`,
		);
		const question = await asked(api, { runId: run.id });
		expect(
			(await answer(api, question.id, { option: "object.action" })).status,
		).toBe(200);
		const request = await vi.waitFor(async () => {
			const { requests } = await ok(
				api.permissions.requests.$get({ query: { runId: run.id } }),
			);
			const [waiting] = requests.filter(
				(r: { state: { kind: string } }) => r.state.kind === "waiting",
			);
			if (waiting === undefined) throw new Error("no request waits");
			return waiting;
		}, wait);
		await ok(
			api.permissions.requests[":requestId"].answer.$post({
				param: { requestId: request.id },
				json: { decision: "allow" },
			}),
		);
		await runIs(api, run.id, "succeeded");
		expect((await results(api, run.id)).map((part) => part.output)).toEqual([
			"Updated README.md",
			["The owner answered your question.", "They chose: object.action"].join(
				"\n",
			),
			"ran echo named (1 time)",
		]);
	},
	timeout,
);

test(
	"a subagent that repeats an answered question is refused, and the answer stays the main agent's",
	async () => {
		const { api, server } = await serve();
		const run = await startRun(
			api,
			server.url,
			`name the events\n${askNaming}\nsubagent ${askNaming}`,
		);
		const question = await asked(api, { runId: run.id });
		expect(
			(await answer(api, question.id, { option: "object.action" })).status,
		).toBe(200);
		await runIs(api, run.id, "succeeded");
		const outputs = (await results(api, run.id)).map((part) => part.output);
		expect(outputs[1], "the main agent has the answer").toBe(
			["The owner answered your question.", "They chose: object.action"].join(
				"\n",
			),
		);
		expect(outputs[2]).toMatch(/^A subagent cannot ask the owner/);
	},
	timeout,
);

test(
	"cancelling a run withdraws its question, and an answer after that is refused",
	async () => {
		const { api, server } = await serve();
		const run = await startRun(
			api,
			server.url,
			`name the events\n${askNaming}`,
		);
		const question = await asked(api, { runId: run.id });
		await runIs(api, run.id, "waiting");
		await ok(api.runs[":runId"].cancel.$post({ param: { runId: run.id } }));

		expect((await readQuestion(api, question.id)).state).toMatchObject({
			kind: "withdrawn",
			reason: "The run was cancelled.",
		});
		expect(await waitingQuestions(api)).toEqual([]);
		const late = await answer(api, question.id, { option: "object.action" });
		expect(late.status).toBe(409);
	},
	timeout,
);

test(
	"an agent in a chat asks too, and the answer carries its turn on",
	async () => {
		const { api, dbPath } = await serve();
		const { chat } = await ok(
			api.chats.$post({
				json: {
					message: `which colour\ntool ask_owner {"question":"Teal or red?"}`,
				},
			}),
			201,
		);
		const question = await asked(api, { chatId: chat.id });
		expect(question).toMatchObject({
			agentName: "Companion",
			owner: { kind: "chat", chatId: chat.id },
		});
		await vi.waitFor(async () => {
			const detail = await ok(
				api.chats[":chatId"].$get({ param: { chatId: chat.id } }),
			);
			expect(detail.chat.status).toBe("waiting");
		}, wait);

		expect((await answer(api, question.id, { text: "Teal" })).status).toBe(200);
		const done = await vi.waitFor(async () => {
			const detail = await ok(
				api.chats[":chatId"].$get({ param: { chatId: chat.id } }),
			);
			expect(detail.chat.status).toBe("idle");
			return detail;
		}, wait);
		const outputs = (done.messages.at(-1)?.parts ?? []).flatMap(
			(part: TranscriptPart) =>
				part.kind === "tool_result" ? [part.output] : [],
		);
		expect(outputs.at(-1), "the answer is the call's result").toBe(
			["The owner answered your question.", "They wrote: Teal"].join("\n"),
		);
		expect(
			told(dbPath, { chatId: chat.id }),
			"the turn resumed with no prompt",
		).toBe("");
	},
	timeout,
);

test("a factory task whose agent asks is waiting on you and holds its slot until the owner answers", async () => {
	const github = await gitHub([
		ready(1, "Name the events", `@implement ${askNaming}`),
		ready(2, "Next task"),
	]);
	const { api, server, gateDir } = await serveFactory(github);
	const { factory, agent, tasks } = await factoryOn(api, server.url);
	await assign(api, tasks(1), agent.id);
	await assign(api, tasks(2), agent.id);
	await setFactory(api, factory.id, { on: true });

	const first = await runOf(api, tasks(1));
	const question = await asked(api, { runId: first.id });
	await until(async () => {
		expect(await states(api, factory.id)).toEqual(["#2 queued", "#1 waiting"]);
	});
	const detail = await ok(
		api.factories[":factoryId"].$get({ param: { factoryId: factory.id } }),
	);
	expect(detail.factory.state).toBe("at_limit");
	expect(detail.factory.attention).toMatchObject({
		state: "waiting",
		run: { id: first.id },
	});

	expect(
		(await answer(api, question.id, { option: "object.action" })).status,
	).toBe(200);
	await release(gateDir, first.id);
	const second = await runOf(api, tasks(2));
	expect(second.id).not.toBe(first.id);
	await until(async () => {
		expect(await states(api, factory.id)).toEqual([
			"#2 in_flight",
			"#1 finished",
		]);
	});
}, 30_000);
