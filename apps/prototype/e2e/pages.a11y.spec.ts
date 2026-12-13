import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, type TestInfo, test } from "@playwright/test";

import { THEME_STORAGE_KEY } from "../../../libs/ui/src/themes/registry.ts";

// Every page of the app, in the theme its Playwright project names, must pass
// axe: the same rules the Storybook stories run, plus the page-level ones
// stories can't check (landmarks, headings, duplicate ids).
const pages: Record<string, string> = {
	"New thread": "#/",
	"Thread with tools and code": "#/t/t-flaky-checkout",
	"Thread awaiting review": "#/t/t-auth-pr-review",
	"Missing thread": "#/t/does-not-exist",
	"Thread with a question": "#/t/t-orders-latency",
	"Thread with a tool approval": "#/t/t-preview-cleanup",
	"Thread with a blocker": "#/t/t-sentry-triage",
	"Inbox: needs you": "#/inbox",
	"Inbox: question": "#/inbox/needs/in-orders-index",
	"Inbox: six questions": "#/inbox/needs/in-rate-limit",
	"Inbox: plan approval": "#/inbox/needs/in-gift-card-plan",
	"Inbox: merge approval": "#/inbox/needs/in-react-merge",
	"Inbox: tool approval": "#/inbox/needs/in-preview-stacks",
	"Inbox: blocker": "#/inbox/needs/in-currency-tests",
	"Inbox: updates": "#/inbox/updates",
	"Inbox: done": "#/inbox/done",
	"Inbox: missing item": "#/inbox/needs/does-not-exist",
	Factories: "#/factories",
	"Factory board": "#/factories/fac-storefront",
	"Factory board, pointing at a card":
		"#/factories/fac-storefront/card-react-19",
	"Settings: general": "#/settings",
	"Settings: workspaces": "#/settings/workspaces",
	"Settings: workspace": "#/settings/workspaces/ws-web",
	"Settings: new workspace": "#/settings/workspaces/new",
	"Settings: agents": "#/settings/agents",
	"Settings: agent": "#/settings/agents/coder",
	"Settings: skills": "#/settings/skills",
	"Settings: skill": "#/settings/skills/sk-pr",
	"Settings: MCP servers": "#/settings/mcp",
	"Settings: MCP server": "#/settings/mcp/mcp-github",
};

test.beforeEach(async ({ page }, testInfo) => {
	const theme = testInfo.project.metadata.theme as string;
	await page.addInitScript(([key, id]) => localStorage.setItem(key, id), [
		THEME_STORAGE_KEY,
		theme,
	] as const);
});

/** Runs axe on the page as it stands and fails with one line per violation. */
async function expectNoViolations(
	page: Page,
	testInfo: TestInfo,
	where: string,
) {
	// Let entrances and code highlighting settle.
	await page.waitForLoadState("networkidle");
	// Inbox loads its list on first open; a thread's files load as they are shown.
	await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
	await page.waitForTimeout(300);

	const { violations } = await new AxeBuilder({ page }).analyze();
	if (violations.length) {
		await testInfo.attach("axe-violations", {
			body: JSON.stringify(violations, null, 2),
			contentType: "application/json",
		});
	}
	const report = violations.flatMap((v) =>
		v.nodes.map(
			(n) =>
				`${v.id}: ${n.target.join(" ")}\n    ${n.failureSummary?.split("\n").slice(1).join(" ").trim()}`,
		),
	);
	expect(report, `axe violations on ${where}`).toEqual([]);
}

for (const [name, hash] of Object.entries(pages)) {
	test(name, async ({ page }, testInfo) => {
		await page.goto(`/${hash}`);
		await expect(page.locator("html")).toHaveAttribute(
			"data-theme",
			testInfo.project.metadata.theme as string,
		);
		await expect(page.getByRole("heading").first()).toBeVisible();
		await expectNoViolations(page, testInfo, hash);
	});
}

