import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { hc } from "hono/client";
import { expect, expectTypeOf, test } from "vitest";
import type { z } from "zod";
import type { AppType } from "../src/app.ts";
import type { ApiErrorBody } from "../src/http.ts";
import type {
	AgentId,
	AgentInput,
	NoteInput,
} from "../src/modules/agents/model.ts";
import {
	errorOf,
	headSeq,
	readEvents,
	startFresh,
	tempDbPath,
} from "./support.ts";

type AgentBody = z.input<typeof AgentInput>;
type McpServersBody = AgentBody["profile"]["mcpServers"];

async function serve(dbPath = tempDbPath()) {
	const skillsDir = join(dirname(dbPath), "skills");
	const server = await startFresh(dbPath, { skillsDir });
	return { server, skillsDir, api: hc<AppType>(server.url.href).api };
}

type Api = Awaited<ReturnType<typeof serve>>["api"];

function writeSkill(folder: string) {
	mkdirSync(folder, { recursive: true });
	writeFileSync(
		join(folder, "SKILL.md"),
		`---\nname: ${basename(folder)}\ndescription: Use when testing.\n---\n`,
	);
}

function plain(name: string, mcpServers: McpServersBody = {}): AgentBody {
	return { name, profile: { systemPrompt: "", skills: [], mcpServers } };
}

async function createAgent(api: Api, json: AgentBody) {
	const response = await api.agents.$post({ json });
	if (response.status !== 201) {
		throw new Error(`create answered ${response.status}`);
	}
	return (await response.json()).agent;
}

async function readAgent(api: Api, agentId: string) {
	const response = await api.agents[":agentId"].$get({ param: { agentId } });
	if (response.status !== 200) {
		throw new Error(`get answered ${response.status}`);
	}
	return (await response.json()).agent;
}

async function addNote(api: Api, agentId: string, json: NoteInput) {
	const response = await api.agents[":agentId"].memory.$post({
		param: { agentId },
		json,
	});
	if (response.status !== 201) {
		throw new Error(`add note answered ${response.status}`);
	}
	return (await response.json()).note;
}

function sendJson(
	url: URL,
	method: "POST" | "PUT",
	path: string,
	body: unknown,
) {
	return fetch(new URL(path, url), {
		method,
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});
}

test("an agent with a system prompt, one skill, and one MCP server reads back as entered after a restart", async () => {
	const dbPath = tempDbPath();
	const first = await serve(dbPath);
	writeSkill(join(first.skillsDir, "tdd"));
	const scout: AgentBody = {
		name: "Scout",
		profile: {
			systemPrompt: "You implement one task in one git worktree.",
			skills: ["tdd"],
			mcpServers: {
				github: {
					type: "stdio",
					command: "npx",
					args: ["-y", "@modelcontextprotocol/server-github"],
					env: { GITHUB_TOKEN: "ghp_example" },
				},
			},
		},
	};

	const created = await createAgent(first.api, scout);
	const expected = { id: created.id, ...scout, memory: [] };
	expect(created).toEqual(expected);
	await first.server.stop();

	const { api } = await serve(dbPath);
	expect(await readAgent(api, created.id)).toEqual(expected);
	expect(await (await api.agents.$get()).json()).toEqual({
		agents: [{ id: created.id, name: "Scout" }],
	});
});

test.each<[string, unknown, string, string, McpServersBody]>([
	[
		"an http server with no url",
		{ linear: { type: "http" } },
		"profile.mcpServers.linear.url",
		"is required for an http server",
		{ linear: { type: "http", url: "https://mcp.linear.app/mcp" } },
	],
	[
		"an http server with an empty url",
		{ linear: { type: "http", url: "" } },
		"profile.mcpServers.linear.url",
		"is required for an http server",
		{ linear: { type: "http", url: "https://mcp.linear.app/mcp" } },
	],
	[
		"an http server with an ftp url",
		{ linear: { type: "http", url: "ftp://mcp.linear.app" } },
		"profile.mcpServers.linear.url",
		"must be an http or https URL",
		{ linear: { type: "http", url: "https://mcp.linear.app/mcp" } },
	],
	[
		"a stdio server with no command",
		{ github: { type: "stdio", args: ["-y"] } },
		"profile.mcpServers.github.command",
		"is required for a stdio server",
		{ github: { command: "npx", args: ["-y"] } },
	],
	[
		"an sse server",
		{ legacy: { type: "sse", url: "https://legacy.example/sse" } },
		"profile.mcpServers.legacy.type",
		"must be stdio or http",
		{ legacy: { type: "http", url: "https://legacy.example/mcp" } },
	],
	[
		"a key the entry does not have",
		{ docs: { type: "http", url: "https://docs.example/mcp", timeout: 5000 } },
		"profile.mcpServers.docs",
		'Unrecognized key: "timeout"',
		{ docs: { type: "http", url: "https://docs.example/mcp" } },
	],
	[
		"a server name with a space",
		{ "has space": { command: "npx" } },
		"profile.mcpServers.has space",
		"is not a server name: use a letter, then letters, digits, - or _",
		{ "has-space": { command: "npx" } },
	],
	[
		"an environment variable name with a dash",
		{ github: { command: "npx", env: { "GITHUB-TOKEN": "ghp_example" } } },
		"profile.mcpServers.github.env.GITHUB-TOKEN",
		"is not an environment variable name",
		{ github: { command: "npx", env: { GITHUB_TOKEN: "ghp_example" } } },
	],
])(
	"the API rejects %s with a message at the bad field and stores nothing",
	async (_, bad, path, message, fixed) => {
		const { server, api } = await serve();

		const rejected = await sendJson(server.url, "POST", "/api/agents", {
			name: "Scout",
			profile: { systemPrompt: "", skills: [], mcpServers: bad },
		});
		expect(rejected.status).toBe(400);
		expect(await errorOf(rejected)).toMatchObject({
			code: "invalid_request",
			issues: [{ path, message }],
		});
		expect(await (await api.agents.$get()).json()).toEqual({ agents: [] });

		const control = await createAgent(api, plain("Scout", fixed));
		expect(
			control.profile.mcpServers,
			"the fixed entry saves and reads back as sent",
		).toEqual(fixed);
	},
);

