import { once } from "node:events";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import { ApiError, type ApiErrorBody } from "../src/http.ts";
import { createGitHub } from "../src/modules/projects/github.ts";
import { RepoName } from "../src/modules/projects/model.ts";
import { git, seedRepo } from "./git.ts";
import { type StubRepo, startGitHubStub } from "./github-stub.ts";
import { tempDbPath } from "./support.ts";

async function withStub(repos: Record<string, StubRepo>, token?: string) {
	const stub = await startGitHubStub(repos);
	onTestFinished(() => stub.close());
	const config = { ...stub.config, ...(token === undefined ? {} : { token }) };
	return { stub, github: createGitHub(config) };
}

function names(...values: [string, ...string[]]) {
	const [first, ...rest] = values.map((value) => RepoName.parse(value));
	if (!first) throw new Error("no names");
	return [first, ...rest] as const;
}

async function errorOf(
	promise: Promise<unknown>,
): Promise<ApiErrorBody["error"]> {
	const error = await promise.then(
		() => undefined,
		(error: unknown) => error,
	);
	if (!(error instanceof ApiError))
		throw new Error(`expected an ApiError, got ${error}`);
	return error.body.error;
}

test("a readable repo comes back with GitHub's casing and default branch, once", async () => {
	const { github } = await withStub({ "Acme/API": { defaultBranch: "trunk" } });
	expect(await github.resolve(names("acme/api", "ACME/Api"))).toEqual([
		{ kind: "github", owner: "Acme", name: "API", defaultBranch: "trunk" },
	]);
});

test.each([
	["the token is rejected", { "acme/api": { defaultBranch: "main" } }, "wrong"],
	["the rate limit is spent", { "acme/api": { answer: "rate_limited" } }],
	[
		"a secondary rate limit is hit",
		{ "acme/api": { answer: "secondary_rate_limited" } },
	],
	["GitHub fails", { "acme/api": { answer: "server_error" } }],
] as const)(
	"when %s the error says GitHub is unavailable, not that the repo is",
	async (_, repos: Record<string, StubRepo>, token?: string) => {
		const { github } = await withStub(repos, token);
		const error = await errorOf(github.resolve(names("acme/api")));
		expect(error.code, error.message).toBe("github_unavailable");
	},
);

test("with no token or no reachable GitHub, nothing reaches the network and the error says why", async () => {
	const { stub, github } = await withStub({
		"acme/api": { defaultBranch: "main" },
	});
	const tokenless = createGitHub({ ...stub.config, token: undefined });
	expect(await errorOf(tokenless.resolve(names("acme/api")))).toMatchObject({
		code: "github_unavailable",
		message: expect.stringContaining("GITHUB_TOKEN"),
	});
	expect(stub.requests, "no request without a token").toEqual([]);

	const refused = createGitHub({
		apiUrl: new URL("http://127.0.0.1:9/"),
		serverUrl: new URL("http://127.0.0.1:9/"),
		token: "unused",
	});
	expect((await errorOf(refused.resolve(names("acme/api")))).code).toBe(
		"github_unavailable",
	);
	expect(
		await github.resolve(names("acme/api")),
		"the stub itself answers",
	).toHaveLength(1);
});

const repo = RepoName.parse("acme/api");

test("open issues come from every page, without pull requests, as the fields Honeypot copies", async () => {
	const { stub, github } = await withStub({
		"acme/api": {
			defaultBranch: "main",
			issues: [
				{
					number: 1,
					title: "First",
					body: "Body **one**",
					labels: ["bug", "p1"],
					assignees: ["mira", "sam"],
					updatedAt: "2026-12-18T09:30:00Z",
				},
				{ number: 2, title: "A pull request", pullRequest: true },
				{ number: 3, title: "No body", body: null },
				{ number: 4, title: "Closed", state: "closed" },
				{ number: 5, title: "Fifth" },
				{ number: 6, title: "Sixth" },
			],
		},
	});
	stub.setIssuePageSize(2);
	const read = await github.openIssues(repo);
	if (!read.ok) throw new Error(read.failure.message);
	expect(read.value.map((issue) => issue.number)).toEqual([1, 3, 5, 6]);
	expect(read.value[0]).toEqual({
		number: 1,
		title: "First",
		body: "Body **one**",
		labels: ["bug", "p1"],
		assignees: ["mira", "sam"],
		state: "open",
		url: "https://github.com/acme/api/issues/1",
		updatedAt: "2026-12-18T09:30:00.000Z",
	});
	expect(read.value[1]?.body, "a null body is an empty one").toBe("");
	expect(stub.requests, "five open items in pages of two").toHaveLength(3);
});