// A thread's files only show once you ask for them, so these get there by hand.
test.describe("Thread files", () => {
	test("Files panel with a changed file open", async ({ page }, testInfo) => {
		await page.goto("/#/t/t-flaky-checkout");
		await page.getByRole("button", { name: "Show sidebar" }).click();
		await page.getByRole("row", { name: /^e2e/ }).click();
		await page.getByRole("row", { name: /checkout\.spec\.ts/ }).dblclick();
		await expect(
			page.getByRole("tab", { name: /checkout\.spec\.ts/ }),
		).toHaveAttribute("aria-selected", "true");
		await expect(
			page.getByRole("heading", { name: /checkout\.spec\.ts/ }),
		).toBeVisible();
		await expectNoViolations(page, testInfo, "a thread with a file open");
	});

	test("Only changed files, and a folder that can't be read", async ({
		page,
	}, testInfo) => {
		await page.goto("/#/t/t-flaky-checkout");
		await page.getByRole("button", { name: "Show sidebar" }).click();
		await page.getByRole("row", { name: /^shared-ui/ }).click();
		await expect(page.getByText("This folder couldn't be read")).toBeVisible();
		await expectNoViolations(
			page,
			testInfo,
			"a thread with a folder that failed",
		);

		await page.getByRole("button", { name: /^Changed/ }).click();
		await expect(
			page.getByRole("treegrid", { name: "Changed files" }),
		).toBeVisible();
		await expectNoViolations(
			page,
			testInfo,
			"a thread showing only changed files",
		);
	});

	test("Markdown file, in a thread with one folder", async ({
		page,
	}, testInfo) => {
		await page.goto("/#/t/t-orders-latency");
		await page.getByRole("button", { name: "Show sidebar" }).click();
		await page.getByRole("row", { name: /README\.md/ }).click();
		await expect(
			page.getByRole("heading", { name: "Orders API" }),
		).toBeVisible();
		await expectNoViolations(
			page,
			testInfo,
			"a thread with a Markdown file open",
		);
	});

	test("Files as a sheet on a narrow screen", async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 800, height: 800 });
		await page.goto("/#/t/t-flaky-checkout");
		await page.getByRole("button", { name: "Show sidebar" }).click();
		await expect(page.getByRole("dialog", { name: "Files" })).toBeVisible();
		await expect(
			page.getByRole("row", { name: /package\.json/ }),
		).toBeVisible();
		await expectNoViolations(
			page,
			testInfo,
			"a thread with the Files sheet open",
		);
	});
});

