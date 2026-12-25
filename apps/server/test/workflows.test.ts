import { hc } from "hono/client";
import { expect, test } from "vitest";
import type { AppType } from "../src/app.ts";
import { seedWorkflow, Workflow } from "../src/modules/workflows/model.ts";
import { startFresh, tempDbPath } from "./support.ts";

const step = (id: string) => ({
	id,
	name: id,
	staff: "factory",
	instructions: `Do the ${id} work.`,
});

const valid = {
	id: "0b6f2a52-6a1e-4c55-9a2f-3d1c8e7b4a90",
	name: "Plan, then build",
	entry: "plan",
	steps: [step("plan"), step("build")],
	transitions: [
		{ from: "plan", outcome: "done", to: "build" },
		{ from: "build", outcome: "done", to: "done" },
		{ from: "build", outcome: "failed", to: "failed" },
	],
};

/** The message of each issue the workflow breaks, or none for a valid one. */
function broken(workflow: unknown): string[] {
	const parsed = Workflow.safeParse(workflow);
	return parsed.success
		? []
		: parsed.error.issues.map((issue) => issue.message);
}

test("the seed workflow and a small valid workflow pass every workflow rule", () => {
	expect(broken(seedWorkflow)).toEqual([]);
	expect(broken(valid)).toEqual([]);
});

test.each([
	{
		rule: "the entry step exists",
		workflow: { ...valid, entry: "ship" },
		message: "the entry step ship is not a step",
	},
	{
		rule: "a transition starts at a step",
		workflow: {
			...valid,
			transitions: [
				...valid.transitions,
				{ from: "ship", outcome: "done", to: "done" },
			],
		},
		message: "the transition names ship, which is not a step",
	},
	{
		rule: "a transition ends at a step or an end",
		workflow: {
			...valid,
			transitions: [
				...valid.transitions,
				{ from: "plan", outcome: "ship", to: "ship" },
			],
		},
		message: "the transition names ship, which is not a step",
	},
	{
		rule: "every step has an outgoing transition",
		workflow: {
			...valid,
			steps: [...valid.steps, step("test")],
			transitions: [
				...valid.transitions,
				{ from: "plan", outcome: "test", to: "test" },
			],
		},
		message: "the step test has no outgoing transition",
	},
	{
		rule: "every step is reachable from the entry step",
		workflow: {
			...valid,
			steps: [...valid.steps, step("test")],
			transitions: [
				...valid.transitions,
				{ from: "test", outcome: "done", to: "done" },
			],
		},
		message: "the step test cannot be reached from the entry step",
	},
	{
		rule: "a step has one transition for each outcome",
		workflow: {
			...valid,
			transitions: [
				...valid.transitions,
				{ from: "build", outcome: "done", to: "plan" },
			],
		},
		message: "build has two transitions for the outcome done",
	},
	{
		rule: "step ids are unique",
		workflow: { ...valid, steps: [...valid.steps, step("plan")] },
		message: "two steps have the id plan",
	},
	{
		rule: "some path from the entry step ends at done",
		workflow: {
			...valid,
			transitions: [
				{ from: "plan", outcome: "done", to: "build" },
				{ from: "build", outcome: "failed", to: "failed" },
				{ from: "build", outcome: "retry", to: "plan" },
			],
		},
		message: "no path from the entry step ends at done",
	},
])(
	"a workflow that breaks the rule “$rule” is refused",
	({ workflow, message }) => {
		expect(broken(workflow)).toEqual([message]);
	},
);

test("the server stores the seed workflow and reads it back by its id", async () => {
	const server = await startFresh(tempDbPath());
	const api = hc<AppType>(server.url.href).api;
	const listed = await api.workflows.$get();
	expect(listed.status).toBe(200);
	if (listed.status !== 200) return;
	expect((await listed.json()).workflows).toEqual([seedWorkflow]);
	const read = await api.workflows[":workflowId"].$get({
		param: { workflowId: seedWorkflow.id },
	});
	expect(read.status).toBe(200);
	if (read.status !== 200) return;
	expect((await read.json()).workflow).toEqual(seedWorkflow);
	const missing = await api.workflows[":workflowId"].$get({
		param: { workflowId: "0b6f2a52-6a1e-4c55-9a2f-3d1c8e7b4a91" },
	});
	expect(missing.status).toBe(404);
});
