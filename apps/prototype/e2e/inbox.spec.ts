import { expect, type Page, test } from "@playwright/test";

import { THEME_STORAGE_KEY } from "../../../libs/ui/src/themes/registry.ts";

// What the request cards and the Inbox row do when you use them. They are app
// components, so they are tested here, on the mock items, in every theme.
test.beforeEach(async ({ page }, testInfo) => {
	const theme = testInfo.project.metadata.theme as string;
	await page.addInitScript(([key, id]) => localStorage.setItem(key, id), [
		THEME_STORAGE_KEY,
		theme,
	] as const);
});

const open = async (page: Page, hash: string) => {
	await page.goto(`/${hash}`);
	await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
};

/** The card for a request, by its title. */
const card = (page: Page, title: string | RegExp) =>
	page.locator('[data-slot="request-card"]').filter({ hasText: title });

test.describe("Question", () => {
	test("picking never sends; unpicking and typing sends your own words", async ({
		page,
	}) => {
		await open(page, "#/t/t-orders-latency");
		const q = card(page, "Who should restore the dropped index on orders?");
		const send = q.getByRole("button", { name: "Send" });
		await expect(send).toBeDisabled();

		const coder = q.getByRole("radio", { name: /Send it to Coder now/ });
		await coder.click();
		await expect(send).toBeEnabled();
		await expect(q).toHaveAttribute("data-state", "open");

		// Clicking a picked option again clears it.
		await coder.click();
		await expect(send).toBeDisabled();
		await q.getByRole("textbox").fill("Neither. Revert the migration.");
		await send.click();
		await expect(q.getByText("Neither. Revert the migration.")).toBeVisible();
		await expect(q.getByRole("button", { name: "Undo" })).toBeVisible();
	});

	test("several questions count up, send together, and a failed send keeps the answers", async ({
		page,
	}) => {
		await open(page, "#/inbox/needs/in-pagination");
		const q = card(page, "Three decisions before Coder paginates /orders");
		const send = q.getByRole("button", { name: "Send" });
		await expect(q.getByText("0 of 3 answered")).toBeVisible();
		await q.getByRole("radio", { name: /Opaque token/ }).click();
		await q
			.getByRole("checkbox", { name: /^GET \/orders The slow one/ })
			.click();
		await q.getByRole("checkbox", { name: /GET \/refunds/ }).click();
		await expect(q.getByText("2 of 3 answered")).toBeVisible();
		await expect(send).toBeDisabled();
		await q.getByRole("textbox").last().fill("50, max 200");
		await expect(send).toBeEnabled();
		await send.click();

		// The first send of this item is scripted to fail. It shows under Needs you again.
		await page
			.getByRole("link", { name: /Three decisions before Coder paginates/ })
			.click();
		const failed = card(page, "Three decisions before Coder paginates /orders");
		await expect(failed.getByRole("alert")).toContainText(
			"Your decision is kept",
			{ timeout: 15_000 },
		);
		await expect(failed.getByText(/50, max 200/)).toBeVisible();
		await failed.getByRole("button", { name: "Try again" }).click();
		await expect(failed.getByRole("alert")).toHaveCount(0);
	});

	test("an answer typed in the thread shows as a reply, with the question folded away", async ({
		page,
	}) => {
		await open(page, "#/inbox/done");
		await page
			.getByRole("link", { name: /What tone should the empty states use\?/ })
			.click();
		const q = card(page, "What tone should the empty states use?");
		await expect(q.getByText(/Plain and short/)).toBeVisible();
		await q.getByRole("button", { name: "Show the question" }).click();
		await expect(
			q.getByRole("list").getByText("What tone should the empty states use?"),
		).toBeVisible();
	});
});

test.describe("Approval", () => {
	test("request changes needs a note, then sends it", async ({ page }) => {
		await open(page, "#/inbox/needs/in-gift-card-plan");
		const a = page.locator('[data-slot="request-card"]').first();
		await a.getByRole("button", { name: "Request changes" }).click();
		const send = a.getByRole("button", { name: "Send request" });
		await expect(send).toBeDisabled();
		await a.getByRole("textbox").fill("Cache for 5 seconds, not 30.");
		await send.click();
		await expect(page.getByText("Changes requested").first()).toBeVisible();
	});

	test("a merge shows its checks and merges", async ({ page }) => {
		await open(page, "#/inbox/needs/in-react-merge");
		const a = page.locator('[data-slot="request-card"]').first();
		await expect(a.getByText("Checks · 5 of 5 passed")).toBeVisible();
		await a.getByRole("button", { name: "Merge" }).click();
		await expect(page.getByText("Approved").first()).toBeVisible();
		await expect(
			page.getByRole("button", { name: "Undo" }).first(),
		).toBeVisible();
	});

	test("a decided plan keeps the note and folds the plan away", async ({
		page,
	}) => {
		await open(page, "#/inbox/done");
		await page
			.getByRole("link", { name: /Approve the plan for webhook retries\?/ })
			.click();
		const a = card(page, "Approve the plan for webhook retries?");
		await expect(a.getByText("You requested changes")).toBeVisible();
		await expect(a.getByText(/Three retries is too few/)).toBeVisible();
		await a.getByRole("button", { name: "Show the plan" }).click();
		await expect(a.getByText(/Retry failed deliveries/)).toBeVisible();
	});

	test("a tool call can be allowed or denied, and the decision can be undone", async ({
		page,
	}) => {
		await open(page, "#/t/t-preview-cleanup");
		const a = page.locator('[data-slot="request-card"]').first();
		await expect(a.getByText("Awaiting Approval")).toBeVisible();
		await a.getByRole("button", { name: "Deny" }).click();
		await expect(a.getByText("You denied this")).toBeVisible();
		await a.getByRole("button", { name: "Undo" }).click();
		await a.getByRole("button", { name: "Allow" }).click();
		await expect(a.getByText("You allowed this")).toBeVisible();
	});
});

test.describe("Blocker", () => {
	test("retry counts the attempts and is disabled while it runs", async ({
		page,
	}) => {
		await open(page, "#/inbox/needs/in-currency-tests");
		const b = card(page, "Tests still fail for the currency switcher");
		await expect(b.getByText(/Tried 3 times/)).toBeVisible();
		await b.getByRole("button", { name: "Retry" }).click();
		await expect(b.getByText(/Retrying, attempt 4/)).toBeVisible();
		await expect(b.getByRole("button", { name: "Retry" })).toBeDisabled();
		// This retry is scripted to fail, with a new error.
		await expect(b.getByText(/Tried 4 times/)).toBeVisible({ timeout: 15_000 });
	});

	test("a failure that stops several tasks lists them, links to the fix and can't be stopped", async ({
		page,
	}) => {
		await open(page, "#/inbox/needs/in-sentry");
		const b = card(page, "The Sentry MCP server is failing");
		await expect(b.getByText("Blocking 4")).toBeVisible();
		await expect(b.getByRole("button", { name: "Stop task" })).toHaveCount(0);
		await expect(
			b.getByRole("link", { name: "Open Sentry server" }),
		).toBeVisible();
	});
});

test.describe("Inbox row", () => {
	test("names its kind, marks the open row and marks unread updates", async ({
		page,
	}) => {
		await open(page, "#/inbox/needs/in-orders-index");
		const row = page.getByRole("link", {
			name: /Who should restore the dropped index/,
		});
		await expect(row.getByRole("img", { name: "Question" })).toBeVisible();
		await expect(row).toHaveAttribute("aria-current", "true");

		await open(page, "#/inbox/updates");
		await expect(
			page.getByRole("img", { name: "Unread" }).first(),
		).toBeVisible();
	});
});
