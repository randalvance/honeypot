import { existsSync, readFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { APIRequestContext, Page } from "@playwright/test";
import type { ChatId } from "../apps/server/src/api.ts";
import { stubChatGateFile } from "../apps/server/src/modules/runs/stub.ts";
import { expect, test } from "./fixtures.ts";

async function startChat(page: Page, message: string): Promise<ChatId> {
	await page.goto("/chat");
	await expect(page.getByRole("status", { name: "Event stream" })).toHaveText(
		"Live",
	);
	await page.getByPlaceholder("Message Claude…").fill(message);
	await page.getByRole("button", { name: "Submit" }).click();
	await expect(page).toHaveURL(/\/chat\/[^/]+$/);
	return page.url().split("/").at(-1) as ChatId;
}

/** The stub holds each chat turn before its last text until its gate file is deleted. */
async function finishTurn(gateDir: string, chatId: ChatId) {
	const gate = stubChatGateFile(gateDir, chatId);
	await expect.poll(() => existsSync(gate)).toBe(true);
	await rm(gate);
}

async function waitingCount(request: APIRequestContext): Promise<number> {
	const response = await request.get("/api/permissions/requests?waiting=true");
	return (await response.json()).requests.length;
}

function card(page: Page) {
	return page.getByRole("region", { name: /^Request:/ });
}

test("a chat stops to ask before a command, Allow once runs it, and the transcript says who decided", async ({
	page,
	honeypot,
}) => {
	const chatId = await startChat(page, "bash make test");
	const header = page.locator("main header");
	await expect(header).toContainText("Waiting for you");

	const request = card(page);
	await expect(request).toContainText("The companion wants to run a command");
	await expect(request).toContainText("make test");
	await expect(request).toContainText(
		"Asking because Run commands is set to Ask for The companion, and no saved rule covers this.",
	);
	await expect(request).toContainText("Folder limits still apply.");
	await expect(
		page.getByPlaceholder("Answer the request above to carry on…"),
	).toBeDisabled();
	await expect(
		page
			.getByRole("navigation", { name: "Sections" })
			.getByLabel("1 waiting for you"),
	).toBeVisible();
	await expect(request.getByRole("button")).toContainText([
		"Stop task",
		"Deny",
		"Deny with a note…",
		"Always allow…",
		"Allow once",
	]);

	await request.getByRole("button", { name: "Allow once" }).click();
	await finishTurn(honeypot.gateDir, chatId);
	await expect(header).toContainText("Idle");
	await expect(card(page)).toHaveCount(0);
	await expect(page.getByText("Allowed · You")).toBeVisible();
	await expect(
		page.getByText(
			"Allowed without asking · Read project files is set to Allow",
		),
	).toBeVisible();
	await expect(
		page.getByRole("navigation", { name: "Sections" }).getByLabel(/waiting/),
	).toHaveCount(0);
});

test("Deny with a note sends the note to the agent, and a risky command offers no Always allow and no shortcut", async ({
	page,
	honeypot,
}) => {
	const chatId = await startChat(page, "bash make deploy\nbash rm -rf dist");
	const request = card(page);
	await request.getByRole("button", { name: "Deny with a note…" }).click();
	await expect(request).toContainText(
		"The action does not run. The companion reads your note as the result of the call and carries on from it.",
	);
	const send = request.getByRole("button", { name: "Deny and send note" });
	await expect(send).toBeDisabled();
	await request
		.getByLabel("Tell The companion what to do instead")
		.fill("Not on a Friday.");
	await send.click();

	await expect(card(page)).toContainText("rm -rf dist");
	await expect(card(page)).toContainText("Hard to undo");
	await expect(card(page)).toContainText(
		"“Always allow” is not offered, and there is no shortcut.",
	);
	await expect(
		card(page).getByRole("button", { name: "Always allow…" }),
	).toHaveCount(0);
	await page.keyboard.press("ControlOrMeta+Enter");
	await expect(
		card(page).getByRole("button", { name: "Allow once" }),
		"the shortcut does not allow a risky action",
	).toBeVisible();
	await expect(
		page.getByText("Denied · You").first(),
		"the transcript says who denied the first call",
	).toBeVisible();

	await card(page).getByRole("button", { name: "Stop task" }).click();
	await expect(page.locator("main header")).toContainText("Idle");
	await expect(card(page)).toHaveCount(0);
	expect(existsSync(stubChatGateFile(honeypot.gateDir, chatId))).toBe(false);
});

test("Always allow shows the exact rule, wants a tick for a broad one, and the rule shows on the companion's permissions", async ({
	page,
	honeypot,
}) => {
	const chatId = await startChat(page, "bash make test unit\nbash make lint");
	const request = card(page);
	await request.getByRole("button", { name: "Always allow…" }).click();
	await expect(
		request.getByRole("radio", {
			name: /Any command that starts with make test/,
		}),
		"it opens on the narrow rule, not the broad one",
	).toBeChecked();
	const preview = request.getByTestId("rule-preview");
	await expect(preview).toHaveText(
		"The companion may run commands matching make test * in this chat only without asking.",
	);

	await request.getByRole("radio", { name: /Any make command/ }).check();
	await request.getByRole("radio", { name: "Everywhere" }).check();
	await expect(preview).toHaveText(
		"The companion may run commands matching make * everywhere without asking.",
	);
	const save = request.getByRole("button", { name: "Save rule and allow" });
	await expect(save, "a broad rule needs its tick").toBeDisabled();
	await request.getByRole("checkbox").check();
	await save.click();

	await finishTurn(honeypot.gateDir, chatId);
	await expect(page.locator("main header")).toContainText("Idle");
	await expect(
		page.getByText("Allowed without asking · Your rule make *"),
		"the second command ran on the new rule",
	).toBeVisible();

	await page.goto("/agents/companion");
	const permissions = page.getByTestId("agent-permissions");
	const rules = permissions.getByRole("list", { name: "Saved rules" });
	await expect(rules).toContainText(
		"The companion may run commands matching make * everywhere without asking.",
	);
	await expect(permissions).toContainText("Use the network");
	await expect(permissions).toContainText("Deny · fixed");
	await expect(
		permissions.getByRole("group", { name: "Use the network" }),
		"the network level cannot be changed",
	).toHaveCount(0);

	await rules.getByRole("button", { name: "Remove the rule make *" }).click();
	await expect(permissions.getByRole("status")).toContainText(
		"Rule removed. The companion will ask again for make *.",
	);
	await permissions.getByRole("button", { name: "Undo" }).click();
	await expect(rules).toContainText("make *");

	await permissions
		.getByRole("group", { name: "Run commands" })
		.getByText("Deny", { exact: true })
		.click();
	await expect(permissions).toContainText(
		"No effect while Run commands is set to Deny. Deny wins.",
	);
});

test("the Inbox lists a request nobody is watching, holds an Allow for five seconds with Undo, and the history shows the answer", async ({
	page,
	request,
	honeypot,
}) => {
	const created = await request.post("/api/chats", {
		data: { message: "bash make test" },
	});
	expect(created.status()).toBe(201);
	const chatId = (await created.json()).chat.id as ChatId;
	await expect.poll(() => waitingCount(request)).toBe(1);

	await page.goto("/inbox");
	const waiting = page.getByRole("list", { name: "Waiting requests" });
	await expect(waiting.getByRole("listitem")).toHaveCount(1);
	await expect(card(page)).toContainText("make test");
	await expect(
		card(page).getByRole("link", { name: "Chat: bash make test" }),
	).toHaveAttribute("href", `/chat/${chatId}`);

	await card(page).getByRole("button", { name: "Allow once" }).click();
	await expect(card(page).getByRole("status")).toContainText("Allowing once");
	await card(page).getByRole("button", { name: "Undo" }).click();
	expect(await waitingCount(request), "an undone Allow was never sent").toBe(1);
	await expect(
		card(page).getByRole("button", { name: "Allow once" }),
	).toBeVisible();

	const log = join(
		honeypot.workspaceDir,
		"chats",
		`chat-${chatId}`,
		"scratch",
		"stub-commands.log",
	);
	await card(page).getByRole("button", { name: "Allow once" }).click();
	await page.waitForTimeout(2000);
	expect(existsSync(log), "nothing runs while the Allow can be undone").toBe(
		false,
	);
	await expect.poll(() => waitingCount(request), { timeout: 10_000 }).toBe(0);
	await expect(page.getByText("Nothing is waiting for you.")).toBeVisible();
	await finishTurn(honeypot.gateDir, chatId);
	expect(readFileSync(log, "utf8")).toBe("make test\n");

	await page.getByRole("link", { name: "Permission history" }).click();
	const decisions = page.getByRole("list", { name: "Decisions" });
	await expect(decisions.getByRole("listitem").first()).toContainText(
		"Bash · make test",
	);
	await expect(decisions.getByRole("listitem").first()).toContainText("You");
	await page.getByLabel("Who decided").selectOption("auto");
	await expect(decisions.getByRole("listitem")).toHaveCount(1);
	await expect(decisions).toContainText("no one was asked");
});

test("a request answered in another window says so, and a request still asks after the server restarts", async ({
	page,
	request,
	honeypot,
}) => {
	const chatId = await startChat(page, "bash make test\nbash make lint");
	await expect(card(page)).toContainText("make test");
	const [first] = (
		await (await request.get("/api/permissions/requests?waiting=true")).json()
	).requests;

	// Another window answers while this one's answer is on its way.
	await page.route("**/api/permissions/requests/*/answer", async (route) => {
		const elsewhere = await request.post(
			`/api/permissions/requests/${first.id}/answer`,
			{ data: { decision: "deny" } },
		);
		expect(elsewhere.status()).toBe(200);
		await route.continue();
	});
	await card(page).getByRole("button", { name: "Allow once" }).click();
	await expect(
		page.getByRole("status").filter({ hasText: "Answered in another window" }),
	).toHaveText("Answered in another window. The first answer stands.");
	await page.unroute("**/api/permissions/requests/*/answer");

	await expect.poll(() => waitingCount(request)).toBe(1);
	await honeypot.restart();
	await page.reload();
	await expect(page.locator("main header")).toContainText("Waiting for you");
	await expect(card(page)).toContainText("make lint");
	await card(page).getByRole("button", { name: "Allow once" }).click();
	await finishTurn(honeypot.gateDir, chatId);
	await expect(page.locator("main header")).toContainText("Idle");
	await expect(page.getByText("ran make lint (1 time)")).toHaveCount(0);
	const detail = await (await request.get(`/api/chats/${chatId}`)).json();
	const outputs = detail.messages
		.flatMap(
			(message: { parts: { kind: string; output?: string }[] }) =>
				message.parts,
		)
		.flatMap((part: { kind: string; output?: string }) =>
			part.kind === "tool_result" ? [part.output] : [],
		);
	expect(outputs.at(-1)).toBe("ran make lint (1 time)");
	expect(outputs.join("\n")).not.toContain("ran make test");
});
