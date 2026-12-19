import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, realpathSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hc } from "hono/client";
import { expect, expectTypeOf, onTestFinished, test, vi } from "vitest";
import type { AppType } from "../src/app.ts";
import type { ApiErrorBody } from "../src/http.ts";
import type { RunId, RunState } from "../src/modules/runs/model.ts";
import type { RuntimeConfig } from "../src/modules/runs/runtime.ts";
import { stubGateFile } from "../src/modules/runs/stub.ts";
import { git, initRepo } from "./git.ts";
import {
	type GitHubStub,
	type StubRepo,
	startGitHubStub,
} from "./github-stub.ts";
import {
	allowEdits,
	errorOf,
	headSeq,
	readEvents,
	startFresh,
	tempDbPath,
} from "./support.ts";

const repos = {
	"acme/api": { defaultBranch: "main" },
	"acme/web": { defaultBranch: "trunk" },
	"acme/locked": { defaultBranch: "main", unclonable: true },
} satisfies Record<string, StubRepo>;

const timeout = 20_000;

async function gitHub() {
	const github = await startGitHubStub(repos);
	onTestFinished(() => github.close());
	return github;
}

async function serve({
	dbPath = tempDbPath(),
	github,
	gated = false,
}: {
	dbPath?: string;
	github?: GitHubStub;
	gated?: boolean;
} = {}) {
	const stub = github ?? (await gitHub());
	const gateDir = join(dirname(dbPath), "gate");
	mkdirSync(gateDir, { recursive: true });
	const runtime: RuntimeConfig = gated
		? { kind: "stub", gateDir }
		: { kind: "stub" };
	const server = await startFresh(dbPath, { github: stub.config, runtime });
	return {
		dbPath,
		github: stub,
		gateDir,
		server,
		api: hc<AppType>(server.url.href).api,
	};
}

type Api = Awaited<ReturnType<typeof serve>>["api"];

async function setUp(api: Api) {
	const project = await api.projects.$post({
		json: { name: "Checkout", repos: ["acme/api", "acme/locked"] },
	});
	const agent = await api.agents.$post({
		json: {
			name: "Scout",
			profile: { systemPrompt: "", skills: [], mcpServers: {} },
		},
	});
	if (project.status !== 201 || agent.status !== 201) {
		throw new Error(`set up answered ${project.status} and ${agent.status}`);
	}
	const created = (await agent.json()).agent;
	// These tests are about runs. `permissions.test.ts` covers a run that asks.
	const level = await api.permissions.subjects[":subject"].levels.$put({
		param: { subject: created.id },
		json: { key: "edit", level: "allow" },
	});
	if (level.status !== 200) throw new Error(`level answered ${level.status}`);
	return { project: (await project.json()).project, agent: created };
}

type RunInput = Parameters<Api["runs"]["$post"]>[0]["json"];

async function startRun(api: Api, json: RunInput) {
	const response = await api.runs.$post({ json });
	if (response.status !== 201) {
		throw new Error(`start answered ${response.status}`);
	}
	return (await response.json()).run;
}

async function readRun(api: Api, runId: string) {
	const response = await api.runs[":runId"].$get({ param: { runId } });
	if (response.status !== 200) {
		throw new Error(`get answered ${response.status}`);
	}
	return (await response.json()).run;
}

function settled(api: Api, runId: string) {
	return vi.waitFor(
		async () => {
			const run = await readRun(api, runId);
			if (run.state.kind === "running") throw new Error("still running");
			return run;
		},
		{ timeout: 10_000, interval: 20 },
	);
}

function origin(github: GitHubStub, name: string): string {
	return fileURLToPath(new URL(`${name}.git`, github.config.serverUrl));
}

