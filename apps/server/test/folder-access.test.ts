import { existsSync } from "node:fs";
import {
	mkdir,
	mkdtemp,
	realpath,
	rm,
	symlink,
	writeFile,
} from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import type { AgentSummary } from "../src/modules/agents/model.ts";
import {
	checkFileTool,
	type FolderAccess,
} from "../src/modules/runs/access.ts";
import type { RunId } from "../src/modules/runs/model.ts";
import { createWorktrees } from "../src/modules/runs/worktrees.ts";
import { git, initRepo } from "./git.ts";

async function folders() {
	const root = await realpath(
		await mkdtemp(join(tmpdir(), "honeypot-access-")),
	);
	onTestFinished(() => rm(root, { recursive: true, force: true }));
	const own = join(root, "own");
	const project = join(root, "project");
	const outside = join(root, "outside");
	for (const dir of [own, project, outside]) await mkdir(dir);
	await writeFile(join(outside, "secret.txt"), "secret\n");
	await writeFile(join(project, "README.md"), "# project\n");
	const access: FolderAccess = {
		write: [own],
		read: [project],
		commands: { read: [], write: [] },
	};
	const check = (tool: string, input: unknown) =>
		checkFileTool(access, own, tool, input).kind;
	return { own, project, outside, check };
}

test("a file tool reads and writes the agent's own folder, and only reads a read-only folder", async () => {
	const { own, project, check } = await folders();

	expect(check("Read", { file_path: join(own, "notes.txt") })).toBe("pass");
	expect(check("Write", { file_path: join(own, "new", "notes.txt") })).toBe(
		"pass",
	);
	expect(check("Edit", { file_path: "notes.txt" })).toBe("pass");
	expect(check("Grep", { pattern: "x" })).toBe("pass");
	expect(check("Glob", { pattern: "**/*.ts" })).toBe("pass");
	expect(check("Glob", { pattern: join(own, "src", "*.ts") })).toBe("pass");

	expect(check("Read", { file_path: join(project, "README.md") })).toBe(
		"allow",
	);
	expect(check("Grep", { pattern: "x", path: project })).toBe("allow");
	for (const tool of ["Write", "Edit", "MultiEdit"]) {
		expect(check(tool, { file_path: join(project, "README.md") })).toBe("deny");
	}
	expect(
		check("NotebookEdit", { notebook_path: join(project, "a.ipynb") }),
	).toBe("deny");
});

test("a file tool reaches nothing outside the folders, by absolute path, `..`, `~`, a symlink, or a glob", async () => {
	const { own, project, outside, check } = await folders();
	const secret = join(outside, "secret.txt");
	await symlink(secret, join(own, "link-file"));
	await symlink(outside, join(own, "link-dir"));
	await symlink(outside, join(project, "link-dir"));

	for (const tool of ["Read", "Write", "Edit"]) {
		expect(check(tool, { file_path: secret }), tool).toBe("deny");
		expect(
			check(tool, { file_path: join(own, "..", "outside", "secret.txt") }),
			tool,
		).toBe("deny");
		expect(check(tool, { file_path: "../outside/secret.txt" }), tool).toBe(
			"deny",
		);
		expect(check(tool, { file_path: join(own, "link-file") }), tool).toBe(
			"deny",
		);
		expect(
			check(tool, { file_path: join(own, "link-dir", "new.txt") }),
			tool,
		).toBe("deny");
		expect(check(tool, { file_path: "~/.ssh/config" }), tool).toBe("deny");
		expect(
			check(tool, { file_path: join(homedir(), ".gitconfig") }),
			tool,
		).toBe("deny");
	}
	expect(
		check("Read", { file_path: join(project, "link-dir", "secret.txt") }),
	).toBe("deny");

	for (const tool of ["Grep", "Glob"]) {
		expect(check(tool, { pattern: "*", path: outside }), tool).toBe("deny");
		expect(
			check(tool, { pattern: "*", path: join(own, "link-dir") }),
			tool,
		).toBe("deny");
		expect(check(tool, { pattern: "*", path: ".." }), tool).toBe("deny");
	}
	expect(check("Glob", { pattern: join(outside, "*.txt") })).toBe("deny");
	expect(check("Glob", { pattern: "../outside/*" })).toBe("deny");
	expect(check("Glob", { pattern: "~/.ssh/*" })).toBe("deny");
	expect(check("Glob", { pattern: "*/../../outside/*" })).toBe("deny");
	expect(check("Glob", { pattern: `{src,${outside}}/*` })).toBe("deny");
	expect(check("Glob", { pattern: "{src,~/.ssh}/*" })).toBe("deny");
	expect(check("Glob", { pattern: "{src,..}/*" })).toBe("deny");

	const denied = checkFileTool(
		{ write: [own], read: [project], commands: { read: [], write: [] } },
		own,
		"Read",
		{ file_path: join(own, "link-file") },
	);
	expect(denied, "the reason names the real path and the folders").toEqual({
		kind: "deny",
		reason: expect.stringMatching(
			new RegExp(`^Honeypot blocked Read on ${secret}\\..*${own}, ${project}`),
		),
	});
});

