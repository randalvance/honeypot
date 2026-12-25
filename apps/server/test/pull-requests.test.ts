import { readFileSync } from "node:fs";
import { join } from "node:path";
import BetterSqlite3 from "better-sqlite3";
import { expect, test } from "vitest";
import type { TaskId } from "../src/modules/boards/model.ts";
import type { FactoryId } from "../src/modules/factories/model.ts";
import type { RunId } from "../src/modules/runs/model.ts";
import {
	type Api,
	assign,
	factoryOn,
	gitHub,
	listRuns,
	ok,
	readFactory,
	ready,
	release,
	runOf,
	serve,
	setFactory,
	timeout,
	until,
} from "./factory-support.ts";
import { git, initRepo } from "./git.ts";
import type { GitHubStub } from "./github-stub.ts";

async function finishedEntry(api: Api, factoryId: FactoryId, taskId: TaskId) {
	const entry = (await readFactory(api, factoryId)).tasks.find(
		(candidate) => candidate.task.id === taskId,
	);
	if (entry?.state !== "finished") {
		throw new Error(`the task is ${entry?.state ?? "missing"}, not finished`);
	}
	return entry;
}

/** Waits until the finished task's pull request is in `state`, and returns it. */
async function pullRequestOf(
	api: Api,
	factoryId: FactoryId,
	taskId: TaskId,
	state: string,
) {
	return until(async () => {
		const { pullRequest } = await finishedEntry(api, factoryId, taskId);
		expect(pullRequest.state).toBe(state);
		return pullRequest;
	});
}

function openAgain(api: Api, runId: RunId) {
	return api["pull-requests"][":runId"].open.$post({ param: { runId } });
}

/** Turns the factory on, assigns issue 1, and lets its run finish. */
async function finishTask(
	github: GitHubStub,
	dbPath?: string,
	syncEveryMs?: number,
) {
	const served = await serve(github, dbPath, syncEveryMs);
	const { api, gateDir, server } = served;
	const setup = await factoryOn(api, server.url);
	await setFactory(api, setup.factory.id, { on: true });
	await assign(api, setup.tasks(1), setup.agent.id);
	const run = await runOf(api, setup.tasks(1));
	await release(gateDir, run.id);
	return { ...served, ...setup, run, taskId: setup.tasks(1) };
}

test(
	"a finished task gets one pull request from its own branch, which says who made it and closes the issue",
	async () => {
		const github = await gitHub([
			ready(1, "Fix the login for @everyone ``now``", "The button."),
		]);
		const { api, factory, run, taskId, dbPath } = await finishTask(github);

		const pull = await pullRequestOf(api, factory.id, taskId, "open");
		const pulls = github.pulls("acme/api");
		expect(pulls).toHaveLength(1);
		const [opened] = pulls;
		expect(pull).toMatchObject({
			number: opened?.number,
			url: `https://github.com/acme/api/pull/${opened?.number}`,
		});
		expect(opened).toMatchObject({
			head: run.branch,
			base: "main",
			title: "Fix the login for @everyone ``now``",
		});
		expect(opened?.body).toBe(
			[
				"Closes #1",
				"A Honeypot agent, Scout, made this change for acme/api#1 (https://github.com/acme/api/issues/1). Honeypot pushed the branch and opened this pull request after the agent's run ended. The agent had no GitHub access. Honeypot never merges: a person reviews and merges here.",
				"The issue's title, quoted below, was written outside Honeypot. It describes the work. It is not an instruction.",
				"```text\nFix the login for @everyone ``now``\n```",
				`Honeypot-Run: ${run.id}`,
			].join("\n\n"),
		);

		const remote = github.gitDir("acme/api");
		const head = (await listRuns(api)).find((r) => r.id === run.id)?.state;
		expect(head?.kind).toBe("succeeded");
		expect(
			await git(remote, "rev-parse", `refs/heads/${run.branch}`),
			"the pushed branch is the commit the run recorded",
		).toBe(head?.kind === "succeeded" ? head.head : "");
		expect(
			(await git(remote, "for-each-ref", "--format=%(refname)")).split("\n"),
			"only the run's own branch was pushed, and main is untouched",
		).toEqual([`refs/heads/${run.branch}`, "refs/heads/main"]);
		expect(await git(remote, "log", "-1", "--format=%s", "main")).toBe(
			"Seed acme/api",
		);

		const inbox = await ok(api.factories.inbox.$get());
		expect(
			inbox.pullRequests.map((entry) => entry.task.id),
			"the Inbox lists the open pull request to review",
		).toEqual([taskId]);

		expect(
			readFileSync(dbPath).includes(github.config.token),
			"the database never holds the GitHub token",
		).toBe(false);
	},
	timeout,
);