test(
	"a run commits the agent's edit on its own branch in its own worktree, and leaves the origin alone",
	async () => {
		const { server, api, github } = await serve();
		const { project, agent } = await setUp(api);
		const seed = await git(origin(github, "acme/api"), "rev-parse", "main");
		const before = await headSeq(server.url);

		const started = await startRun(api, {
			projectId: project.id,
			agentId: agent.id,
			repo: "acme/api",
			brief: "add a line to the README",
		});
		expect(started).toMatchObject({
			projectId: project.id,
			repo: { owner: "acme", name: "api", defaultBranch: "main" },
			agent: { id: agent.id, name: "Scout" },
			brief: "add a line to the README",
			branch: `honeypot/run-${started.id}`,
			state: { kind: "running" },
		});

		const run = await settled(api, started.id);
		const { worktree } = run;
		expect(run.state).toEqual({
			kind: "succeeded",
			head: await git(worktree, "rev-parse", "HEAD"),
			at: expect.any(String),
		});
		expect(await git(worktree, "symbolic-ref", "HEAD")).toBe(
			`refs/heads/${run.branch}`,
		);
		expect(
			await git(worktree, "rev-list", "--count", `${seed}..HEAD`),
			"one commit on top of the default branch",
		).toBe("1");
		expect(await git(worktree, "diff", "--name-only", seed, "HEAD")).toBe(
			"README.md",
		);
		expect(await git(worktree, "show", "HEAD:README.md")).toBe(
			"# acme/api\nadd a line to the README",
		);
		expect(
			await git(worktree, "log", "-1", "--format=%an <%ae>%n%cn <%ce>"),
			"the agent authored and committed it",
		).toBe(
			`Scout <${agent.id}@agents.honeypot.invalid>\nScout <${agent.id}@agents.honeypot.invalid>`,
		);
		expect(
			await git(
				worktree,
				"log",
				"-1",
				"--format=%s%n%(trailers:key=Honeypot-Run,valueonly)",
			),
		).toBe(`add a line to the README\n${run.id}`);
		expect(await git(worktree, "status", "--porcelain")).toBe("");

		expect(await git(origin(github, "acme/api"), "rev-parse", "main")).toBe(
			seed,
		);
		expect(
			await git(origin(github, "acme/api"), "branch", "--list", "honeypot/*"),
			"nothing was pushed",
		).toBe("");
		const events = await readEvents(server.url, { after: before, count: 5 });
		expect(events).toEqual([
			expect.objectContaining({ type: "run.changed", runId: run.id }),
			expect.objectContaining({
				type: "run.part",
				runId: run.id,
				part: {
					kind: "tool_call",
					callId: `stub-${run.id}`,
					name: "Edit",
					input: {
						file_path: "README.md",
						brief: "add a line to the README",
					},
				},
			}),
			expect.objectContaining({
				type: "run.part",
				runId: run.id,
				part: {
					kind: "tool_result",
					callId: `stub-${run.id}`,
					output: "Updated README.md",
					isError: false,
				},
			}),
			expect.objectContaining({
				type: "run.part",
				runId: run.id,
				part: {
					kind: "text",
					text: "Updated README.md with: add a line to the README",
				},
			}),
			expect.objectContaining({ type: "run.changed", runId: run.id }),
		]);
		expect(
			await headSeq(server.url),
			"start, three transcript parts, and end",
		).toBe(before + 5);

		const partsResponse = await api.runs[":runId"].parts.$get({
			param: { runId: run.id },
		});
		expect(partsResponse.status).toBe(200);
		if (partsResponse.status !== 200) throw new Error("expected 200");
		const { parts } = await partsResponse.json();
		expect(parts.map((entry) => entry.part)).toEqual([
			{
				kind: "tool_call",
				callId: `stub-${run.id}`,
				name: "Edit",
				input: {
					file_path: "README.md",
					brief: "add a line to the README",
				},
			},
			{
				kind: "tool_result",
				callId: `stub-${run.id}`,
				output: "Updated README.md",
				isError: false,
			},
			{
				kind: "text",
				text: "Updated README.md with: add a line to the README",
			},
		]);

		const listResponse = await api.runs.$get();
		expect(listResponse.status).toBe(200);
		if (listResponse.status !== 200) throw new Error("expected 200");
		expect((await listResponse.json()).runs).toEqual([run]);
	},
	timeout,
);