test("the companion rejects an invalid MCP server entry at the bad field and keeps its profile", async () => {
	const { server, api } = await serve();

	const rejected = await sendJson(server.url, "PUT", "/api/companion", {
		profile: {
			systemPrompt: "",
			skills: [],
			mcpServers: { linear: { type: "http" } },
		},
	});
	expect(rejected.status).toBe(400);
	expect(await errorOf(rejected)).toMatchObject({
		code: "invalid_request",
		issues: [
			{
				path: "profile.mcpServers.linear.url",
				message: "is required for an http server",
			},
		],
	});
	expect(await (await api.companion.$get()).json()).toEqual({
		companion: { profile: { systemPrompt: "", skills: [], mcpServers: {} } },
	});
});

test("a memory note written through the API reads back after a restart", async () => {
	const dbPath = tempDbPath();
	const first = await serve(dbPath);
	const agent = await createAgent(first.api, plain("Scout"));
	const body = "# Conventions\n\nUse pnpm. Keep commits small.";

	const note = await addNote(first.api, agent.id, {
		name: "conventions",
		body,
	});
	expect(note).toMatchObject({ name: "conventions", body });
	await first.server.stop();

	const { api } = await serve(dbPath);
	expect((await readAgent(api, agent.id)).memory).toEqual([note]);
});

test("a memory note can be renamed, rewritten, and deleted", async () => {
	const { api } = await serve();
	const agent = await createAgent(api, plain("Scout"));
	const note = await addNote(api, agent.id, { name: "draft", body: "x" });
	const param = { agentId: agent.id, noteId: note.id };

	const edit = { name: "conventions", body: "Use pnpm." };
	const edited = await api.agents[":agentId"].memory[":noteId"].$put({
		param,
		json: edit,
	});
	expect(edited.status).toBe(200);
	expect((await readAgent(api, agent.id)).memory).toMatchObject([
		{ id: note.id, ...edit },
	]);

	const remove = () =>
		api.agents[":agentId"].memory[":noteId"].$delete({ param });
	expect((await remove()).status).toBe(204);
	expect((await readAgent(api, agent.id)).memory).toEqual([]);
	expect((await remove()).status, "a second delete is a no-op").toBe(204);
});

test("the skills library lists each folder with a SKILL.md, symlinked folders included", async () => {
	const { skillsDir, api } = await serve();
	writeSkill(join(skillsDir, "tdd"));
	const elsewhere = join(dirname(skillsDir), "my-skills", "pr");
	writeSkill(elsewhere);
	symlinkSync(elsewhere, join(skillsDir, "pr"));
	mkdirSync(join(skillsDir, "no-skill-md"));
	writeSkill(join(skillsDir, "Not A Ref"));

	expect(await (await api.skills.$get()).json()).toEqual({
		skills: ["pr", "tdd"],
	});
	const agent = await createAgent(api, {
		name: "Scout",
		profile: { systemPrompt: "", skills: ["tdd", "pr"], mcpServers: {} },
	});
	expect(agent.profile.skills).toEqual(["tdd", "pr"]);
});

test.each([
	[["missing"], "profile.skills.0", "skills/missing has no SKILL.md"],
	[["no-skill-md"], "profile.skills.0", "skills/no-skill-md has no SKILL.md"],
	[["tdd", "tdd"], "profile.skills.1", "is already in this profile"],
])(
	"a profile listing %j is a 400 at the skill and stores nothing",
	async (skills, path, message) => {
		const { skillsDir, api } = await serve();
		writeSkill(join(skillsDir, "tdd"));
		mkdirSync(join(skillsDir, "no-skill-md"));
		const profile = { systemPrompt: "", skills, mcpServers: {} };

		for (const rejected of [
			await api.agents.$post({ json: { name: "Scout", profile } }),
			await api.companion.$put({ json: { profile } }),
		]) {
			expect(rejected.status).toBe(400);
			expect(await errorOf(rejected)).toMatchObject({
				code: "invalid_request",
				issues: [{ path, message }],
			});
		}
		expect(await (await api.agents.$get()).json()).toEqual({ agents: [] });
		expect(await (await api.companion.$get()).json()).toEqual({
			companion: { profile: { systemPrompt: "", skills: [], mcpServers: {} } },
		});
	},
);