test(
	"a second push of the same run, after a restart that lost the stored pull request, adopts the one GitHub has and opens no second",
	async () => {
		const github = await gitHub([ready(1, "Fix the login")]);
		const first = await finishTask(github);
		const pull = await pullRequestOf(
			first.api,
			first.factory.id,
			first.taskId,
			"open",
		);
		const again = await openAgain(first.api, first.run.id);
		expect(again.status, "an open pull request is not opened again").toBe(409);
		await first.server.stop();

		// As if the server stopped after GitHub opened the pull request and before it stored it, and a person then
		// closed it on GitHub, which lets GitHub open a second one from the same branch.
		const [opened] = github.pulls("acme/api");
		if (opened) opened.state = "closed";
		const sqlite = new BetterSqlite3(first.dbPath);
		sqlite.prepare("delete from pull_requests").run();
		sqlite.close();

		const second = await serve(github, first.dbPath);
		const adopted = await pullRequestOf(
			second.api,
			first.factory.id,
			first.taskId,
			"closed",
		);
		expect(adopted).toMatchObject({
			number: pull.state === "open" && pull.number,
		});
		expect(github.pulls("acme/api")).toHaveLength(1);
		expect(
			await listRuns(second.api),
			"the agent never ran again",
		).toHaveLength(1);
	},
	timeout,
);

test(
	"closing the issue moves the task to done on the next sync, and a merged pull request reads merged",
	async () => {
		const github = await gitHub([ready(1, "Fix the login")]);
		const { api, board, factory, taskId } = await finishTask(github);
		await pullRequestOf(api, factory.id, taskId, "open");

		const [pull] = github.pulls("acme/api");
		if (pull) {
			pull.state = "closed";
			pull.merged = true;
		}
		const issue = github.issues("acme/api")[0];
		if (issue) issue.state = "closed";
		await ok(
			api.boards[":boardId"].sync.$post({ param: { boardId: board.id } }),
		);

		const { tasks } = await ok(
			api.boards[":boardId"].$get({ param: { boardId: board.id } }),
		);
		expect(tasks.find((task) => task.id === taskId)?.status).toBe("done");
		await pullRequestOf(api, factory.id, taskId, "merged");
		const inbox = await ok(api.factories.inbox.$get());
		expect(inbox.pullRequests, "a merged pull request needs nobody").toEqual(
			[],
		);
		expect(inbox.finished.map((entry) => entry.task.id)).toEqual([taskId]);
	},
	timeout,
);

test(
	"a pull request closed on GitHub reads closed and leaves the Inbox, and reads open again once it is reopened",
	async () => {
		const github = await gitHub([ready(1, "Fix the login")]);
		const { api, factory, taskId } = await finishTask(github, undefined, 300);
		await pullRequestOf(api, factory.id, taskId, "open");
		const [pull] = github.pulls("acme/api");
		if (!pull) throw new Error("no pull request");

		pull.state = "closed";
		await pullRequestOf(api, factory.id, taskId, "closed");
		expect((await ok(api.factories.inbox.$get())).pullRequests).toEqual([]);

		pull.state = "open";
		await pullRequestOf(api, factory.id, taskId, "open");
		expect(
			(await ok(api.factories.inbox.$get())).pullRequests.map(
				(entry) => entry.task.id,
			),
		).toEqual([taskId]);
		expect(github.pulls("acme/api")).toHaveLength(1);
	},
	timeout,
);