test(
	"a run on a folder's repo starts from its last commit, leaves out its uncommitted changes, and leaves the folder alone",
	async () => {
		const { api, dbPath, server } = await serve();
		const folder = join(dirname(dbPath), "folders", "ledger");
		await initRepo(folder, "trunk");
		const seed = await git(folder, "rev-parse", "HEAD");
		await writeFile(join(folder, "README.md"), "# ledger\nhalf-done edit\n");
		await writeFile(join(folder, "draft.txt"), "not committed\n");
		const status = await git(folder, "status", "--porcelain");
		const path = realpathSync(folder);
		const project = await api.projects.$post({
			json: { name: "Ledger", repos: [folder] },
		});
		const agent = await api.agents.$post({
			json: {
				name: "Scout",
				profile: { systemPrompt: "", skills: [], mcpServers: {} },
			},
		});
		if (project.status !== 201 || agent.status !== 201) {
			throw new Error(`set up answered ${project.status} and ${agent.status}`);
		}
		const ids = {
			projectId: (await project.json()).project.id,
			agentId: (await agent.json()).agent.id,
		};
		await allowEdits(server.url, ids.agentId);

		const started = await startRun(api, {
			...ids,
			repo: path,
			brief: "add a line to the README",
		});
		expect(started.repo).toEqual({
			kind: "local",
			path,
			name: "ledger",
			defaultBranch: "trunk",
		});
		const run = await settled(api, started.id);

		expect(run.state.kind).toBe("succeeded");
		expect(await git(run.worktree, "rev-parse", "HEAD^")).toBe(seed);
		expect(
			await git(run.worktree, "show", "HEAD:README.md"),
			"the edit lands on the committed README, not the half-done one",
		).toBe("# ledger\nadd a line to the README");
		expect(existsSync(join(run.worktree, "draft.txt"))).toBe(false);

		expect(await git(folder, "rev-parse", "HEAD")).toBe(seed);
		expect(await git(folder, "status", "--porcelain")).toBe(status);
		expect(
			await git(folder, "branch", "--list", "honeypot/*"),
			"nothing was pushed to the folder",
		).toBe("");
	},
	timeout,
);

test(
	"two runs on one repo at the same time each change only their own worktree and branch",
	async () => {
		const { api, github, gateDir } = await serve({ gated: true });
		const { project, agent } = await setUp(api);
		const seed = await git(origin(github, "acme/api"), "rev-parse", "main");
		const run = (brief: string) =>
			startRun(api, {
				projectId: project.id,
				agentId: agent.id,
				repo: "acme/api",
				brief,
			});

		const [alpha, beta] = await Promise.all([
			run("add the line alpha"),
			run("add the line beta"),
		]);
		await vi.waitFor(
			async () => {
				for (const held of [alpha, beta]) {
					expect(
						(await readRun(api, held.id)).state,
						`"${held.brief}" is still running`,
					).toEqual({ kind: "running" });
					expect(
						existsSync(stubGateFile(gateDir, held.id)),
						`"${held.brief}" is held after its edit`,
					).toBe(true);
				}
			},
			{ timeout: 10_000, interval: 20 },
		);
		for (const [held, line] of [
			[alpha, "add the line alpha"],
			[beta, "add the line beta"],
		] as const) {
			expect(await readFile(join(held.worktree, "README.md"), "utf8")).toBe(
				`# acme/api\n${line}\n`,
			);
			expect(await git(held.worktree, "status", "--porcelain")).toBe(
				" M README.md",
			);
		}

		await rm(stubGateFile(gateDir, alpha.id));
		const alphaDone = await settled(api, alpha.id);
		expect((await readRun(api, beta.id)).state.kind, "beta is still held").toBe(
			"running",
		);
		await rm(stubGateFile(gateDir, beta.id));
		const betaDone = await settled(api, beta.id);

		const heads = [];
		for (const [done, line] of [
			[alphaDone, "add the line alpha"],
			[betaDone, "add the line beta"],
		] as const) {
			if (done.state.kind !== "succeeded") {
				throw new Error(`run ${done.id} ended ${done.state.kind}`);
			}
			const { head } = done.state;
			heads.push(head);
			expect(await git(done.worktree, "rev-parse", `${head}^`)).toBe(seed);
			expect(await git(done.worktree, "diff", "--name-only", seed, head)).toBe(
				"README.md",
			);
			expect(await git(done.worktree, "show", `${head}:README.md`)).toBe(
				`# acme/api\n${line}`,
			);
			expect(await git(done.worktree, "status", "--porcelain")).toBe("");
		}
		expect(heads[0]).not.toBe(heads[1]);
		expect(await git(origin(github, "acme/api"), "rev-parse", "main")).toBe(
			seed,
		);
		expect(
			await git(origin(github, "acme/api"), "branch", "--list", "honeypot/*"),
		).toBe("");
	},
	timeout,
);

