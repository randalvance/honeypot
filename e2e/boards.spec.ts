import { existsSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { APIRequestContext, Page } from "@playwright/test";
import type { ChatId } from "../apps/server/src/api.ts";
import { stubChatGateFile } from "../apps/server/src/modules/runs/stub.ts";
import { git, initRepo } from "../apps/server/test/git.ts";
import { expect, test } from "./fixtures.ts";

const hostile =
	'**Steps**\n\n1. Add an item\n\n<img src="x" onerror="window.__xss = 1">\n\n<script>window.__xss = 1</script>\n\n[a link](javascript:window.__xss=1)';

async function seed(request: APIRequestContext) {
	const project = async (name: string, repo: string) => {
		const response = await request.post("/api/projects", {
			data: { name, repos: [repo] },
		});
		expect(response.status()).toBe(201);
		return (await response.json()).project as { id: string };
	};
	const api = await project("Checkout API", "acme/api");
	const web = await project("Storefront", "acme/web");
	const agent = await request.post("/api/agents", {
		data: {
			name: "Scout",
			profile: { systemPrompt: "", skills: [], mcpServers: {} },
		},
	});
	expect(agent.status()).toBe(201);
	return { api, web };
}

const column = (page: Page, name: string) =>
	page.getByRole("region", { name, exact: true });

test("a board syncs GitHub issues into the columns their labels name, read-only, and a person assigns an agent", async ({
	page,
	request,
	honeypot,
}) => {
	await seed(request);
	honeypot.github.issues("acme/api").push(
		{
			number: 1,
			title: "Gift card is not applied",
			body: hostile,
			labels: ["bug", "status: ready"],
			assignees: ["mira"],
		},
		{ number: 2, title: "Epic: faster checkout", labels: ["epic"] },
	);
	honeypot.github
		.issues("acme/web")
		.push({ number: 1, title: "Dark mode flickers" });

	await page.goto("/boards");
	await expect(page.getByText("No boards yet")).toBeVisible();
	await page.getByRole("button", { name: "New board" }).first().click();
	const dialog = page.getByRole("dialog", { name: "New board" });
	await dialog.getByLabel("Name").fill("Launch");
	await dialog.getByLabel(/Checkout API/).check();
	await dialog.getByLabel(/Storefront/).check();
	await expect(
		dialog.getByRole("list", { name: "Labels for Ready" }),
		"a new board starts with the suggested labels",
	).toContainText("status: ready");
	await dialog.getByRole("button", { name: "Create board" }).click();

	await expect(page).toHaveURL(/\/boards\/[^/]+$/);
	await expect(page.getByText("No tickets yet")).toBeVisible();
	await page.getByRole("button", { name: "Sync now" }).first().click();
	await expect(page.getByText("Synced Launch: 3 new")).toBeVisible();

	await expect(column(page, "Ready").getByRole("article")).toHaveCount(1);
	await expect(column(page, "Ready")).toContainText("Gift card is not applied");
	await expect(
		column(page, "Ready").getByText("status: ready, sets the column"),
		"the label that set the column is marked",
	).toBeVisible();
	await expect(column(page, "Backlog").getByRole("article")).toHaveCount(2);
	await expect(page.getByRole("status").getByText("3 tickets")).toBeVisible();
	await expect(
		page.getByRole("note", { name: "Where columns come from" }),
	).toContainText("To move a ticket, change its labels or close it on GitHub");
	await expect(
		page.locator('[draggable="true"]'),
		"no card can be dragged",
	).toHaveCount(0);

	await page.getByRole("button", { name: "Gift card is not applied" }).click();
	await expect(page).toHaveURL(/\/boards\/[^/]+\/tasks\/[^/]+$/);
	const sheet = page.getByRole("dialog", { name: "Gift card is not applied" });
	const honeypotPart = sheet.getByRole("region", { name: "In Honeypot" });
	await expect(honeypotPart).toContainText("Ready");
	await expect(honeypotPart).toContainText('From the label "status: ready".');
	await expect(
		honeypotPart.getByRole("combobox"),
		"the only control is the agent",
	).toHaveCount(1);
	const issue = sheet.getByRole("region", { name: "From GitHub" });
	await expect(
		issue.getByRole("listitem").filter({ hasText: "Add an item" }),
		"the description is rendered as Markdown",
	).toBeVisible();
	await expect(issue.getByText("**Steps**")).toHaveCount(0);
	await expect(issue.getByText("mira")).toBeVisible();
	await expect(
		issue.getByRole("link", { name: "Open issue on GitHub" }),
	).toHaveAttribute("href", /\/acme\/api\/issues\/1$/);
	expect(
		await issue.locator("script, img[onerror], a[href^='javascript:']").count(),
		"the issue's HTML is not rendered as HTML",
	).toBe(0);
	expect(await page.evaluate(() => "__xss" in window)).toBe(false);

	await sheet.getByRole("combobox", { name: "Honeypot agent" }).click();
	await page.getByRole("option", { name: "Scout" }).click();
	await expect(page.getByText("Assigned api#1 to Scout")).toBeVisible();
	await expect(
		sheet
			.getByRole("region", { name: "Activity" })
			.getByRole("listitem")
			.first(),
	).toContainText("You assigned this to Scout");
	await sheet.getByRole("button", { name: "Close" }).click();
	await expect(page).toHaveURL(/\/boards\/[^/]+$/);

	await page.getByRole("button", { name: "Agent", exact: true }).click();
	await page.getByRole("menuitemradio", { name: "Scout" }).click();
	await expect(page.getByText("1 of 3 tickets")).toBeVisible();
	await expect(page.getByRole("article")).toHaveCount(1);
	await page.getByRole("button", { name: "Clear" }).click();

	await page.getByRole("button", { name: "Actions for api#2" }).click();
	await page.getByRole("menuitemradio", { name: "Scout" }).click();
	await expect(page.getByText("Assigned api#2 to Scout")).toBeVisible();

	const before = honeypot.github.requests.length;
	await page.getByRole("button", { name: "Board actions" }).click();
	await page.getByRole("menuitem", { name: "Edit board" }).click();
	const edit = page.getByRole("dialog", { name: "Edit board" });
	await edit.getByLabel("Add a label for In progress").fill("EPIC");
	await edit.getByLabel("Add a label for In progress").press("Enter");
	await edit.getByLabel("Add a label for Done").fill("epic");
	await expect(edit.getByRole("alert")).toContainText(
		"epic already names In progress",
	);
	await edit.getByLabel("Add a label for Done").fill("");
	await edit.getByRole("button", { name: "Save" }).click();
	await expect(
		column(page, "In progress"),
		"saving the labels moves the ticket with no sync",
	).toContainText("Epic: faster checkout");
	expect(honeypot.github.requests.length).toBe(before);

	const [giftCard] = honeypot.github.issues("acme/api");
	if (!giftCard) throw new Error("no issue");
	giftCard.state = "closed";
	await page.getByRole("button", { name: "Sync now" }).click();
	await expect(page.getByText("Synced Launch: 1 changed")).toBeVisible();
	await expect(column(page, "Done")).toContainText("Gift card is not applied");
	await expect(column(page, "Done")).toContainText("Closed on GitHub");
	await expect(
		column(page, "Done"),
		"closing the issue keeps the agent",
	).toContainText("Scout");

	honeypot.github.expireToken(true);
	await page.getByRole("button", { name: "Sync now" }).click();
	const alert = page.getByRole("alert").filter({ hasText: "sign-in expired" });
	await expect(alert).toContainText("gh auth login");
	await expect(page.getByRole("article")).toHaveCount(3);
	honeypot.github.expireToken(false);
	await alert.getByRole("button", { name: "Sync again" }).click();
	await expect(alert).toHaveCount(0);

	await page.getByRole("link", { name: "Boards" }).first().click();
	await expect(page.getByRole("list", { name: "Boards" })).toContainText(
		"Launch",
	);
});

test("a board whose labels match nothing says so, and offers the labels its tickets carry", async ({
	page,
	request,
	honeypot,
}) => {
	const { api } = await seed(request);
	honeypot.github
		.issues("acme/api")
		.push({ number: 1, title: "Uses other labels", labels: ["doing"] });
	const created = await request.post("/api/boards", {
		data: {
			name: "Triage",
			projectIds: [api.id],
			statusLabels: {
				backlog: [],
				ready: ["status: ready"],
				in_progress: [],
				in_review: [],
				done: [],
			},
		},
	});
	const { board } = (await created.json()) as { board: { id: string } };
	await page.goto(`/boards/${board.id}`);
	await page.getByRole("button", { name: "Sync now" }).first().click();
	const help = page.getByRole("note", { name: "No status label matches" });
	await expect(help).toContainText("Every open ticket is in Backlog");
	await help.getByRole("button", { name: "Set status labels" }).click();
	const edit = page.getByRole("dialog", { name: "Edit board" });
	const field = edit.getByLabel("Add a label for In progress");
	await expect(
		edit.locator("datalist option[value='doing']"),
		"the labels on the board's tickets are offered",
	).toHaveCount(1);
	await field.fill("doing");
	await field.press("Enter");
	await edit.getByRole("button", { name: "Save" }).click();
	await expect(column(page, "In progress")).toContainText("Uses other labels");
	await expect(help).toHaveCount(0);
});

test("a board on a local repo says why nothing syncs, and syncs the GitHub repo its origin names once it has one", async ({
	page,
	request,
	honeypot,
}) => {
	const dir = mkdtempSync(join(tmpdir(), "honeypot-e2e-folder-"));
	try {
		const folder = join(realpathSync(dir), "finance-app");
		await initRepo(folder, "main");
		const made = await request.post("/api/projects", {
			data: { name: "Finance", repos: [folder] },
		});
		const { project } = (await made.json()) as { project: { id: string } };
		const created = await request.post("/api/boards", {
			data: {
				name: "Finance",
				projectIds: [project.id],
				statusLabels: {
					backlog: [],
					ready: ["status: ready"],
					in_progress: [],
					in_review: [],
					done: [],
				},
			},
		});
		const { board } = (await created.json()) as { board: { id: string } };
		honeypot.github
			.issues("acme/api")
			.push({ number: 7, title: "Budget totals drift" });

		await page.goto(`/boards/${board.id}`);
		const note = page.getByRole("note", {
			name: "Local repos with no issues to sync",
		});
		await expect(note).toContainText(folder);
		await expect(note).toContainText("It has no origin remote");
		await page.getByRole("button", { name: "Sync now" }).first().click();
		await expect(
			page.getByText("Could not sync Finance"),
			"a sync with nothing to read says so",
		).toBeVisible();
		await expect(note).toBeVisible();

		await git(
			folder,
			"remote",
			"add",
			"origin",
			new URL("acme/api.git", honeypot.github.config.serverUrl).href,
		);
		await page.getByRole("button", { name: "Sync now" }).first().click();
		await expect(page.getByText("Synced Finance: 1 new")).toBeVisible();
		await expect(column(page, "Backlog")).toContainText("Budget totals drift");
		await expect(note).toHaveCount(0);
		await expect(
			page.getByRole("list", { name: "Linked projects" }),
			"the board names the GitHub repo the local project syncs from",
		).toHaveText(/Finance.*issues sync from.*acme\/api/);
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
});

test("an agent in a chat on a linked project lists that project's tickets", async ({
	page,
	request,
	honeypot,
}) => {
	const { api, web } = await seed(request);
	honeypot.github
		.issues("acme/api")
		.push({ number: 7, title: "Refund rounding", labels: ["status: ready"] });
	honeypot.github
		.issues("acme/web")
		.push({ number: 9, title: "Another project's ticket" });
	const created = await request.post("/api/boards", {
		data: {
			name: "Launch",
			projectIds: [api.id, web.id],
			statusLabels: {
				backlog: [],
				ready: ["status: ready"],
				in_progress: [],
				in_review: [],
				done: [],
			},
		},
	});
	const { board } = (await created.json()) as { board: { id: string } };
	expect((await request.post(`/api/boards/${board.id}/sync`)).status()).toBe(
		200,
	);

	await page.goto("/chat");
	await page.getByLabel("Agent").selectOption({ label: "Scout" });
	await page.getByLabel("Project").selectOption({ label: "Checkout API" });
	await page.getByPlaceholder("Message Claude…").fill("tool list_tasks {}");
	await page.getByRole("button", { name: "Submit" }).click();
	await expect(page).toHaveURL(/\/chat\/[^/]+$/);
	const chatId = page.url().split("/").at(-1) as ChatId;
	const gate = stubChatGateFile(honeypot.gateDir, chatId);
	await expect.poll(() => existsSync(gate)).toBe(true);
	await rm(gate);
	await expect(page.locator("main header")).toContainText("Idle");
	await expect(
		page.getByRole("button", { name: "mcp__honeypot__list_tasks" }),
	).toBeVisible();

	const detail = await request.get(`/api/chats/${chatId}`);
	const { messages } = (await detail.json()) as {
		messages: { parts: { kind: string; name?: string; output?: string }[] }[];
	};
	const parts = messages.at(-1)?.parts ?? [];
	const call = parts.findIndex(
		(part) => part.name === "mcp__honeypot__list_tasks",
	);
	const listed = JSON.parse(parts[call + 1]?.output ?? "null") as {
		tasks: unknown[];
	};
	expect(listed.tasks).toEqual([
		expect.objectContaining({
			task: "acme/api#7",
			title: "Refund rounding",
			columns: [{ board: "Launch", status: "ready" }],
		}),
	]);
});