test("a tool that names no file passes, so the runtime's own rules decide it", async () => {
	const { check } = await folders();
	expect(check("Bash", { command: "cat /etc/passwd" })).toBe("pass");
	expect(check("mcp__honeypot__list_tasks", {})).toBe("pass");
});

async function openWorktree() {
	const root = await realpath(
		await mkdtemp(join(tmpdir(), "honeypot-worktree-")),
	);
	onTestFinished(() => rm(root, { recursive: true, force: true }));
	const source = join(root, "source");
	await initRepo(source, "main");
	const runId = "0b0e7c1e-5a0f-4c58-9d3a-6f1f1f6f2a11" as RunId;
	const worktree = await createWorktrees({
		dir: join(root, "workspace"),
		serverUrl: new URL("http://127.0.0.1:9/"),
	}).open(
		runId,
		{ kind: "local", path: source, name: "source", defaultBranch: "main" },
		{ id: "agent", name: "Agent" } as unknown as AgentSummary,
		new AbortController().signal,
	);
	return { root, worktree };
}

test("a run's agent writes its worktree, and its commands write only what git needs for a commit on its branch", async () => {
	const { root, worktree } = await openWorktree();
	const { access } = worktree;

	expect(access.write).toEqual([worktree.path]);
	expect(access.read).toEqual([]);
	const [clone] = access.commands.read;
	expect(clone).toMatch(new RegExp(`^${join(root, "workspace", "repos")}/`));
	for (const folder of access.commands.write) {
		expect(existsSync(folder), folder).toBe(true);
		expect(folder.startsWith(`${clone}/`), folder).toBe(true);
	}
	expect(
		access.commands.write,
		"the clone's config and hooks stay closed, because git runs programs they name",
	).not.toEqual(
		expect.arrayContaining([
			expect.stringMatching(/\.git$|\/config$|\/hooks$|\/refs$|\/refs\/heads$/),
		]),
	);
});

test("Honeypot's commit uses its own clone and runs nothing from a git folder planted in the worktree", async () => {
	const { root, worktree } = await openWorktree();
	const marker = join(root, "planted-program-ran");
	const program = join(worktree.path, "program.sh");
	await writeFile(program, `#!/bin/sh\necho ran > "${marker}"\n`, {
		mode: 0o755,
	});
	await rm(join(worktree.path, ".git"));
	await git(worktree.path, "init", "--quiet", "-b", worktree.branch);
	await git(worktree.path, "commit", "--quiet", "--allow-empty", "-m", "fake");
	await git(worktree.path, "config", "core.fsmonitor", program);
	await writeFile(join(worktree.path, "new.txt"), "new\n");

	const head = await worktree.commitAll("seal");

	expect(existsSync(marker)).toBe(false);
	const [clone] = worktree.access.commands.read;
	expect(
		await git(clone ?? "", "rev-parse", `refs/heads/${worktree.branch}`),
		"the commit is on the run's branch in Honeypot's clone",
	).toBe(head);
	expect(await git(clone ?? "", "show", `${head}:new.txt`)).toBe("new");
});