test(
	"a run the server stopped reads as interrupted after a restart, with its edit kept uncommitted",
	async () => {
		const dbPath = tempDbPath();
		const github = await gitHub();
		const first = await serve({ dbPath, github, gated: true });
		const { project, agent } = await setUp(first.api);
		const seed = await git(origin(github, "acme/api"), "rev-parse", "main");
		const run = await startRun(first.api, {
			projectId: project.id,
			agentId: agent.id,
			repo: "acme/api",
			brief: "add the line gamma",
		});
		await vi.waitFor(
			() => expect(existsSync(stubGateFile(first.gateDir, run.id))).toBe(true),
			{ timeout: 10_000, interval: 20 },
		);
		const before = await headSeq(first.server.url);

		await first.server.stop();
		const second = await serve({ dbPath, github, gated: true });

		expect((await readRun(second.api, run.id)).state).toEqual({
			kind: "failed",
			reason: "interrupted",
			message: "the server stopped during the run",
			at: expect.any(String),
		});
		expect(
			await readEvents(second.server.url, { after: before, count: 2 }),
		).toEqual([
			expect.objectContaining({ type: "server.started" }),
			expect.objectContaining({ type: "run.changed", runId: run.id }),
		]);
		expect(await headSeq(second.server.url)).toBe(before + 2);
		expect(await readFile(join(run.worktree, "README.md"), "utf8")).toBe(
			"# acme/api\nadd the line gamma\n",
		);
		expect(await git(run.worktree, "status", "--porcelain")).toBe(
			" M README.md",
		);
		expect(
			await git(run.worktree, "rev-list", "--count", `${seed}..HEAD`),
		).toBe("0");
	},
	timeout,
);

test(
	"a repo that will not clone fails the run as workspace_failed and adds no worktree",
	async () => {
		const { api } = await serve();
		const { project, agent } = await setUp(api);

		const started = await startRun(api, {
			projectId: project.id,
			agentId: agent.id,
			repo: "acme/locked",
			brief: "add a line to the README",
		});
		const run = await settled(api, started.id);

		expect(run.state).toEqual({
			kind: "failed",
			reason: "workspace_failed",
			message: expect.stringContaining("acme/locked"),
			at: expect.any(String),
		});
		expect(existsSync(run.worktree)).toBe(false);
	},
	timeout,
);

test(
	"an agent that fails fails the run as agent_failed, commits nothing, and keeps its edit in the worktree",
	async () => {
		const { api, github } = await serve();
		const { project, agent } = await setUp(api);
		const seed = await git(origin(github, "acme/api"), "rev-parse", "main");

		const started = await startRun(api, {
			projectId: project.id,
			agentId: agent.id,
			repo: "acme/api",
			brief: "fail: the README is read-only",
		});
		const run = await settled(api, started.id);

		expect(run.state).toEqual({
			kind: "failed",
			reason: "agent_failed",
			message: "the README is read-only",
			at: expect.any(String),
		});
		expect(
			await git(run.worktree, "rev-list", "--count", `${seed}..HEAD`),
		).toBe("0");
		expect(await git(run.worktree, "status", "--porcelain")).toBe(
			" M README.md",
		);
		expect(await readFile(join(run.worktree, "README.md"), "utf8")).toBe(
			"# acme/api\nfail: the README is read-only\n",
		);
	},
	timeout,
);

