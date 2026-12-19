import { type ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { type APIRequestContext, test as base, expect } from "@playwright/test";
import {
	type GitHubStub,
	startGitHubStub,
} from "../apps/server/test/github-stub.ts";
import { e2ePorts } from "./ports.ts";

interface Honeypot {
	readonly github: GitHubStub;
	/** The stub runtime's gate folder. Each run holds after its edit until a test deletes its file there. */
	readonly gateDir: string;
	/** Where the server keeps each chat's and run's folders. */
	readonly workspaceDir: string;
	readonly pid: number;
	restart(): Promise<void>;
}

export const test = base.extend<{ honeypot: Honeypot }>({
	honeypot: [
		// biome-ignore lint/correctness/noEmptyPattern: Playwright requires the fixtures argument to be destructured
		async ({}, use) => {
			const github = await startGitHubStub({
				"acme/api": { defaultBranch: "main" },
				"acme/web": { defaultBranch: "trunk" },
			});
			try {
				const dataDir = mkdtempSync(join(tmpdir(), "honeypot-e2e-"));
				try {
					const skillsDir = join(dataDir, "skills");
					mkdirSync(join(skillsDir, "tdd"), { recursive: true });
					writeFileSync(
						join(skillsDir, "tdd", "SKILL.md"),
						"---\nname: tdd\ndescription: Use when writing code test-first.\n---\n",
					);
					const gateDir = join(dataDir, "gate");
					mkdirSync(gateDir);
					const workspaceDir = join(dataDir, "workspace");
					const env = {
						...process.env,
						HONEYPOT_PORT: String(e2ePorts.server),
						HONEYPOT_DB_PATH: join(dataDir, "honeypot.db"),
						HONEYPOT_SKILLS_DIR: skillsDir,
						HONEYPOT_WORKSPACE_DIR: workspaceDir,
						HONEYPOT_RUNTIME: "stub",
						HONEYPOT_STUB_GATE_DIR: gateDir,
						GITHUB_API_URL: github.config.apiUrl.href,
						GITHUB_SERVER_URL: github.config.serverUrl.href,
						GITHUB_TOKEN: github.config.token,
					};
					let server = await startServer(env);
					await use({
						github,
						gateDir,
						workspaceDir,
						get pid() {
							return pidOf(server);
						},
						async restart() {
							await stopServer(server);
							server = await startServer(env);
						},
					});
					await stopServer(server);
				} finally {
					rmSync(dataDir, { recursive: true, force: true });
				}
			} finally {
				await github.close();
			}
		},
		{ auto: true },
	],
});

export { expect };

/** Lets the agent edit files without asking, for a test that is not about permissions. */
export async function allowEdits(
	request: APIRequestContext,
	agentId: string,
): Promise<void> {
	const response = await request.put(
		`/api/permissions/subjects/${agentId}/levels`,
		{ data: { key: "edit", level: "allow" } },
	);
	expect(response.status()).toBe(200);
}

function pidOf(child: ChildProcess): number {
	if (child.pid === undefined) throw new Error("the server has no pid");
	return child.pid;
}

async function startServer(env: NodeJS.ProcessEnv): Promise<ChildProcess> {
	const child = spawn(process.execPath, ["apps/server/src/main.ts"], {
		env,
		stdio: ["ignore", "inherit", "inherit"],
	});
	const health = `http://127.0.0.1:${env.HONEYPOT_PORT}/api/health`;
	for (let attempt = 0; attempt < 100; attempt++) {
		if (child.exitCode !== null) {
			throw new Error(`the server exited with ${child.exitCode}`);
		}
		const ok = await fetch(health).then(
			(response) => response.ok,
			() => false,
		);
		if (ok) return child;
		await delay(100);
	}
	if (child.exitCode === null && child.signalCode === null) {
		const exited = once(child, "exit");
		child.kill("SIGKILL");
		await exited;
	}
	throw new Error("the server did not answer /api/health within 10s");
}

async function stopServer(child: ChildProcess): Promise<void> {
	if (child.exitCode !== null) return;
	const exited = once(child, "exit");
	child.kill("SIGTERM");
	const [code] = await exited;
	expect(code, "the server shut down cleanly on SIGTERM").toBe(0);
}
