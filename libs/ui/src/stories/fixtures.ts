import { entityColors } from "@ui/lib/icons";

/** Mock data shared by stories. Mirrors the prototype's seed data. */
export const agents = {
	triage: {
		name: "Triage",
		color: entityColors.blue,
		description: "Picks the workspace, agent and model for each request.",
	},
	planner: {
		name: "Planner",
		color: entityColors.purple,
		description: "Writes the implementation plan.",
	},
	coder: {
		name: "Coder",
		color: entityColors.emerald,
		description: "Implements changes in a worktree.",
	},
	reviewer: {
		name: "Reviewer",
		color: entityColors.orange,
		description: "Checks the diff before it merges.",
	},
	tester: {
		name: "Tester",
		color: entityColors.pink,
		description: "Runs and writes tests.",
	},
	researcher: {
		name: "Researcher",
		color: entityColors.cyan,
		description: "Reads code, docs and traces to answer questions.",
	},
};

export const workspaces = [
	{ name: "Orders API", icon: "server", color: entityColors.blue },
	{ name: "Storefront", icon: "cart", color: entityColors.orange },
	{ name: "Mobile app", icon: "smartphone", color: entityColors.purple },
	{ name: "Design system", icon: "palette", color: entityColors.pink },
] as const;

export const threads = [
	{
		title: "Fix the flaky checkout e2e test",
		workspace: "Storefront",
		status: "running",
		updated: "2m",
	},
	{
		title: "Add pagination to the orders endpoint",
		workspace: "Orders API",
		status: "needs-input",
		updated: "14m",
	},
	{
		title: "Review the session token refactor",
		workspace: "Orders API",
		status: "done",
		updated: "1h",
	},
	{
		title: "Upgrade React Native to 0.82",
		workspace: "Mobile app",
		status: "error",
		updated: "3h",
	},
	{
		title: "Audit color contrast in Nord",
		workspace: "Design system",
		status: "idle",
		updated: "2d",
	},
] as const;

export const sampleCode = `import { test, expect } from "@playwright/test"

test("checkout completes with a saved card", async ({ page }) => {
  await page.goto("/cart")
  await page.getByRole("button", { name: "Checkout" }).click()
  // Wait for the payment iframe instead of a fixed timeout.
  await expect(page.frameLocator("#payment").getByText("Visa •••• 4242")).toBeVisible()
  await page.getByRole("button", { name: "Pay now" }).click()
  await expect(page).toHaveURL(/\\/orders\\/\\d+/)
})`;

/** Questions an agent might stop on. Used by the request card stories. */
export const questions = {
	index: {
		id: "owner",
		prompt: "Who should restore the dropped index?",
		type: "single",
		options: [
			{
				id: "coder",
				label: "Send it to Coder now",
				description:
					"A new migration recreates the index concurrently. Ready in about 10 minutes.",
			},
			{
				id: "fold",
				label: "Fold it into the fulfillment work",
				description:
					"PAW-88 already touches this table. One migration, but p95 stays high until it ships.",
			},
		],
	},
	endpoints: {
		id: "endpoints",
		prompt: "Which endpoints should move to cursors in this change?",
		type: "multi",
		options: [
			{
				id: "orders",
				label: "GET /orders",
				description: "The slow one. 2.1M rows for the largest customer.",
			},
			{ id: "items", label: "GET /orders/:id/items" },
			{
				id: "refunds",
				label: "GET /refunds",
				description: "Shares the pagination helper.",
			},
		],
	},
	pageSize: {
		id: "page-size",
		prompt: "What should the default page size be?",
		type: "text",
	},
} as const;

export const planMarkdown = `**Goal:** show a gift card's balance on the payment step before the customer applies it.

1. Add \`GET /api/gift-cards/:code/balance\` to the storefront BFF. It proxies the payments service and caches for 30 seconds.
2. Add a \`GiftCardBalance\` component under the code field. It shows the balance, or "This code isn't valid".
3. Rate-limit lookups to 5 per minute per session, to stop code guessing.
4. Playwright test: a valid code, an invalid code and a rate-limited session.

**Not in this change:** partial redemption, which needs a payments API change.`;

export const mergeChecks = [
	{ name: "typecheck", status: "passed", duration: "48s" },
	{ name: "unit", status: "passed", duration: "2m 14s" },
	{ name: "e2e", status: "passed", duration: "6m 02s" },
	{ name: "a11y", status: "passed", duration: "1m 31s" },
	{ name: "bundle size", status: "passed", duration: "22s" },
] as const;