type Ids = { projectId: string; agentId: string };

test.each<[string, (ids: Ids) => unknown, number, string | undefined]>([
	[
		"an unknown project",
		(ids) => ({ ...valid(ids), projectId: randomUUID() }),
		404,
		undefined,
	],
	[
		"an unknown agent",
		(ids) => ({ ...valid(ids), agentId: randomUUID() }),
		404,
		undefined,
	],
	[
		"a repo the project does not have",
		(ids) => ({ ...valid(ids), repo: "acme/web" }),
		404,
		undefined,
	],
	["a blank brief", (ids) => ({ ...valid(ids), brief: "  \n " }), 400, "brief"],
	[
		"a field runs do not take",
		(ids) => ({ ...valid(ids), branch: "main" }),
		400,
		"",
	],
])(
	"the API rejects a run with %s and starts nothing",
	async (_, body, status, issuePath) => {
		const { dbPath, server, api } = await serve();
		const { project, agent } = await setUp(api);
		const before = await headSeq(server.url);

		const rejected = await fetch(new URL("/api/runs", server.url), {
			method: "POST",
			headers: { "content-type": "application/json" },
			body: JSON.stringify(body({ projectId: project.id, agentId: agent.id })),
		});

		expect(rejected.status).toBe(status);
		const error = await errorOf(rejected);
		if (issuePath === undefined) {
			expect(error.code).toBe("not_found");
		} else {
			expect(error).toMatchObject({
				code: "invalid_request",
				issues: [expect.objectContaining({ path: issuePath })],
			});
		}
		expect(await headSeq(server.url), "nothing was written").toBe(before);
		expect(existsSync(join(dirname(dbPath), "workspace", "worktrees"))).toBe(
			false,
		);
	},
	timeout,
);

function valid(ids: Ids) {
	return { ...ids, repo: "acme/api", brief: "add a line to the README" };
}

test("a relative workspace dir resolves against the server's working directory", async () => {
	const dbPath = tempDbPath();
	const previous = process.cwd();
	process.chdir(dirname(dbPath));
	onTestFinished(() => process.chdir(previous));
	const github = await gitHub();
	const server = await startFresh(dbPath, {
		github: github.config,
		runtime: { kind: "stub" },
		workspaceDir: "run-workspace",
	});
	const api = hc<AppType>(server.url.href).api;
	const ids = await setUp(api);
	const run = await startRun(
		api,
		valid({
			projectId: ids.project.id,
			agentId: ids.agent.id,
		}),
	);
	const ended = await settled(api, run.id);
	expect(ended.state.kind, "the run survives a relative workspace dir").toBe(
		"succeeded",
	);
	expect(run.worktree, "the path resolves under the configured dir").toBe(
		join(process.cwd(), "run-workspace", "worktrees", `run-${run.id}`),
	);
});

test("reading a run that does not exist is not_found", async () => {
	const { api } = await serve();
	const response = await api.runs[":runId"].$get({
		param: { runId: randomUUID() },
	});
	expect(response.status).toBe(404);
	expect((await errorOf(response)).code).toBe("not_found");
});

