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
	ready,
	release,
	runOf,
	serve,
	timeout,
	until,
} from "./factory-support.ts";

function reports(api: Api, factoryId: FactoryId, taskId: TaskId) {
	return ok(
		api.factories[":factoryId"].tasks[":taskId"].reports.$get({
			param: { factoryId, taskId },
		}),
	).then((body) => body.reports);
}

async function ended(api: Api, runId: RunId) {
	return until(async () => {
		const { run } = await ok(api.runs[":runId"].$get({ param: { runId } }));
		if (run.state.kind === "running" || run.state.kind === "waiting") {
			throw new Error(`run ${runId} is still ${run.state.kind}`);
		}
		return run;
	});
}

/** Each step of the report as `Step round outcome agent`. */
function steps(report: { steps: readonly unknown[] }): string[] {
	return (
		report.steps as {
			step: { name: string };
			round: number;
			outcome?: string;
			agent: { name: string };
		}[]
	).map((step) =>
		[step.step.name, step.round, step.outcome ?? "-", step.agent.name].join(
			" ",
		),
	);
}

function on(api: Api, factoryId: FactoryId, fixRounds?: number) {
	return ok(
		api.factories[":factoryId"].$put({
			param: { factoryId },
			json: { on: true, ...(fixRounds === undefined ? {} : { fixRounds }) },
		}),
	);
}

test(
	"a task that passed review the first time has a report with its steps, their times and agents, the implementer's summary, the verdict, and its pull request",
	async () => {
		const github = await gitHub([
			ready(
				1,
				"Add a footer",
				[
					'@implement tool report_outcome {"outcome":"done","note":"<b>Added</b> the footer."}',
					'@review tool report_outcome {"outcome":"approved","note":"Looks right."}',
				].join("\n"),
			),
		]);
		const { api, gateDir, server } = await serve(github);
		const { agent, factory, tasks } = await factoryOn(api, server.url);
		await on(api, factory.id);
		await assign(api, tasks(1), agent.id);
		const run = await runOf(api, tasks(1));
		expect(
			await reports(api, factory.id, tasks(1)),
			"a live run has no report yet",
		).toEqual([]);
		await release(gateDir, run.id);
		const done = await ended(api, run.id);
		if (done.state.kind !== "succeeded") throw new Error("not finished");

		const report = await until(async () => {
			const [report, ...more] = await reports(api, factory.id, tasks(1));
			expect(more).toEqual([]);
			expect(report?.outcome).toMatchObject({
				kind: "finished",
				pullRequest: { state: "open" },
			});
			return report;
		});
		expect(report).toMatchObject({
			runId: run.id,
			attempt: 1,
			task: { id: tasks(1), ref: "acme/api#1", title: "Add a footer" },
			factory: { id: factory.id, name: "Launch" },
			branch: run.branch,
			startedAt: run.startedAt,
			endedAt: done.state.at,
			outcome: { head: done.state.head },
			fixRounds: 0,
			questions: [],
			requests: [],
		});
		expect(steps(report)).toEqual([
			"Implement 1 done Scout",
			"Review 1 approved Scout",
		]);
		const [implement, review] = report.steps;
		expect(implement?.startedAt).toBe(run.startedAt);
		expect(implement?.endedAt, "a step ends at its handoff").toBe(
			review?.startedAt,
		);
		expect(review?.endedAt).toBe(done.state.at);
		expect(report.lookBack).toEqual({
			summary: {
				visit: 0,
				stepId: "implement",
				step: "Implement",
				agent: { id: agent.id, name: "Scout" },
				outcome: "done",
				note: "<b>Added</b> the footer.",
			},
			verdicts: [
				{
					visit: 1,
					stepId: "review",
					step: "Review",
					agent: { id: agent.id, name: "Scout" },
					outcome: "approved",
					note: "Looks right.",
				},
			],
		});
	},
	timeout,
);

