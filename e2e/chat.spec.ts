import { existsSync } from "node:fs";
import { rm } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";
import type { ChatId, RunId } from "../apps/server/src/api.ts";
import {
	stubChatGateFile,
	stubGateFile,
} from "../apps/server/src/modules/runs/stub.ts";
import { allowEdits, expect, test } from "./fixtures.ts";

test("multi-turn chat streams live parts, persists across reload, and stops cleanly", async ({
	page,
	honeypot,
}) => {
	await page.goto("/chat");
	await expect(page.getByRole("status", { name: "Event stream" })).toHaveText(
		"Live",
	);

	const composer = page.getByPlaceholder("Message Claude…");
	await composer.fill("Inspect the workspace");
	await page.getByRole("button", { name: "Submit" }).click();

	await expect(page).toHaveURL(/\/chat\/[^/]+$/);
	const chatId = page.url().split("/").at(-1) as ChatId;
	const gate = stubChatGateFile(honeypot.gateDir, chatId);
	await expect.poll(() => existsSync(gate)).toBe(true);

	const threadHeader = page.locator("main header");
	await expect(threadHeader).toContainText("Running");
	const reasoningTrigger = page.getByRole("button", { name: /Thought/i });
	await expect(reasoningTrigger).toBeVisible();
	await reasoningTrigger.click();
	await expect(
		page.getByText("Planning response for: Inspect the workspace"),
	).toBeVisible();
	await expect(page.getByRole("button", { name: /Read/i })).toBeVisible();

	await rm(gate);
	await expect(page.getByText("Echo: Inspect the workspace")).toBeVisible();
	await expect(threadHeader).toContainText("Idle");

	await composer.fill("Follow up question");
	await page.getByRole("button", { name: "Submit" }).click();
	await expect.poll(() => existsSync(gate)).toBe(true);
	await rm(gate);

	const resumedReply = `Resumed (stub-session-${chatId}): Follow up question`;
	await expect(page.getByText(resumedReply)).toBeVisible();
	await expect(threadHeader).toContainText("Idle");

	await page.reload();
	await expect(page.getByText("Inspect the workspace").first()).toBeVisible();
	await expect(page.getByText("Echo: Inspect the workspace")).toBeVisible();
	await expect(page.getByText("Follow up question").first()).toBeVisible();
	await expect(page.getByText(resumedReply)).toBeVisible();

	await composer.fill("Hold this turn");
	await page.getByRole("button", { name: "Submit" }).click();
	await expect.poll(() => existsSync(gate)).toBe(true);
	await expect(threadHeader).toContainText("Running");

	await page.getByRole("button", { name: "Stop" }).click();
	await expect(threadHeader).toContainText("Idle");
	await expect(page.getByText("Stopped", { exact: true })).toBeVisible();
});

test("a run started by hand streams its live transcript, and cancels when held", async ({
	page,
	request,
	honeypot,
}) => {
	const projectResponse = await request.post("/api/projects", {
		data: { name: "Checkout", repos: ["acme/api"] },
	});
	expect(projectResponse.status()).toBe(201);
	const agentResponse = await request.post("/api/agents", {
		data: {
			name: "Scout",
			profile: { systemPrompt: "", skills: [], mcpServers: {} },
		},
	});
	expect(agentResponse.status()).toBe(201);
	await allowEdits(request, (await agentResponse.json()).agent.id);

	await page.goto("/runs");
	await expect(page.getByRole("status", { name: "Event stream" })).toHaveText(
		"Live",
	);

	// The transcript's first read answers before the run's first part exists and arrives after that part's event.
	await page.route("**/api/runs/*/parts", async (route) => {
		const response = await route.fetch();
		await delay(500);
		await route.fulfill({ response });
	});
	await page.getByLabel("Brief").fill("add a line to the README");
	await page.getByRole("button", { name: "Start run" }).click();

	await expect(page).toHaveURL(/\/runs\/[^/]+$/);
	const firstRunId = page.url().split("/").at(-1) as RunId;
	const firstGate = stubGateFile(honeypot.gateDir, firstRunId);
	await expect.poll(() => existsSync(firstGate)).toBe(true);

	const runHeader = page.locator("main header");
	await expect(runHeader).toContainText("running");
	await expect(page.getByRole("button", { name: /Edit/i })).toBeVisible();

	let partsRequestsAfterLive = 0;
	page.on("request", (req) => {
		if (req.url().endsWith(`/api/runs/${firstRunId}/parts`)) {
			partsRequestsAfterLive += 1;
		}
	});

	await rm(firstGate);
	await expect(runHeader).toContainText("succeeded");
	await expect(
		page.getByText("Updated README.md with: add a line to the README"),
	).toBeVisible();
	expect(
		partsRequestsAfterLive,
		"live run.part appends to cache without refetching the full transcript",
	).toBe(0);

	await page.getByLabel("Brief").fill("hold for cancel");
	await page.getByRole("button", { name: "Start run" }).click();

	await expect(page).not.toHaveURL(new RegExp(`/runs/${firstRunId}$`));
	await expect(page).toHaveURL(/\/runs\/[^/]+$/);
	const secondRunId = page.url().split("/").at(-1) as RunId;
	const secondGate = stubGateFile(honeypot.gateDir, secondRunId);
	await expect.poll(() => existsSync(secondGate)).toBe(true);

	await page.getByRole("button", { name: "Cancel run" }).click();
	await expect(runHeader).toContainText("failed");
	await expect(runHeader).toContainText("cancelled");
});