test("the companion starts empty, keeps a saved profile across a restart, and logs nothing for an unchanged save", async () => {
	const dbPath = tempDbPath();
	const first = await serve(dbPath);
	expect(await (await first.api.companion.$get()).json()).toEqual({
		companion: { profile: { systemPrompt: "", skills: [], mcpServers: {} } },
	});
	writeSkill(join(first.skillsDir, "pick-playbook"));
	const profile = {
		systemPrompt: "You pick a playbook for each task.",
		skills: ["pick-playbook"],
		mcpServers: {
			"companion-api": { type: "stdio" as const, command: "node" },
		},
	};
	expect((await first.api.companion.$put({ json: { profile } })).status).toBe(
		200,
	);
	await first.server.stop();

	const { server, api } = await serve(dbPath);
	expect(await (await api.companion.$get()).json()).toEqual({
		companion: { profile },
	});
	const head = await headSeq(server.url);
	await api.companion.$put({ json: { profile } });
	expect(await headSeq(server.url), "an unchanged save logs nothing").toBe(
		head,
	);
	await api.companion.$put({
		json: { profile: { ...profile, systemPrompt: "Pick carefully." } },
	});
	expect(await readEvents(server.url, { after: head, count: 1 })).toEqual([
		expect.objectContaining({ type: "companion.changed" }),
	]);
});

test("deleting an agent takes its memory with it, and a second delete is a no-op", async () => {
	const { server, api } = await serve();
	const agent = await createAgent(api, plain("Scout"));
	const note = await addNote(api, agent.id, {
		name: "conventions",
		body: "Use pnpm.",
	});
	const param = { agentId: agent.id };
	const noteParam = { ...param, noteId: note.id };
	const json = { name: "conventions", body: "Use npm." };
	const head = await headSeq(server.url);

	expect((await api.agents[":agentId"].$delete({ param })).status).toBe(204);
	expect((await api.agents[":agentId"].$get({ param })).status).toBe(404);
	const noteAnswers = [
		await api.agents[":agentId"].memory.$post({ param, json }),
		await api.agents[":agentId"].memory[":noteId"].$put({
			param: noteParam,
			json,
		}),
		await api.agents[":agentId"].memory[":noteId"].$delete({
			param: noteParam,
		}),
	];
	expect(noteAnswers.map((answer) => answer.status)).toEqual([404, 404, 404]);
	expect(
		(await api.agents[":agentId"].$delete({ param })).status,
		"a second delete is a no-op",
	).toBe(204);

	expect(await readEvents(server.url, { after: head, count: 1 })).toEqual([
		expect.objectContaining({ type: "agent.changed", agentId: agent.id }),
	]);
	expect(await headSeq(server.url), "only the first delete logged").toBe(
		head + 1,
	);
	expect(await (await api.agents.$get()).json()).toEqual({ agents: [] });
});

test("agent names and an agent's note names are unique ignoring case", async () => {
	const { api } = await serve();
	const scout = await createAgent(api, plain("Scout"));
	const scribe = await createAgent(api, plain("Scribe"));

	const taken = await api.agents.$post({ json: plain("scout") });
	expect(taken.status).toBe(409);
	expect((await errorOf(taken)).message).toContain("Scout");
	const renamed = await api.agents[":agentId"].$put({
		param: { agentId: scribe.id },
		json: plain("SCOUT"),
	});
	expect(renamed.status).toBe(409);
	expect(await (await api.agents.$get()).json()).toEqual({
		agents: [
			{ id: scout.id, name: "Scout" },
			{ id: scribe.id, name: "Scribe" },
		],
	});

	const note = await addNote(api, scout.id, { name: "conventions", body: "" });
	const repeated = await api.agents[":agentId"].memory.$post({
		param: { agentId: scout.id },
		json: { name: "Conventions", body: "Again." },
	});
	expect(repeated.status).toBe(409);
	expect((await readAgent(api, scout.id)).memory).toEqual([note]);
});

test("agent names that differ only in non-ASCII case are taken", async () => {
	const { api } = await serve();
	const echo = await createAgent(api, plain("Écho"));

	const taken = await api.agents.$post({ json: plain("écho") });
	expect(taken.status).toBe(409);
	expect((await errorOf(taken)).message).toContain("Écho");
	expect(await (await api.agents.$get()).json()).toEqual({
		agents: [{ id: echo.id, name: "Écho" }],
	});
});

test("the web client sees branded agent ids and the 400 body", () => {
	type Create = Awaited<ReturnType<Api["agents"]["$post"]>>;
	type BodyAt<S extends number> = Awaited<
		ReturnType<Extract<Create, { status: S }>["json"]>
	>;
	expectTypeOf<BodyAt<201>["agent"]["id"]>().toEqualTypeOf<AgentId>();
	expectTypeOf<BodyAt<400>>().toEqualTypeOf<ApiErrorBody>();
});