test(
	"a task that review sent back once reports both rounds of each step, one fix round, and every verdict",
	async () => {
		const github = await gitHub([
			ready(
				1,
				"Add a footer",
				[
					'@implement#1 tool report_outcome {"outcome":"done","note":"First try."}',
					'@implement#2 tool report_outcome {"outcome":"done","note":"Linked it."}',
					'@review#1 tool report_outcome {"outcome":"changes_requested","note":"Link the privacy page."}',
					'@review#2 tool report_outcome {"outcome":"approved","note":"Good now."}',
				].join("\n"),
			),
		]);
		const { api, gateDir, server } = await serve(github);
		const { agent, factory, tasks } = await factoryOn(api, server.url);
		await on(api, factory.id);
		await assign(api, tasks(1), agent.id);
		const run = await runOf(api, tasks(1));
		await release(gateDir, run.id);
		await ended(api, run.id);

		const [report] = await reports(api, factory.id, tasks(1));
		expect(report?.outcome.kind).toBe("finished");
		expect(report && steps(report)).toEqual([
			"Implement 1 done Scout",
			"Review 1 changes_requested Scout",
			"Implement 2 done Scout",
			"Review 2 approved Scout",
		]);
		expect(report?.fixRounds).toBe(1);
		expect(
			report?.lookBack.summary?.note,
			"the summary is the implementer's newest note",
		).toBe("Linked it.");
		expect(
			report?.lookBack.verdicts.map((v) => `${v.outcome}: ${v.note}`),
		).toEqual([
			"changes_requested: Link the privacy page.",
			"approved: Good now.",
		]);
	},
	timeout,
);

test(
	"a task blocked after its fix rounds reports the rounds it used and Honeypot's reason, and not the visit nobody started",
	async () => {
		const github = await gitHub([
			ready(
				1,
				"Never good enough",
				'@review tool report_outcome {"outcome":"changes_requested","note":"Still wrong."}',
			),
		]);
		const { api, gateDir, server } = await serve(github);
		const { agent, factory, tasks } = await factoryOn(api, server.url);
		await on(api, factory.id, 1);
		await assign(api, tasks(1), agent.id);
		const run = await runOf(api, tasks(1));
		await release(gateDir, run.id);
		const blocked = await ended(api, run.id);

		const [report] = await reports(api, factory.id, tasks(1));
		expect(report?.outcome).toEqual({
			kind: "blocked",
			reason: "fix_rounds",
			message:
				"Review sent the work back to Implement 2 times, and this factory allows 1 fix round",
		});
		expect(report?.endedAt).toBe(
			blocked.state.kind === "failed" && blocked.state.at,
		);
		expect(report && steps(report)).toEqual([
			"Implement 1 done Scout",
			"Review 1 changes_requested Scout",
			"Implement 2 done Scout",
			"Review 2 changes_requested Scout",
		]);
		expect(report?.fixRounds).toBe(2);
		expect(report?.lookBack.verdicts.map((v) => v.note)).toEqual([
			"Still wrong.",
			"Still wrong.",
		]);
	},
	timeout,
);

test(
	"a report lists the questions the agent asked with the owner's answer or cancel, and the permission requests with how they were answered",
	async () => {
		const ask = (question: string) =>
			`@implement tool ask_owner ${JSON.stringify({
				question,
				options: [{ label: "Teal", recommended: true }, { label: "Red" }],
				allow_text: false,
			})}`;
		const github = await gitHub([
			ready(
				1,
				"Colour the footer",
				[
					ask("Which colour?"),
					ask("Which shade?"),
					"@implement bash echo checked",
				].join("\n"),
			),
		]);
		const { api, gateDir, server } = await serve(github);
		const { agent, factory, tasks } = await factoryOn(api, server.url);
		await on(api, factory.id);
		await assign(api, tasks(1), agent.id);
		const run = await runOf(api, tasks(1));

		const waiting = async () =>
			until(async () => {
				const { questions } = await ok(
					api.questions.$get({ query: { waiting: "true", runId: run.id } }),
				);
				const [question] = questions;
				if (!question) throw new Error("no question waits");
				return question;
			});
		const colour = await waiting();
		await ok(
			api.questions[":questionId"].answer.$post({
				param: { questionId: colour.id },
				json: { option: "Teal" },
			}),
		);
		const shade = await until(async () => {
			const question = await waiting();
			if (question.id === colour.id) throw new Error("still the first");
			return question;
		});
		await ok(
			api.questions[":questionId"].cancel.$post({
				param: { questionId: shade.id },
			}),
		);
		const request = await until(async () => {
			const { requests } = await ok(
				api.permissions.requests.$get({
					query: { waiting: "true", runId: run.id },
				}),
			);
			const [request] = requests;
			if (!request) throw new Error("no request waits");
			return request;
		});
		await ok(
			api.permissions.requests[":requestId"].answer.$post({
				param: { requestId: request.id },
				json: { decision: "allow" },
			}),
		);
		await release(gateDir, run.id);
		await ended(api, run.id);

		const [report] = await reports(api, factory.id, tasks(1));
		expect(
			report?.questions.map((question) => [question.text, question.state]),
		).toEqual([
			[
				"Which colour?",
				expect.objectContaining({
					kind: "answered",
					answer: { option: "Teal" },
				}),
			],
			["Which shade?", expect.objectContaining({ kind: "cancelled" })],
		]);
		expect(report?.questions[0]?.agentName).toBe("Scout");
		expect(report?.requests).toHaveLength(1);
		expect(report?.requests[0]).toMatchObject({
			tool: "Bash",
			action: { kind: "command", target: "echo checked" },
			state: { kind: "allowed", by: { type: "person" } },
		});
	},
	timeout,
);

