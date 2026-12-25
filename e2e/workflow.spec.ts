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

async function newAgent(request: APIRequestContext, name: string) {
	const agent = await request.post("/api/agents", {
		data: { name, profile: { systemPrompt: "", skills: [], mcpServers: {} } },
	});
	expect(agent.status()).toBe(201);
	const agentId = (await agent.json()).agent.id as string;
	await allowEdits(request, agentId);
	return agentId;
}

/** A project on acme/api, a synced board with one ready issue, an agent that may edit, and the board's factory, off. */
async function seed(
	request: APIRequestContext,
	github: { issues(name: string): object[] },
	issue: { title: string; body: string },
) {
	github
		.issues("acme/api")
		.push({ number: 1, ...issue, labels: ["status: ready"] });
	const project = await request.post("/api/projects", {
		data: { name: "Checkout API", repos: ["acme/api"] },
	});
	const board = await request.post("/api/boards", {
		data: {
			name: "Launch",
			projectIds: [(await project.json()).project.id],
			statusLabels,
		},
	});
	const boardId = (await board.json()).board.id as string;
	expect((await request.post(`/api/boards/${boardId}/sync`)).status()).toBe(
		200,
	);
	const agentId = await newAgent(request, "Scout");
	const factory = await request.post("/api/factories", { data: { boardId } });
	expect(factory.status()).toBe(201);
	const factoryId = (await factory.json()).factory.id as string;
	const { tasks } = await (await request.get(`/api/boards/${boardId}`)).json();
	return { factoryId, agentId, taskId: tasks[0].id as string };
}

async function assign(
	request: APIRequestContext,
	taskId: string,
	agentId: string,
) {
	const response = await request.put(`/api/tasks/${taskId}/agent`, {
		data: { agentId },
	});
	expect(response.status()).toBe(200);
}

async function releaseFirstStep(
	request: APIRequestContext,
	gateDir: string,
	taskId: string,
) {
	let runId: RunId | undefined;
	await expect
		.poll(async () => {
			const { runs } = await (await request.get("/api/runs")).json();
			runId = (runs as { id: RunId; task?: { id: string } }[]).find(
				(run) => run.task?.id === taskId,
			)?.id;
			return runId !== undefined;
		})
		.toBe(true);
	const gate = stubGateFile(gateDir, runId as RunId);
	await expect.poll(() => existsSync(gate)).toBe(true);
	await rm(gate);
}

const section = (page: Page, name: string) =>
	page
		.getByRole("navigation", { name: "Tasks" })
		.getByRole("region", { name, exact: true });

test("a task's step track follows implement and review, a review sends it back once, and the task shows each step's transcript and report", async ({
	page,
	request,
	honeypot,
}) => {
	const { factoryId, agentId, taskId } = await seed(request, honeypot.github, {
		title: "Add a footer",
		body: '@review#1 tool report_outcome {"outcome":"changes_requested","note":"Link the footer to the privacy page."}',
	});
	await request.put(`/api/factories/${factoryId}`, { data: { on: true } });
	await page.goto(`/factory/${factoryId}`);
	await assign(request, taskId, agentId);

	const inFlight = section(page, "In flight");
	await expect(
		inFlight.getByRole("img", { name: "Step: Implement, in progress" }),
	).toBeVisible();
	await releaseFirstStep(request, honeypot.gateDir, taskId);

	const finished = section(page, "Finished");
	await expect(
		finished.getByRole("img", { name: "Step: Finished · approved" }),
	).toBeVisible();
	await finished.getByRole("button", { name: /Add a footer/ }).click();
	const pane = page.getByRole("region", { name: "Task" });
	await expect(
		pane.getByRole("heading", { name: "Finished · Scout approved it" }),
	).toBeVisible();
	const review = pane.getByRole("region", { name: "Step 2: Review" });
	await expect(review).toContainText(
		"Reported changes requested and handed off to Implement.",
	);
	await expect(review).toContainText("Link the footer to the privacy page.");
	await expect(
		pane.getByRole("region", { name: "Step 3: Implement, round 2" }),
	).toContainText("Reported done and handed off to Review.");
	await expect(
		pane.getByRole("region", { name: "Step 4: Review, round 2" }),
	).toContainText("Reported approved. The run finished.");

	await page.getByRole("link", { name: "Overview" }).click();
	const tasks = page.getByRole("region", { name: "Tasks" });
	await expect(tasks).toContainText("Scout · Finished · approved");
	await expect(
		page.getByRole("region", { name: "Factory ledger" }),
	).toContainText(
		"Scout reported acme/api#1 Add a footer changes requested in Review, and handed it to Implement.",
	);

	await page.getByRole("link", { name: "Workflows" }).click();
	const workflow = page.getByRole("region", { name: "Implement, then review" });
	await expect(
		workflow.getByRole("list", { name: "Review outcomes" }),
	).toContainText("changes requested → Implement");
});

test("the owner picks the review agent and the fix rounds in settings, and a task that runs out of fix rounds is blocked with the reason until Retry", async ({
	page,
	request,
	honeypot,
}) => {
	const { factoryId, agentId, taskId } = await seed(request, honeypot.github, {
		title: "Never good enough",
		body: '@review tool report_outcome {"outcome":"changes_requested","note":"Still wrong."}',
	});
	await newAgent(request, "Critic");

	await page.goto(`/factory/${factoryId}/settings`);
	const settings = page.getByRole("dialog", { name: "Factory settings" });
	const steps = settings.getByRole("table");
	await expect(steps.getByRole("row", { name: /^Implement/ })).toContainText(
		"The task's assigned agent",
	);
	await settings.getByLabel("Agent for Review").selectOption("Critic");
	await settings.getByLabel("Fix rounds before Blocked").fill("0");
	await settings.getByRole("switch").first().click();
	await settings.getByRole("button", { name: "Save" }).click();
	await expect(settings).toBeHidden();

	await assign(request, taskId, agentId);
	await releaseFirstStep(request, honeypot.gateDir, taskId);
	const blocked = section(page, "Blocked");
	await expect(blocked).toContainText("Out of fix rounds");
	await expect(
		blocked.getByRole("img", {
			name: "Step: Implement, out of fix rounds, blocked",
		}),
	).toBeVisible();
	await blocked.getByRole("button", { name: /Never good enough/ }).click();
	const pane = page.getByRole("region", { name: "Task" });
	await expect(
		pane.getByRole("heading", { name: "Blocked · Out of fix rounds" }),
	).toBeVisible();
	await expect(pane).toContainText(
		"Review sent the work back to Implement once, and this factory allows 0 fix rounds",
	);
	await expect(
		pane.getByRole("region", { name: "Step 2: Review" }),
	).toContainText("Critic");
	await expect(
		pane.getByRole("region", { name: "Step 3: Implement, round 2" }),
	).toContainText("Not started: the task ran out of fix rounds.");

	await pane.getByRole("button", { name: "Retry" }).click();
	await expect(
		section(page, "In flight").getByRole("img", {
			name: "Step: Implement, in progress",
		}),
	).toBeVisible();
});
