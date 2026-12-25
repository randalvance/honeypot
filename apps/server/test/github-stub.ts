import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { GitHubConfig } from "../src/modules/projects/github.ts";
import { git, seedRepo } from "./git.ts";

/** A readable repo also clones from a local bare repo with one commit, unless it is `unclonable`. */
export type StubRepo =
	| {
			readonly defaultBranch: string;
			readonly unclonable?: true;
			readonly issues?: readonly StubIssue[];
	  }
	| {
			readonly answer:
				| "sso_forbidden"
				| "rate_limited"
				| "secondary_rate_limited"
				| "server_error";
	  };

/** One issue as a test sets it. A test changes it between syncs through `GitHubStub.issues`. */
export interface StubIssue {
	number: number;
	title: string;
	body?: string | null;
	labels?: string[];
	assignees?: string[];
	state?: "open" | "closed";
	/** GitHub's `updated_at`. */
	updatedAt?: string;
	/** GitHub lists a pull request among the issues. */
	pullRequest?: true;
	/** `deleted` answers 410. `transferred` redirects to this other repo's issue. */
	gone?: "deleted" | { transferredTo: string; number: number };
}

type StubFailure = Extract<StubRepo, { answer: unknown }>["answer"];

/** A pull request the stub holds, opened through its API or added by a test. */
export interface StubPull {
	number: number;
	head: string;
	base: string;
	title: string;
	body: string;
	state: "open" | "closed";
	merged?: true;
}

export interface GitHubStub {
	readonly config: GitHubConfig & { readonly token: string };
	/** The path of every request, in order. */
	readonly requests: readonly string[];
	/** The repo's live issue list. Push to it or change an entry and the next request sees it. */
	issues(fullName: string): StubIssue[];
	/** The repo's pull requests. Change an entry, to merge or close it, and the next request sees it. */
	pulls(fullName: string): StubPull[];
	/** The local bare repo that pushes to the repo land in. */
	gitDir(fullName: string): string;
	/** Makes every request that opens a pull request in the repo fail this way, until `undefined` clears it. */
	failPulls(fullName: string, answer: StubFailure | undefined): void;
	/** Makes every issue request for the repo fail this way, until `undefined` clears it. */
	failIssues(fullName: string, answer: StubFailure | undefined): void;
	/** The size of one page of issues, whatever `per_page` asks for. */
	setIssuePageSize(size: number): void;
	/** Holds every issue request that arrives from now on, and returns the function that answers them and stops holding. */
	holdIssues(): () => void;
	/** Makes the stub answer every request as GitHub answers an expired token, or stops that. */
	expireToken(expired: boolean): void;
	close(): Promise<void>;
}