test(
	"run transcript parts survive a server restart and list orders runs newest first",
	async () => {
		const dbPath = tempDbPath();
		const github = await gitHub();
		const first = await serve({ dbPath, github });
		const { project, agent } = await setUp(first.api);

		const firstRun = await startRun(first.api, {
			projectId: project.id,
			agentId: agent.id,
			repo: "acme/api",
			brief: "first edit",
		});
		await settled(first.api, firstRun.id);

		const secondRun = await startRun(first.api, {
			projectId: project.id,
			agentId: agent.id,
			repo: "acme/api",
			brief: "second edit",
		});
		await settled(first.api, secondRun.id);

		await first.server.stop();
		const restarted = await serve({ dbPath, github });

		const listRes = await restarted.api.runs.$get();
		expect(listRes.status).toBe(200);
		if (listRes.status !== 200) throw new Error("expected 200");
		expect((await listRes.json()).runs.map((r) => r.id)).toEqual([
			secondRun.id,
			firstRun.id,
		]);

		const partsRes = await restarted.api.runs[":runId"].parts.$get({
			param: { runId: firstRun.id },
		});
		expect(partsRes.status).toBe(200);
		if (partsRes.status !== 200) throw new Error("expected 200");
		expect(
			(await partsRes.json()).parts.map((entry) => entry.part.kind),
		).toEqual(["tool_call", "tool_result", "text"]);
	},
	timeout,
);

test(
	"cancelling a held run marks it cancelled, preserves pre-cancel parts, and rejects a second cancel",
	async () => {
		const { api, github, gateDir } = await serve({ gated: true });
		const { project, agent } = await setUp(api);
		const seed = await git(origin(github, "acme/api"), "rev-parse", "main");

		const run = await startRun(api, {
			projectId: project.id,
			agentId: agent.id,
			repo: "acme/api",
			brief: "held for cancel",
		});
		await vi.waitFor(
			() => expect(existsSync(stubGateFile(gateDir, run.id))).toBe(true),
			{ timeout: 10_000, interval: 20 },
		);

		const cancelRes = await api.runs[":runId"].cancel.$post({
			param: { runId: run.id },
		});
		expect(cancelRes.status).toBe(200);
		if (cancelRes.status !== 200) throw new Error("expected 200");
		const cancelled = (await cancelRes.json()).run;
		expect(cancelled.state).toEqual({
			kind: "failed",
			reason: "cancelled",
			message: "cancelled by user",
			at: expect.any(String),
		});

		const partsRes = await api.runs[":runId"].parts.$get({
			param: { runId: run.id },
		});
		expect(partsRes.status).toBe(200);
		if (partsRes.status !== 200) throw new Error("expected 200");
		expect(
			(await partsRes.json()).parts.map((entry) => entry.part.kind),
			"pre-gate tool parts are persisted and final text is not emitted",
		).toEqual(["tool_call", "tool_result"]);
		expect(
			await git(run.worktree, "rev-list", "--count", `${seed}..HEAD`),
			"a cancelled run commits nothing",
		).toBe("0");

		const secondCancel = await api.runs[":runId"].cancel.$post({
			param: { runId: run.id },
		});
		expect(secondCancel.status).toBe(409);
		expect((await errorOf(secondCancel)).code).toBe("conflict");

		const missingCancel = await api.runs[":runId"].cancel.$post({
			param: { runId: randomUUID() },
		});
		expect(missingCancel.status).toBe(404);
		expect((await errorOf(missingCancel)).code).toBe("not_found");
	},
	timeout,
);

test("the web client sees branded run ids and the run state union", () => {
	type Start = Awaited<ReturnType<Api["runs"]["$post"]>>;
	type StartAt<S extends number> = Awaited<
		ReturnType<Extract<Start, { status: S }>["json"]>
	>;
	type Read = Awaited<ReturnType<Api["runs"][":runId"]["$get"]>>;
	type ReadAt<S extends number> = Awaited<
		ReturnType<Extract<Read, { status: S }>["json"]>
	>;
	expectTypeOf<StartAt<201>["run"]["id"]>().toEqualTypeOf<RunId>();
	expectTypeOf<StartAt<201>["run"]["state"]>().toEqualTypeOf<RunState>();
	expectTypeOf<ReadAt<200>["run"]["state"]>().toEqualTypeOf<RunState>();
	expectTypeOf<StartAt<400>>().toEqualTypeOf<ApiErrorBody>();
	expectTypeOf<ReadAt<404>>().toEqualTypeOf<ApiErrorBody>();
});