test.each([
	["rate_limited", "rate_limited"],
	["secondary_rate_limited", "rate_limited"],
	["sso_forbidden", "repo_unreadable"],
	["server_error", "github_unavailable"],
] as const)(
	"when GitHub answers %s the issue read fails as %s",
	async (answer, reason) => {
		const { stub, github } = await withStub({
			"acme/api": { defaultBranch: "main" },
		});
		stub.failIssues("acme/api", answer);
		const list = await github.openIssues(repo);
		expect(list).toMatchObject({ ok: false, failure: { reason } });
		expect(await github.issue(repo, 1)).toMatchObject(
			// One unreadable issue is gone. It does not make the repo unreadable.
			reason === "repo_unreadable"
				? { ok: true, value: undefined }
				: { ok: false, failure: { reason } },
		);
	},
);

test("a rate limit says when it resets, and a repo GitHub does not show is unreadable", async () => {
	const { stub, github } = await withStub({
		"acme/api": { defaultBranch: "main" },
	});
	stub.failIssues("acme/api", "rate_limited");
	expect(await github.openIssues(repo)).toMatchObject({
		ok: false,
		failure: { reason: "rate_limited", retryAt: "2030-01-01T00:00:00.000Z" },
	});
	expect(await github.openIssues(RepoName.parse("acme/gone"))).toMatchObject({
		ok: false,
		failure: { reason: "repo_unreadable" },
	});
});

test("an expired sign-in fails as auth_expired, and a reloaded sign-in is tried once", async () => {
	const { stub, github } = await withStub({
		"acme/api": {
			defaultBranch: "main",
			issues: [{ number: 1, title: "One" }],
		},
	});
	stub.expireToken(true);
	expect(await github.openIssues(repo)).toMatchObject({
		ok: false,
		failure: { reason: "auth_expired" },
	});

	stub.expireToken(false);
	let reloads = 0;
	const stale = createGitHub({
		...stub.config,
		token: "expired",
		reloadToken: async () => {
			reloads++;
			return stub.config.token;
		},
	});
	expect(await stale.openIssues(repo)).toMatchObject({
		ok: true,
		value: [{ number: 1 }],
	});
	expect(await stale.openIssues(repo)).toMatchObject({ ok: true });
	expect(reloads, "the new token is kept").toBe(1);

	const before = stub.requests.length;
	const tokenless = createGitHub({ ...stub.config, token: undefined });
	expect(await tokenless.openIssues(repo)).toMatchObject({
		ok: false,
		failure: {
			reason: "auth_expired",
			message: expect.stringContaining("GITHUB_TOKEN"),
		},
	});
	expect(stub.requests.length, "no request without a token").toBe(before);
});

test("one issue reads closed, and a deleted, transferred, or unknown one reads as gone", async () => {
	const { github } = await withStub({
		"acme/api": {
			defaultBranch: "main",
			issues: [
				{ number: 1, title: "Closed", state: "closed" },
				{ number: 2, title: "Deleted", gone: "deleted" },
				{
					number: 3,
					title: "Transferred",
					gone: { transferredTo: "acme/web", number: 3 },
				},
			],
		},
		"acme/web": {
			defaultBranch: "main",
			issues: [{ number: 3, title: "Now in web" }],
		},
	});
	expect(await github.issue(repo, 1)).toMatchObject({
		ok: true,
		value: { number: 1, state: "closed" },
	});
	for (const number of [2, 3, 99]) {
		expect(await github.issue(repo, number), `issue ${number}`).toEqual({
			ok: true,
			value: undefined,
		});
	}
});

test("a push to an HTTP GitHub host sends the token only as a header for that host, and a refused sign-in says so without the token", async () => {
	const seen: { path: string; authorization: string | undefined }[] = [];
	const host = createServer((req, res) => {
		seen.push({
			path: req.url ?? "",
			authorization: req.headers.authorization,
		});
		res.writeHead(401, { "www-authenticate": 'Basic realm="GitHub"' });
		res.end();
	});
	host.listen(0, "127.0.0.1");
	await once(host, "listening");
	onTestFinished(() => {
		host.closeAllConnections();
		host.close();
	});
	const { port } = host.address() as AddressInfo;
	const clone = join(tempDbPath(), "..", "clone.git");
	await seedRepo(clone, "acme/api", "main");
	const token = "ghp_the-test-token";
	const github = createGitHub({
		apiUrl: new URL(`http://127.0.0.1:${port}/api/`),
		serverUrl: new URL(`http://127.0.0.1:${port}/`),
		token,
	});

	const pushed = await github.push({
		gitDir: clone,
		commit: await git(clone, "rev-parse", "main"),
		repo: RepoName.parse("acme/api"),
		branch: "honeypot/run-1",
	});

	expect(seen[0]?.path).toBe(
		"/acme/api.git/info/refs?service=git-receive-pack",
	);
	expect(seen.map((request) => request.authorization)).toContain(
		`Basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`,
	);
	expect(pushed.ok).toBe(false);
	if (pushed.ok) return;
	expect(pushed.failure.reason).toBe("auth_expired");
	expect(pushed.failure.message).not.toContain(token);
});