export async function startGitHubStub(
	repos: Record<string, StubRepo>,
): Promise<GitHubStub> {
	const token = randomUUID();
	const gitRoot = await mkdtemp(join(tmpdir(), "honeypot-git-"));
	await Promise.all(
		Object.entries(repos).flatMap(([fullName, repo]) =>
			"defaultBranch" in repo && !repo.unclonable
				? [
						seedRepo(
							join(gitRoot, `${fullName}.git`),
							fullName,
							repo.defaultBranch,
						),
					]
				: [],
		),
	);
	const byLowerName = new Map(
		Object.entries(repos).map(([fullName, repo]) => [
			fullName.toLowerCase(),
			{
				fullName,
				repo,
				issues: "issues" in repo ? [...(repo.issues ?? [])] : [],
				pulls: [] as StubPull[],
				failing: undefined as StubFailure | undefined,
				failingPulls: undefined as StubFailure | undefined,
			},
		]),
	);
	const requireRepo = (fullName: string) => {
		const entry = byLowerName.get(fullName.toLowerCase());
		if (!entry) throw new Error(`the stub has no repo ${fullName}`);
		return entry;
	};
	let issuePageSize = 100;
	let expired = false;
	let held: (() => void)[] | undefined;
	const requests: string[] = [];
	const server = createServer(async (req, res) => {
		const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
		let sent = "";
		for await (const chunk of req) sent += chunk;
		const path = url.pathname;
		requests.push(path);
		const json = (status: number, body: object, headers = {}) => {
			res.writeHead(status, { "content-type": "application/json", ...headers });
			res.end(JSON.stringify(body));
		};
		const fail = (answer: StubFailure) => {
			switch (answer) {
				case "sso_forbidden":
					return json(
						403,
						{ message: "Resource protected by SSO" },
						{
							"x-ratelimit-remaining": "4999",
						},
					);
				case "rate_limited":
					return json(
						403,
						{ message: "API rate limit exceeded" },
						{
							"x-ratelimit-remaining": "0",
							"x-ratelimit-reset": "1893456000",
						},
					);
				case "secondary_rate_limited":
					return json(
						403,
						{
							message:
								"You have exceeded a secondary rate limit. Please wait a few minutes before you try again.",
						},
						{ "x-ratelimit-remaining": "4990" },
					);
				case "server_error":
					return json(502, { message: "Server Error" });
			}
		};
		if (expired || req.headers.authorization !== `Bearer ${token}`) {
			return json(401, { message: "Bad credentials" });
		}
		const match =
			/^\/repos\/([^/]+)\/([^/]+)(\/(issues|pulls)(?:\/(\d+))?)?$/.exec(path);
		const entry =
			match && byLowerName.get(`${match[1]}/${match[2]}`.toLowerCase());
		if (!entry) return json(404, { message: "Not Found" });
		const { fullName, repo } = entry;
		if (!("defaultBranch" in repo)) return fail(repo.answer);
		if (match[4] === "pulls") {
			const pullJson = (pull: StubPull) => ({
				number: pull.number,
				html_url: `https://github.com/${fullName}/pull/${pull.number}`,
				state: pull.state,
				merged_at: pull.merged ? "2026-12-02T08:00:00Z" : null,
			});
			if (match[5] !== undefined) {
				const pull = entry.pulls.find((p) => p.number === Number(match[5]));
				return pull
					? json(200, pullJson(pull))
					: json(404, { message: "Not Found" });
			}
			if (req.method !== "POST") {
				const [owner] = fullName.split("/");
				const head = url.searchParams.get("head");
				return json(
					200,
					entry.pulls
						.filter((pull) => head === null || `${owner}:${pull.head}` === head)
						.map(pullJson),
				);
			}
			if (entry.failingPulls !== undefined) return fail(entry.failingPulls);
			const input = JSON.parse(sent) as Omit<StubPull, "number" | "state">;
			if (
				entry.pulls.some(
					(pull) => pull.head === input.head && pull.state === "open",
				)
			) {
				return json(422, {
					message: "Validation Failed",
					errors: [
						{
							message: `A pull request already exists for ${fullName}:${input.head}.`,
						},
					],
				});
			}
			const heads = await git(
				join(gitRoot, `${fullName}.git`),
				"branch",
				"--list",
				input.head,
			).catch(() => "");
			if (heads.trim() === "") {
				return json(422, {
					message: "Validation Failed",
					errors: [{ resource: "PullRequest", field: "head", code: "invalid" }],
				});
			}
			const pull: StubPull = {
				number:
					Math.max(
						0,
						...entry.issues.map((i) => i.number),
						...entry.pulls.map((p) => p.number),
					) + 1,
				head: input.head,
				base: input.base,
				title: input.title,
				body: input.body,
				state: "open",
			};
			entry.pulls.push(pull);
			return json(201, pullJson(pull));
		}
		if (match[3] === undefined) {
			const [owner = "", name = ""] = fullName.split("/");
			return json(200, {
				name,
				full_name: fullName,
				owner: { login: owner },
				default_branch: repo.defaultBranch,
			});
		}
		const answer = () => {
			if (entry.failing !== undefined) return fail(entry.failing);
			const issueJson = (issue: StubIssue) => ({
				number: issue.number,
				title: issue.title,
				body: issue.body === undefined ? "" : issue.body,
				labels: (issue.labels ?? []).map((name) => ({ name })),
				assignees: (issue.assignees ?? []).map((login) => ({ login })),
				state: issue.state ?? "open",
				html_url: `https://github.com/${fullName}/${issue.pullRequest ? "pull" : "issues"}/${issue.number}`,
				updated_at: issue.updatedAt ?? "2026-12-01T08:00:00Z",
				repository_url: `${url.origin}/repos/${fullName}`,
				...(issue.pullRequest ? { pull_request: {} } : {}),
			});
			if (match[5] !== undefined) {
				const issue = entry.issues.find((i) => i.number === Number(match[5]));
				if (!issue) return json(404, { message: "Not Found" });
				if (issue.gone === "deleted") {
					return json(410, { message: "This issue was deleted" });
				}
				if (issue.gone !== undefined) {
					res.writeHead(301, {
						location: `${url.origin}/repos/${issue.gone.transferredTo}/issues/${issue.gone.number}`,
					});
					return res.end();
				}
				return json(200, issueJson(issue));
			}
			const open = entry.issues.filter(
				(i) => (i.state ?? "open") === "open" && i.gone === undefined,
			);
			const page = Number(url.searchParams.get("page") ?? "1");
			const items = open.slice(
				(page - 1) * issuePageSize,
				page * issuePageSize,
			);
			const next = new URL(url);
			next.searchParams.set("page", String(page + 1));
			return json(
				200,
				items.map(issueJson),
				page * issuePageSize < open.length
					? { link: `<${next.href}>; rel="next"` }
					: {},
			);
		};
		if (held !== undefined) held.push(answer);
		else answer();
	});
	server.listen(0, "127.0.0.1");
	await once(server, "listening");
	const { port } = server.address() as AddressInfo;
	return {
		config: {
			apiUrl: new URL(`http://127.0.0.1:${port}/`),
			serverUrl: pathToFileURL(`${gitRoot}/`),
			token,
		},
		requests,
		issues: (fullName) => requireRepo(fullName).issues,
		pulls: (fullName) => requireRepo(fullName).pulls,
		gitDir: (fullName) =>
			join(gitRoot, `${requireRepo(fullName).fullName}.git`),
		failPulls(fullName, answer) {
			requireRepo(fullName).failingPulls = answer;
		},
		failIssues(fullName, answer) {
			requireRepo(fullName).failing = answer;
		},
		setIssuePageSize(size) {
			issuePageSize = size;
		},
		holdIssues() {
			const waiting: (() => void)[] = [];
			held = waiting;
			return () => {
				held = undefined;
				for (const answer of waiting) answer();
			};
		},
		expireToken(value) {
			expired = value;
		},
		async close() {
			server.closeAllConnections();
			server.close();
			await once(server, "close");
			await rm(gitRoot, { recursive: true, force: true });
		},
	};
}