// The Git view of the same sidebar, in each state its mock threads put it in.
test.describe("Thread Git view", () => {
	const openGit = async (page: Page, hash: string) => {
		await page.goto(`/${hash}`);
		await page.getByRole("button", { name: "Show sidebar" }).click();
		await page.getByRole("tab", { name: "Git" }).click();
		await expect(
			page.getByRole("heading", { name: "Git", exact: true }),
		).toBeVisible();
	};

	test("A worktree with changes, and a diff open", async ({
		page,
	}, testInfo) => {
		await openGit(page, "#/t/t-flaky-checkout");
		await expect(page.getByRole("button", { name: /^Worktree/ })).toBeVisible();
		await expect(
			page.getByText("No pull request has been raised from"),
		).toBeVisible();
		await expectNoViolations(
			page,
			testInfo,
			"a thread's Git view with a worktree",
		);

		await page
			.getByRole("list", { name: "Committed on this branch" })
			.getByRole("button", { name: /checkout\.spec\.ts/ })
			.dblclick();
		await expect(
			page.getByRole("region", { name: "Changes to checkout.spec.ts" }),
		).toContainText("fix/flaky-checkout vs main");
		await expectNoViolations(page, testInfo, "a thread with a diff open");

		await page.getByRole("button", { name: "split" }).click();
		await expectNoViolations(page, testInfo, "a thread with a split diff open");
	});

	test("A removed worktree with a merged pull request", async ({
		page,
	}, testInfo) => {
		await openGit(page, "#/t/t-settings-dark-mode");
		await expect(
			page.getByText(/The worktree for feat\/settings-theme was removed/),
		).toBeVisible();
		await expect(
			page.getByRole("article", { name: /Pull request #1431/ }),
		).toContainText("Merged");
		await expect(
			page.getByRole("article", { name: /Pull request #1427/ }),
		).toContainText("Closed");
		await expectNoViolations(
			page,
			testInfo,
			"a thread's Git view after its worktree was removed",
		);
	});

	test("Two folders: GitHub not connected, and a folder that isn't a repo", async ({
		page,
	}, testInfo) => {
		await openGit(page, "#/t/t-preview-cleanup");
		await expect(page.getByText("GitHub isn't connected.")).toBeVisible();
		await expect(page.getByText("Not a Git repository.")).toBeVisible();
		await expectNoViolations(
			page,
			testInfo,
			"a thread's Git view with GitHub not connected",
		);
	});

	test("Pull requests that fail to load, then load", async ({
		page,
	}, testInfo) => {
		await openGit(page, "#/t/t-auth-pr-review");
		await expect(
			page.getByText(/Pull requests couldn't be loaded/),
		).toBeVisible();
		await expectNoViolations(
			page,
			testInfo,
			"a thread's Git view with pull requests that failed to load",
		);
		await page
			.getByRole("tabpanel", { name: "Git" })
			.getByRole("button", { name: "Retry" })
			.click();
		await expect(
			page.getByText("No pull request has been raised from"),
		).toBeVisible();
	});

	test("An open pull request with a failed check, reached from the conversation", async ({
		page,
	}, testInfo) => {
		await page.goto("/#/t/t-orders-latency");
		await page.getByRole("radio", { name: /Send it to Coder now/ }).click();
		await page.getByRole("button", { name: "Send" }).click();
		await page
			.getByRole("button", { name: "PR #1453" })
			.last()
			.click({ timeout: 30_000 });
		const pr = page.getByRole("article", { name: /Pull request #1453/ });
		await expect(pr).toContainText("Waiting on review from Reviewer");
		await expect(pr).toContainText("migration dry run");
		await expectNoViolations(
			page,
			testInfo,
			"a thread's Git view with a failed check",
		);
	});

	test("Git as a sheet on a narrow screen", async ({ page }, testInfo) => {
		await page.setViewportSize({ width: 800, height: 800 });
		await openGit(page, "#/t/t-flaky-checkout");
		await expect(page.getByRole("dialog", { name: "Git" })).toBeVisible();
		await expectNoViolations(
			page,
			testInfo,
			"a thread with the Git sheet open",
		);
	});
});

// The New workspace dialog with a source found and checked.
test.describe("New workspace", () => {
	test("A repo, then a folder that isn't a repo", async ({
		page,
	}, testInfo) => {
		await page.goto("/#/settings/workspaces/new");
		const field = page.getByRole("textbox", { name: "Git URL or folder path" });
		await field.fill("https://github.com/primepaw/mobile");
		await expect(page.getByText(/Clones/)).toBeVisible();
		await expectNoViolations(page, testInfo, "a repo found from a URL");

		await field.fill("~/dev/primepaw/scratch");
		await expect(page.getByText("Run git init here first")).toBeVisible();
		await expectNoViolations(page, testInfo, "a folder that isn't a repo");
	});

	test("A repo that's already cloned", async ({ page }, testInfo) => {
		await page.goto("/#/settings/workspaces/new");
		await page
			.getByRole("textbox", { name: "Git URL or folder path" })
			.fill("primepaw/web");
		await expect(page.getByText("already cloned here")).toBeVisible();
		await expectNoViolations(page, testInfo, "a repo already on disk");
	});

	test("A folder another workspace uses", async ({ page }, testInfo) => {
		await page.goto("/#/settings/workspaces/new");
		await page
			.getByRole("textbox", { name: "Git URL or folder path" })
			.fill("~/dev/primepaw/web");
		await expect(page.getByText("already uses this folder")).toBeVisible();
		await expectNoViolations(page, testInfo, "a folder already in a workspace");
	});
});
