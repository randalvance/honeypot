import { existsSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { hc } from "hono/client";
import { onTestFinished, vi } from "vitest";
import type { AppType } from "../src/app.ts";
import type { AgentId } from "../src/modules/agents/model.ts";
import type {
	BoardId,
	StatusLabels,
	TaskId,
} from "../src/modules/boards/model.ts";
import type { FactoryId } from "../src/modules/factories/model.ts";
import type { RunId } from "../src/modules/runs/model.ts";
import { stubGateFile } from "../src/modules/runs/stub.ts";
import {
	type GitHubStub,
	type StubIssue,
	startGitHubStub,
} from "./github-stub.ts";
import { allowEdits, startFresh, tempDbPath } from "./support.ts";

export const timeout = 30_000;

export const statusLabels: StatusLabels = {
	backlog: [],
	ready: ["status: ready"],
	in_progress: ["status: in progress"],
	in_review: [],
	done: [],
};

export const ready = (number: number, title: string, body = ""): StubIssue => ({
	number,
	title,
	body,
	labels: ["status: ready"],
});

export async function gitHub(
	issues: StubIssue[],
	more: Record<string, StubIssue[]> = {},
) {
	const github = await startGitHubStub({
		"acme/api": { defaultBranch: "main", issues },
		...Object.fromEntries(
			Object.entries(more).map(([name, list]) => [
				name,
				{ defaultBranch: "main", issues: list },
			]),
		),
	});
	onTestFinished(() => github.close());
	return github;
}

/** Every run holds before it ends until its gate file is deleted, so a test decides when each run finishes. */
export async function serve(
	github: GitHubStub,
	dbPath = tempDbPath(),
	syncEveryMs?: number,
) {
	const gateDir = join(dirname(dbPath), "gate");
	mkdirSync(gateDir, { recursive: true });
	const server = await startFresh(dbPath, {
		github: github.config,
		runtime: { kind: "stub", gateDir },
		...(syncEveryMs === undefined ? {} : { syncEveryMs }),
	});
	return { server, dbPath, gateDir, api: hc<AppType>(server.url.href).api };
}

export type Api = Awaited<ReturnType<typeof serve>>["api"];

export type Success<R> = R extends { status: infer S; json(): Promise<infer T> }
	? S extends 200 | 201
		? T
		: never
	: never;

export async function ok<
	R extends { status: number; json(): Promise<unknown> },
>(response: Promise<R>, status = 200): Promise<Success<R>> {
	const answered = await response;
	if (answered.status !== status) {
		throw new Error(
			`expected ${status}, got ${answered.status}: ${JSON.stringify(await answered.json())}`,
		);
	}
	return (await answered.json()) as Success<R>;
}

/** A project on `acme/api`, a board on it, a synced task for each issue, an agent that may edit, and the board's factory, off. */
export async function factoryOn(api: Api, url: URL, repos = ["acme/api"]) {
	const { project } = await ok(
		api.projects.$post({ json: { name: "API", repos } }),
		201,
	);
	const { board } = await ok(
		api.boards.$post({
			json: { name: "Launch", projectIds: [project.id], statusLabels },
		}),
		201,
	);
	await ok(api.boards[":boardId"].sync.$post({ param: { boardId: board.id } }));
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
	const { factory } = await ok(
		api.factories.$post({ json: { boardId: board.id } }),
		201,
	);
	return {
		project,
		board,
		agent,
		factory,
		tasks: await tasksOf(api, board.id),
	};
}

export async function tasksOf(api: Api, boardId: BoardId) {
	const { tasks } = await ok(
		api.boards[":boardId"].$get({ param: { boardId } }),
	);
	const byNumber = new Map(tasks.map((task) => [task.issue.number, task.id]));
	return (number: number): TaskId => {
		const id = byNumber.get(number);
		if (!id) throw new Error(`no task for issue ${number}`);
		return id;
	};
}

export function assign(api: Api, taskId: TaskId, agentId: AgentId | null) {
	return ok(
		api.tasks[":taskId"].agent.$put({ param: { taskId }, json: { agentId } }),
	);
}

export function setFactory(
	api: Api,
	factoryId: FactoryId,
	json: { on?: boolean; runLimit?: number },
) {
	return ok(api.factories[":factoryId"].$put({ param: { factoryId }, json }));
}

export async function readFactory(api: Api, factoryId: FactoryId) {
	return (await ok(api.factories[":factoryId"].$get({ param: { factoryId } })))
		.factory;
}

export async function listRuns(api: Api) {
	return (await ok(api.runs.$get())).runs;
}

/** Each task's factory state, in the order the factory lists them. */
export async function states(api: Api, factoryId: FactoryId) {
	const factory = await readFactory(api, factoryId);
	return factory.tasks.map(
		(entry) => `#${entry.task.issue.number} ${entry.state}`,
	);
}

export function until<T>(check: () => Promise<T>): Promise<T> {
	return vi.waitFor(check, { timeout: 10_000, interval: 20 });
}

/** Lets a held run end once it reached its gate. */
export async function release(gateDir: string, runId: RunId) {
	const gate = stubGateFile(gateDir, runId);
	await until(async () => {
		if (!existsSync(gate)) throw new Error("the run has not reached its gate");
	});
	rmSync(gate);
}

export async function runOf(api: Api, taskId: TaskId) {
	return until(async () => {
		const run = (await listRuns(api)).find((r) => r.task?.id === taskId);
		if (!run) throw new Error(`no run for ${taskId} yet`);
		return run;
	});
}
