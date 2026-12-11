import { expect, type Page, test } from "@playwright/test";

import { THEME_STORAGE_KEY } from "../../../libs/ui/src/themes/registry.ts";

// What the thread sidebar's Git view and the diff tabs do when you use them, on
// the mock repos, in every theme.
test.beforeEach(async ({ page }, testInfo) => {
	const theme = testInfo.project.metadata.theme as string;
	await page.addInitScript(([key, id]) => localStorage.setItem(key, id), [
		THEME_STORAGE_KEY,
		theme,
	] as const);
});

const openGit = async (page: Page, hash: string) => {
	await page.goto(`/${hash}`);
	await page.getByRole("button", { name: "Show sidebar" }).click();
	await page.getByRole("tab", { name: "Git" }).click();
};

const committed = (page: Page) =>
	page.getByRole("list", { name: "Committed on this branch" });
const uncommitted = (page: Page) =>
	page.getByRole("list", { name: "Uncommitted" });
const diff = (page: Page, name: string) =>
	page.getByRole("region", { name: `Changes to ${name}` });

test.describe("Sidebar", () => {
	test("the toggle opens it on the view you last used, in every thread", async ({
		page,
	}) => {
		await page.goto("/#/t/t-flaky-checkout");
		const toggle = page.getByRole("button", { name: "Show sidebar" });
		await expect(toggle).toHaveAttribute("aria-expanded", "false");
		await toggle.click();
		await expect(page.getByRole("tab", { name: "Files" })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		await page.getByRole("tab", { name: "Git" }).click();
		await expect(
			page.getByRole("heading", { name: "Git", exact: true }),
		).toBeVisible();

		// Another thread: still open, still on Git.
		await page.goto("/#/t/t-settings-dark-mode");
		await expect(
			page.getByRole("button", { name: "Hide sidebar" }),
		).toHaveAttribute("aria-expanded", "true");
		await expect(page.getByRole("tab", { name: "Git" })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		await page.getByRole("button", { name: "Hide sidebar" }).click();
		await expect(page.getByRole("tab", { name: "Git" })).toHaveCount(0);
	});

	test("sections fold, and stay folded in the next thread", async ({
		page,
	}) => {
		await openGit(page, "#/t/t-orders-latency");
		const commits = page.getByRole("button", { name: /^Commits/ });
		await expect(commits).toHaveAttribute("aria-expanded", "true");
		await commits.click();
		await expect(
			page.getByRole("list", { name: /commits on main/ }),
		).toHaveCount(0);
		await page.goto("/#/t/t-auth-pr-review");
		await expect(
			page.getByRole("button", { name: /^Commits/ }),
		).toHaveAttribute("aria-expanded", "false");
	});

	test("on a narrow screen it is a sheet that closes when a diff is picked", async ({
		page,
	}) => {
		await page.setViewportSize({ width: 800, height: 800 });
		await openGit(page, "#/t/t-flaky-checkout");
		const sheet = page.getByRole("dialog", { name: "Git" });
		await sheet.getByRole("tab", { name: "Files" }).click();
		await expect(page.getByRole("dialog", { name: "Files" })).toBeVisible();
		await page.getByRole("dialog").getByRole("tab", { name: "Git" }).click();
		await committed(page)
			.getByRole("button", { name: /throttle\.ts/ })
			.click();
		await expect(page.getByRole("dialog")).toHaveCount(0);
		await expect(diff(page, "throttle.ts")).toBeVisible();
	});
});

test.describe("Worktree", () => {
	test("shows the branch and how far it is from its base, and copies its name", async ({
		page,
	}) => {
		await openGit(page, "#/t/t-flaky-checkout");
		await expect(page.getByText("4 ahead, 2 behind")).toBeVisible();
		await page.getByRole("button", { name: "Copy branch name" }).click();
		await expect(page.getByText("Branch name copied")).toBeVisible();
		await expect(
			page.getByRole("link", { name: "Open on GitHub" }).first(),
		).toHaveAttribute(
			"href",
			"https://github.com/primepaw/web/tree/fix/flaky-checkout",
		);
		// The other folder of the workspace starts folded.
		await expect(
			page.getByRole("button", { name: /^shared-ui/ }),
		).toHaveAttribute("aria-expanded", "false");
	});

	test("a write by the agent shows up as an uncommitted change", async ({
		page,
	}) => {
		await openGit(page, "#/t/t-flaky-checkout");
		await expect(uncommitted(page).getByRole("button")).toHaveCount(1);
		await expect(
			uncommitted(page).getByRole("button", { name: /checkout\.spec\.ts/ }),
		).toBeVisible({ timeout: 30_000 });
	});
});

test.describe("Diff tabs", () => {
	test("a click previews, a double click keeps, and the layout is shared", async ({
		page,
	}) => {
		await openGit(page, "#/t/t-flaky-checkout");
		await committed(page)
			.getByRole("button", { name: /throttle\.ts/ })
			.click();
		await expect(diff(page, "throttle.ts")).toContainText("Added");
		// The next click reuses the preview tab.
		await committed(page)
			.getByRole("button", { name: /checkout\.spec\.ts/ })
			.click();
		await expect(page.getByRole("tab", { name: /throttle\.ts/ })).toHaveCount(
			0,
		);
		await committed(page)
			.getByRole("button", { name: /checkout\.spec\.ts/ })
			.dblclick();
		await committed(page)
			.getByRole("button", { name: /orders-with-tax\.json/ })
			.click();
		await expect(
			page.getByRole("tab", { name: /checkout\.spec\.ts/ }),
		).toHaveCount(1);
		await expect(diff(page, "orders-with-tax.json")).toContainText("Renamed");

		await page.getByRole("button", { name: "split" }).click();
		await page.getByRole("tab", { name: /checkout\.spec\.ts/ }).click();
		await expect(
			diff(page, "checkout.spec.ts").getByRole("button", { name: "split" }),
		).toHaveAttribute("aria-pressed", "true");
	});

	test("a diff that fails to load can be retried", async ({ page }) => {
		await openGit(page, "#/t/t-flaky-checkout");
		await committed(page)
			.getByRole("button", { name: /playwright\.config\.ts/ })
			.click();
		const view = diff(page, "playwright.config.ts");
		await expect(
			view.getByText("git diff didn't answer in time."),
		).toBeVisible();
		await view.getByRole("button", { name: "Retry" }).click();
		await expect(view).toContainText("retain-on-failure");
	});

	test("deleted, picture and large files each say what they are", async ({
		page,
	}) => {
		await openGit(page, "#/t/t-flaky-checkout");
		await committed(page)
			.getByRole("button", { name: /retry\.ts/ })
			.click();
		await expect(diff(page, "retry.ts")).toContainText("Deleted");
		await committed(page)
			.getByRole("button", { name: /checkout-total\.png/ })
			.click();
		await expect(diff(page, "checkout-total.png").getByRole("img")).toHaveCount(
			2,
		);
		await committed(page)
			.getByRole("button", { name: /pnpm-lock\.yaml/ })
			.click();
		const lock = diff(page, "pnpm-lock.yaml");
		await lock.getByRole("button", { name: "Load anyway" }).click();
		await expect(lock.getByRole("table")).toBeVisible();
	});

	test("a diff and its file link to each other", async ({ page }) => {
		await openGit(page, "#/t/t-flaky-checkout");
		await uncommitted(page)
			.getByRole("button", { name: /cart\.spec\.ts/ })
			.click();
		const view = diff(page, "cart.spec.ts");
		await expect(view).toContainText("Working tree vs HEAD");
		await view.getByRole("button", { name: "View File" }).click();
		await expect(page.getByRole("tab", { name: /cart\.spec\.ts/ })).toHaveCount(
			2,
		);
		await page.getByRole("button", { name: "View Changes" }).click();
		await expect(view).toBeVisible();
		await expect(page.getByRole("tab", { name: /cart\.spec\.ts/ })).toHaveCount(
			2,
		);
	});
});

test.describe("Commits", () => {
	test("show a few, then more, and each unfolds to its files", async ({
		page,
	}) => {
		await openGit(page, "#/t/t-settings-dark-mode");
		const commits = page
			.getByRole("list", { name: "Latest commits on main" })
			.first();
		await expect(commits.getByRole("button", { expanded: false })).toHaveCount(
			5,
		);
		await page.getByRole("button", { name: "Show 3 more" }).click();
		await expect(commits.getByRole("button", { expanded: false })).toHaveCount(
			8,
		);

		await commits
			.getByRole("button", { name: /Add an Appearance section/ })
			.click();
		await page
			.getByRole("list", { name: "Files in b7e2c90" })
			.getByRole("button", { name: /appearance\.tsx/ })
			.click();
		await expect(diff(page, "appearance.tsx")).toContainText("Commit b7e2c90");
	});
});

test.describe("Pull requests", () => {
	test("one the agent raises shows up with its checks, and marks the sidebar", async ({
		page,
	}) => {
		await page.clock.install();
		await page.goto("/#/t/t-flaky-checkout");
		// The agent asks to run CI after a while. Allowing it ends with the pull request.
		await page.clock.fastForward(80_000);
		await page.getByRole("button", { name: "Allow", exact: true }).click();
		await page.clock.fastForward(30_000);
		await expect(
			page.getByRole("button", {
				name: /Show sidebar: a pull request has news/,
			}),
		).toBeVisible();

		await page.getByRole("button", { name: "PR #1452" }).click();
		const pr = page.getByRole("article", { name: /Pull request #1452/ });
		await expect(pr).toContainText("Open");
		await page.clock.fastForward(60_000);
		await expect(pr).toContainText("Approved by Reviewer");
		await expect(pr).toContainText("4 of 4 passed");
	});
});
