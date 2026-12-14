import { mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { initRepo } from "../apps/server/test/git.ts";
import { expect, test } from "./fixtures.ts";

const folders: string[] = [];
test.afterEach(() => {
	for (const dir of folders.splice(0)) {
		rmSync(dir, { recursive: true, force: true });
	}
});

/** A temp folder outside any Git repo, removed after the test. */
function tempFolder(): string {
	const dir = mkdtempSync(join(tmpdir(), "honeypot-e2e-folder-"));
	folders.push(dir);
	return dir;
}

function newProjectDialog(page: Page) {
	return page.getByRole("dialog", { name: "New project" });
}

test("a project with two repos, artifacts, and context survives a server restart", async ({
	page,
	honeypot,
}) => {
	const streamStatus = page.getByRole("status", { name: "Event stream" });
	await page.goto("/projects");
	await expect(streamStatus).toHaveText("Live");

	await page.getByRole("button", { name: "New project" }).click();
	const dialog = newProjectDialog(page);
	const create = dialog.getByRole("button", { name: "Create project" });
	await dialog.getByLabel("GitHub repo or folder path").fill("acme");
	await expect(
		dialog.getByRole("alert"),
		"a source that names nothing shows the field's message, not a generic one",
	).toHaveText("use owner/name, a GitHub URL, or an absolute folder path");
	await expect(create).toBeDisabled();
	await dialog
		.getByLabel("GitHub repo or folder path")
		.fill("https://github.com/acme/api");
	await expect(dialog.getByText("Checking…")).toBeVisible();
	const preview = dialog.getByRole("region", { name: "Repo preview" });
	await expect(preview).toContainText("acme/api");
	await expect(preview).toContainText("main");
	await expect(
		dialog.getByLabel("Project name"),
		"the name starts as the repo's name in title case",
	).toHaveValue("Api");
	await dialog.getByLabel("Project name").fill("Checkout");
	await dialog.getByLabel("Project name").press("Enter");
	await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
	await expect(
		dialog,
		"the URL changes before the page does, and the closing dialog has a field with the same label",
	).toBeHidden();

	const attachField = page.getByLabel("GitHub repo or folder path");
	const attach = page.getByRole("button", { name: "Attach repo" });
	await attachField.fill("acme/api/extra");
	await expect(
		page.getByRole("alert"),
		"a malformed repo to attach shows the field's message",
	).toHaveText("use owner/name, a GitHub URL, or an absolute folder path");
	await attachField.fill("acme/missing");
	await expect(
		page.getByRole("alert"),
		"an unreadable repo is named in the UI",
	).toContainText("acme/missing");
	await expect(attach).toBeDisabled();
	await attachField.fill("acme/web");
	await expect(
		page.getByRole("region", { name: "Repo preview" }),
	).toContainText("trunk");
	await attach.click();
	await expect(attachField, "the field clears after attaching").toHaveValue("");

	await page.getByLabel("Note title").fill("Release plan");
	await page.getByLabel("Note body").fill("Ship behind a flag.");
	await page.getByRole("button", { name: "Add note" }).click();
	await page.getByLabel("Link URL").fill("https://example.com/spec");
	await page.getByRole("button", { name: "Add link" }).click();
	await page.getByLabel("Upload file").setInputFiles({
		name: "notes.txt",
		mimeType: "text/plain",
		buffer: Buffer.from("hello honeypot"),
	});
	await page.getByLabel("Context title").fill("Conventions");
	await page.getByLabel("Context body").fill("Use npm.");
	await page.getByRole("button", { name: "Add context" }).click();
	await page
		.getByRole("button", { name: "Edit Conventions", exact: true })
		.click();
	await page.getByLabel("Edit Conventions body").fill("Use pnpm.");
	await page.getByRole("button", { name: "Save" }).click();

	const repos = page.getByRole("list", { name: "Repos" }).getByRole("listitem");
	const artifacts = page
		.getByRole("list", { name: "Artifacts" })
		.getByRole("listitem");
	const context = page
		.getByRole("list", { name: "Context" })
		.getByRole("listitem");
	const expectProject = async () => {
		await expect(page.getByRole("heading", { level: 1 })).toHaveText(
			"Checkout",
		);
		await expect(repos).toHaveText([/acme\/api.*main/, /acme\/web.*trunk/]);
		await expect(artifacts).toHaveText([
			/Release plan.*Ship behind a flag\./,
			/example\.com\/spec/,
			/notes\.txt/,
		]);
		await expect(context).toHaveText([/Conventions.*Use pnpm\./]);
	};
	await expectProject();

	const before = honeypot.pid;
	await honeypot.restart();
	expect(honeypot.pid, "a new server process").not.toBe(before);
	expect(
		() => process.kill(before, 0),
		"the first server process is gone",
	).toThrow();
	await page.reload();
	await expect(streamStatus).toHaveText("Live");

	await expectProject();
	const href = await page
		.getByRole("link", { name: "notes.txt" })
		.getAttribute("href");
	const download = await page.request.get(href ?? "");
	expect(await download.text(), "the uploaded bytes survived").toBe(
		"hello honeypot",
	);
	await page
		.getByRole("navigation", { name: "Sections" })
		.getByRole("link", { name: "Projects" })
		.click();
	await expect(
		page.getByRole("list", { name: "Projects" }).getByRole("listitem"),
	).toHaveText([/Checkout.*acme\/api, acme\/web/]);
});

test("a project made from a folder on the server's disk shows its path and uncommitted changes, and the folder can be removed", async ({
	page,
}) => {
	const folder = join(tempFolder(), "ledger-service");
	await initRepo(folder, "trunk");
	await writeFile(join(folder, "README.md"), "# ledger-service\nhalf-done\n");
	const path = realpathSync(folder);
	await page.goto("/projects");

	await page.getByRole("button", { name: "New project" }).click();
	const dialog = newProjectDialog(page);
	await dialog.getByLabel("GitHub repo or folder path").fill(folder);
	const preview = dialog.getByRole("region", { name: "Repo preview" });
	await expect(preview).toContainText(path);
	await expect(preview).toContainText("trunk");
	await expect(preview).toContainText(
		"1 uncommitted change. Runs start from the last commit on trunk, so agents won't see them.",
	);
	await expect(dialog.getByLabel("Project name")).toHaveValue("Ledger Service");
	await dialog.getByRole("button", { name: "Create project" }).click();
	await expect(page).toHaveURL(/\/projects\/[0-9a-f-]{36}$/);
	const projectPath = new URL(page.url()).pathname;

	const repos = page.getByRole("list", { name: "Repos" }).getByRole("listitem");
	await expect(page.getByRole("heading", { level: 1 })).toHaveText(
		"Ledger Service",
	);
	await expect(repos).toHaveCount(1);
	await expect(repos.first()).toContainText(path);
	await expect(repos.first()).toContainText("trunk");

	await page
		.getByRole("navigation", { name: "Sections" })
		.getByRole("link", { name: "Projects" })
		.click();
	await expect(
		page.getByRole("list", { name: "Projects" }).getByRole("listitem"),
	).toHaveText([new RegExp(`Ledger Service.*${path}`)]);
	await page.getByRole("button", { name: "New project" }).click();
	mkdirSync(join(folder, "src"));
	await newProjectDialog(page)
		.getByLabel("GitHub repo or folder path")
		.fill(join(folder, "src"));
	await expect(
		newProjectDialog(page).getByRole("region", { name: "Repo preview" }),
		"a subfolder names the repo a project already has",
	).toContainText("Ledger Service already uses this repo.");
	await newProjectDialog(page)
		.getByRole("link", { name: "Ledger Service" })
		.click();
	await expect(page).toHaveURL(projectPath);
	await expect(newProjectDialog(page)).toBeHidden();

	await page.getByLabel("GitHub repo or folder path").fill("acme/api");
	await expect(
		page.getByRole("region", { name: "Repo preview" }),
	).toContainText("acme/api");
	await page.getByRole("button", { name: "Attach repo" }).click();
	await expect(repos).toHaveCount(2);
	await page.getByRole("button", { name: `Remove ${path}` }).click();
	await expect(
		repos,
		"the folder's path reached the server as one key",
	).toHaveText([/acme\/api.*main/]);
});

test("a folder outside any Git repo says what to do and creates nothing", async ({
	page,
}) => {
	const folder = tempFolder();
	await page.goto("/projects");
	await page.getByRole("button", { name: "New project" }).click();
	const dialog = newProjectDialog(page);
	await dialog.getByLabel("GitHub repo or folder path").fill(folder);

	await expect(dialog.getByRole("alert")).toHaveText(
		`${folder} isn't a Git repository. Run git init and commit, then add it.`,
	);
	await expect(
		dialog.getByRole("button", { name: "Create project" }),
	).toBeDisabled();
	await dialog.getByLabel("GitHub repo or folder path").press("Enter");
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(page.getByText("No projects yet.")).toBeVisible();
});