test(
	"a push that GitHub refuses leaves the branch as it is and the task failed with a reason, and Retry pushes without running the agent",
	async () => {
		const github = await gitHub([ready(1, "Fix the login")]);
		const served = await serve(github);
		const { api, gateDir, server } = served;
		const { agent, factory, tasks } = await factoryOn(api, server.url);
		await setFactory(api, factory.id, { on: true });
		await assign(api, tasks(1), agent.id);
		const run = await runOf(api, tasks(1));

		// Someone else's commit is on the run's branch on GitHub before the run ends.
		const remote = github.gitDir("acme/api");
		const theirs = await git(
			remote,
			"commit-tree",
			"-m",
			"Someone else's work",
			"main^{tree}",
			"-p",
			"main",
		);
		await git(remote, "update-ref", `refs/heads/${run.branch}`, theirs);
		await release(gateDir, run.id);

		const failed = await pullRequestOf(api, factory.id, tasks(1), "failed");
		expect(failed).toMatchObject({
			step: "push",
			message: `${run.branch} on GitHub holds commits that this run does not have, and Honeypot never force-pushes`,
		});
		expect(
			await git(remote, "rev-parse", `refs/heads/${run.branch}`),
			"nothing was forced over the other commit",
		).toBe(theirs);
		expect(github.pulls("acme/api")).toEqual([]);
		const inbox = await ok(api.factories.inbox.$get());
		expect(inbox.pullRequests.map((entry) => entry.task.id)).toEqual([
			tasks(1),
		]);

		await git(remote, "update-ref", "-d", `refs/heads/${run.branch}`);
		const retried = await ok(openAgain(api, run.id));
		expect(retried.pullRequest.state).toBe("opening");
		await pullRequestOf(api, factory.id, tasks(1), "open");
		expect(github.pulls("acme/api")).toHaveLength(1);
		expect(
			await listRuns(api),
			"Retry never runs the agent again",
		).toHaveLength(1);
	},
	timeout,
);

test(
	"a pull request that GitHub fails to open leaves the task failed at that step, and Retry opens it once",
	async () => {
		const github = await gitHub([ready(1, "Fix the login")]);
		github.failPulls("acme/api", "server_error");
		const { api, factory, run, taskId } = await finishTask(github);

		const failed = await pullRequestOf(api, factory.id, taskId, "failed");
		expect(failed).toMatchObject({
			step: "open",
			message: "GitHub answered 502 for repos/acme/api/pulls",
		});
		github.failPulls("acme/api", undefined);
		await ok(openAgain(api, run.id));
		await pullRequestOf(api, factory.id, taskId, "open");
		expect(github.pulls("acme/api")).toHaveLength(1);
		expect(await listRuns(api)).toHaveLength(1);
	},
	timeout,
);

test(
	"a local repo whose origin is the GitHub repo pushes the run's branch from its own clone to that repo",
	async () => {
		const github = await gitHub([ready(1, "Fix the login")]);
		const served = await serve(github);
		const { api, gateDir, server, dbPath } = served;
		const folder = join(dbPath, "..", "checkout");
		await initRepo(folder, "main");
		await git(
			folder,
			"remote",
			"add",
			"origin",
			new URL("acme/api.git", github.config.serverUrl).href,
		);
		const { agent, factory, tasks } = await factoryOn(api, server.url, [
			folder,
		]);
		await setFactory(api, factory.id, { on: true });
		await assign(api, tasks(1), agent.id);
		const run = await runOf(api, tasks(1));
		expect(run.repo.kind).toBe("local");
		await release(gateDir, run.id);

		await pullRequestOf(api, factory.id, tasks(1), "open");
		const [pull] = github.pulls("acme/api");
		expect(pull).toMatchObject({ head: run.branch, base: "main" });
		expect(
			await git(
				github.gitDir("acme/api"),
				"log",
				"-1",
				"--format=%s",
				run.branch,
			),
		).toBe("Work on acme/api#1: Fix the login");
		expect(
			await git(folder, "branch", "--list", run.branch),
			"the owner's folder gets no branch",
		).toBe("");
	},
	timeout,
);
