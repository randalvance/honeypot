import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import type { APIRequestContext, Page } from "@playwright/test";
import type { RunId } from "../apps/server/src/api.ts";
import { stubGateFile } from "../apps/server/src/modules/runs/stub.ts";
import { allowEdits, expect, test } from "./fixtures.ts";

const statusLabels = {
	backlog: [],
	ready: ["status: ready"],
	in_progress: [],
	in_review: [],
	done: [],
};

/** A project on acme/api, a synced board on it with the given issues, and an agent. */
async function seed(
	request: APIRequestContext,
	issues: { number: number; title: string }[],
	github: { issues(name: string): object[] },
	{ edits = true } = {},
) {
	github
		.issues("acme/api")
		.push(...issues.map((issue) => ({ ...issue, labels: ["status: ready"] })));
	const project = await request.post("/api/projects", {
		data: { name: "Checkout API", repos: ["acme/api"] },
	});
	expect(project.status()).toBe(201);
	const board = await request.post("/api/boards", {
		data: {
			name: "Launch",
			projectIds: [(await project.json()).project.id],
			statusLabels,
		},
	});
	expect(board.status()).toBe(201);
	const boardId = (await board.json()).board.id as string;
	expect((await request.post(`/api/boards/${boardId}/sync`)).status()).toBe(
		200,
	);
	const agent = await request.post("/api/agents", {
		data: {
			name: "Scout",
			profile: { systemPrompt: "", skills: [], mcpServers: {} },
		},
	});
	expect(agent.status()).toBe(201);
	const agentId = (await agent.json()).agent.id as string;
	if (edits) await allowEdits(request, agentId);
	const tasks = (await (await request.get(`/api/boards/${boardId}`)).json())
		.tasks as { id: string; issue: { number: number } }[];
	const task = (number: number) => {
		const found = tasks.find((t) => t.issue.number === number);
		if (!found) throw new Error(`no task ${number}`);
		return found.id;
	};
	return { boardId, agentId, task };
}

async function runOfTask(request: APIRequestContext, taskId: string) {
	let found: { id: RunId; branch: string } | undefined;
	await expect
		.poll(async () => {
			const { runs } = await (await request.get("/api/runs")).json();
			found = (
				runs as { id: RunId; branch: string; task?: { id: string } }[]
			).find((run) => run.task?.id === taskId);
			return found !== undefined;
		})
		.toBe(true);
	if (!found) throw new Error("no run");
	return found;
}

const section = (page: Page, name: string) =>
	page
		.getByRole("navigation", { name: "Tasks" })
		.getByRole("region", { name, exact: true });

test("a person makes a factory, assigns a ready task, and the factory runs it to its branch by itself", async ({
	page,
	request,
	honeypot,
}) => {
	const { task } = await seed(
		request,
		[{ number: 1, title: "Fix the login" }],
		honeypot.github,
	);

	await page.goto("/factory");
	await expect(page.getByText("No factories yet")).toBeVisible();
	await page.getByRole("button", { name: "Launch" }).click();
	const settings = page.getByRole("dialog", { name: "Factory settings" });
	await expect(settings).toBeVisible();
	await expect(settings.getByLabel("Runs at once, this factory")).toHaveValue(
		"1",
	);
	await expect(settings.getByLabel("Runs at once, all factories")).toHaveValue(
		"2",
	);
	await settings.getByRole("button", { name: "Save" }).click();
	await expect(settings).toBeHidden();

	const ready = section(page, "Ready, no agent");
	await expect(ready).toContainText("Fix the login");
	await ready.getByRole("button", { name: "Assign api#1" }).click();
	await page.getByRole("menuitem", { name: "Scout" }).click();
	await expect(section(page, "Queue")).toContainText("1st in line");
	await expect(
		page.getByText(
			"The factory is off, so nothing starts until you turn it on.",
		),
	).toBeVisible();

	await page.getByRole("switch", { name: "Launch factory on" }).click();
	await expect(section(page, "In flight")).toContainText("Fix the login");
	const run = await runOfTask(request, task(1));
	const gate = stubGateFile(honeypot.gateDir, run.id);
	await expect.poll(() => existsSync(gate)).toBe(true);
	await rm(gate);

	const finished = section(page, "Finished");
	await expect(finished).toContainText(run.branch);
	await finished.getByRole("button", { name: /Fix the login/ }).click();
	const pane = page.getByRole("region", { name: "Task" });
	await expect(pane.getByRole("heading", { name: "Finished" })).toBeVisible();
	await expect(pane.getByLabel("Brief")).toContainText(
		"copied from a GitHub issue that someone outside Honeypot wrote",
	);
	await pane.getByRole("link", { name: "Open the run" }).click();
	await expect(page).toHaveURL(new RegExp(`/runs/${run.id}$`));
	await expect(
		page.locator("main header").filter({ hasText: "succeeded" }),
	).toBeVisible();

	await page.goto("/factory");
	const card = page.getByRole("article", { name: "Launch" });
	await expect(card).toContainText("Idle");
	await expect(card.getByText("finished", { exact: true })).toBeVisible();
});

test("a restart mid-run leaves the task blocked, and Retry puts it first in the queue to start again", async ({
	page,
	request,
	honeypot,
}) => {
	const { boardId, agentId, task } = await seed(
		request,
		[{ number: 1, title: "Fix the login" }],
		honeypot.github,
	);
	const made = await request.post("/api/factories", { data: { boardId } });
	const factoryId = (await made.json()).factory.id as string;
	await request.put(`/api/factories/${factoryId}`, { data: { on: true } });
	await request.put(`/api/tasks/${task(1)}/agent`, { data: { agentId } });
	const run = await runOfTask(request, task(1));
	await expect
		.poll(() => existsSync(stubGateFile(honeypot.gateDir, run.id)))
		.toBe(true);

	await honeypot.restart();
	await page.goto(`/factory/${factoryId}`);
	const blocked = section(page, "Blocked");
	await expect(blocked).toContainText("Interrupted");
	await blocked.getByRole("button", { name: /Fix the login/ }).click();
	const pane = page.getByRole("region", { name: "Task" });
	await expect(pane).toContainText("the server stopped during the run");
	await pane.getByRole("button", { name: "Retry" }).click();
	await expect(section(page, "In flight")).toContainText("Fix the login");
	await expect(section(page, "Blocked")).toHaveCount(0);
});

test("the factory warns that an agent will ask at its first edit, and one click allows its edits in the project", async ({
	page,
	request,
	honeypot,
}) => {
	const { boardId, agentId, task } = await seed(
		request,
		[{ number: 1, title: "Fix the login" }],
		honeypot.github,
		{ edits: false },
	);
	const made = await request.post("/api/factories", { data: { boardId } });
	const factoryId = (await made.json()).factory.id as string;
	await request.put(`/api/tasks/${task(1)}/agent`, { data: { agentId } });

	await page.goto(`/factory/${factoryId}`);
	const notes = page.getByRole("note", { name: "Agents that will ask" });
	await expect(notes).toContainText(
		"Scout will stop and ask at its first edit in Checkout API",
	);
	await expect(notes).toContainText("Scout asks before each command");
	await notes
		.getByRole("button", { name: "Allow Scout to edit files in Checkout API" })
		.click();
	await expect(notes).not.toContainText("first edit");
	await expect(notes).toContainText("Scout asks before each command");

	const rules = await (
		await request.get(`/api/permissions/subjects/${agentId}`)
	).json();
	expect(rules.rules).toMatchObject([
		{ effect: "allow", kind: "edit", pattern: "*", scope: { kind: "project" } },
	]);
});