test(
	"a task retried after it was blocked has a report for each attempt, newest first, and the first reads as it did",
	async () => {
		const github = await gitHub([
			ready(
				1,
				"Never good enough",
				'@review tool report_outcome {"outcome":"changes_requested","note":"Still wrong."}',
			),
		]);
		const { api, gateDir, server } = await serve(github);
		const { agent, factory, tasks } = await factoryOn(api, server.url);
		await on(api, factory.id, 0);
		await assign(api, tasks(1), agent.id);
		const first = await runOf(api, tasks(1));
		await release(gateDir, first.id);
		await ended(api, first.id);
		const [before] = await reports(api, factory.id, tasks(1));

		await ok(
			api.factories[":factoryId"].tasks[":taskId"].retry.$post({
				param: { factoryId: factory.id, taskId: tasks(1) },
			}),
		);
		const second = await until(async () => {
			const found = (await listRuns(api)).find((r) => r.id !== first.id);
			if (!found) throw new Error("no new run yet");
			return found;
		});
		await release(gateDir, second.id);
		await ended(api, second.id);

		const both = await reports(api, factory.id, tasks(1));
		expect(
			both.map((report) => [report.attempt, report.runId, report.resumedFrom]),
		).toEqual([
			[2, second.id, first.id],
			[1, first.id, undefined],
		]);
		expect(both[1]).toEqual(before);
		expect(both[0] && steps(both[0]), "the retry starts at implement").toEqual([
			"Implement 1 done Scout",
			"Review 1 changes_requested Scout",
		]);
	},
	timeout,
);

test("reports of a task Honeypot does not have are not found", async () => {
	const github = await gitHub([ready(1, "Add a footer")]);
	const { api, server } = await serve(github);
	const { factory } = await factoryOn(api, server.url);
	const response = await api.factories[":factoryId"].tasks[
		":taskId"
	].reports.$get({
		param: {
			factoryId: factory.id,
			taskId: "00000000-0000-4000-8000-000000000000",
		},
	});
	expect(response.status).toBe(404);
});

test(
	"a task whose implementer reported failed is blocked with Honeypot's reason only, and the agent's note stays in the look back",
	async () => {
		const github = await gitHub([
			ready(
				1,
				"Impossible",
				'@implement tool report_outcome {"outcome":"failed","note":"The repo has no footer."}',
			),
		]);
		const { api, gateDir, server } = await serve(github);
		const { agent, factory, tasks } = await factoryOn(api, server.url);
		await on(api, factory.id);
		await assign(api, tasks(1), agent.id);
		const run = await runOf(api, tasks(1));
		await release(gateDir, run.id);
		await ended(api, run.id);

		const [report] = await reports(api, factory.id, tasks(1));
		expect(report?.outcome).toEqual({
			kind: "blocked",
			reason: "agent_failed",
		});
		expect(report?.lookBack.summary).toMatchObject({
			outcome: "failed",
			note: "The repo has no footer.",
		});
	},
	timeout,
);
