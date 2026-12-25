import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import { GitError, git } from "../../git.ts";
import { ApiError } from "../../http.ts";
import {
	type GitHubRepoRef,
	type RepoKey,
	type RepoName,
	repoKey,
} from "./model.ts";

export interface GitHubConfig {
	readonly apiUrl: URL;
	/** Where repos clone from, as `<serverUrl>/<owner>/<name>.git`. */
	readonly serverUrl: URL;
	readonly token: string | undefined;
	/** Reads the sign-in again. The client calls it when it has no token or GitHub rejects the one it has. */
	readonly reloadToken?: () => Promise<string | undefined>;
}

/** What Honeypot copies from one GitHub issue. */
export interface GitHubIssue {
	readonly number: number;
	readonly title: string;
	readonly body: string;
	readonly labels: readonly string[];
	/** Logins. */
	readonly assignees: readonly string[];
	readonly state: "open" | "closed";
	/** The issue's page on GitHub. */
	readonly url: string;
	/** When the issue last changed on GitHub. */
	readonly updatedAt: string;
}

/** A pull request as Honeypot reads it. `merged` is a closed pull request that GitHub merged. */
export interface GitHubPullRequest {
	readonly number: number;
	/** The pull request's page on GitHub. */
	readonly url: string;
	readonly state: "open" | "closed" | "merged";
}

/** What Honeypot sends to open a pull request from a branch of the same repo. */
export interface NewPullRequest {
	readonly head: string;
	readonly base: string;
	readonly title: string;
	readonly body: string;
}

/** Why GitHub could not be read or written. `auth_expired` and `rate_limited` hold for every repo until someone acts or time passes. */
export type GitHubFailure =
	| { readonly reason: "auth_expired"; readonly message: string }
	| {
			readonly reason: "rate_limited";
			readonly message: string;
			/** When GitHub says the limit resets. */
			readonly retryAt?: string;
	  }
	| { readonly reason: "repo_unreadable"; readonly message: string }
	| { readonly reason: "github_unavailable"; readonly message: string };

export type GitHubRead<T> =
	| { readonly ok: true; readonly value: T }
	| { readonly ok: false; readonly failure: GitHubFailure };

/** Why a push or a new pull request failed. `rejected` holds GitHub's or git's own words for a refused change, such as a pull request that already exists. */
export type GitHubWriteFailure =
	| GitHubFailure
	| { readonly reason: "rejected"; readonly message: string };

export type GitHubWrite<T> =
	| { readonly ok: true; readonly value: T }
	| { readonly ok: false; readonly failure: GitHubWriteFailure };

export interface GitHub {
	/**
	 * Looks up every repo in parallel and returns each with GitHub's casing and
	 * default branch, deduped. Throws `repo_unavailable` naming each repo GitHub
	 * will not show the token, or `github_unavailable` when GitHub's answer is
	 * unknown, which wins because it leaves the other repos unknown too.
	 */
	resolve(
		names: readonly [RepoName, ...RepoName[]],
	): Promise<[GitHubRepoRef, ...GitHubRepoRef[]]>;
	/** Every open issue of the repo, from every page, without its pull requests. It never throws and never writes to GitHub. `signal` ends it early as `github_unavailable`. */
	openIssues(
		repo: RepoName,
		signal?: AbortSignal,
	): Promise<GitHubRead<GitHubIssue[]>>;
	/** One issue by number. `undefined` means GitHub no longer shows it: it was deleted or transferred, or the token cannot read it. */
	issue(
		repo: RepoName,
		number: number,
		signal?: AbortSignal,
	): Promise<GitHubRead<GitHubIssue | undefined>>;
	/**
	 * Pushes `commit` from the clone at `gitDir` to `branch` of the repo on the GitHub host, with the server's own
	 * sign-in. It never forces, so a branch that holds commits `commit` lacks stays as it is and the push fails.
	 * Pushing a commit the branch already has changes nothing and succeeds.
	 */
	push(input: {
		readonly gitDir: string;
		readonly commit: string;
		readonly repo: RepoName;
		readonly branch: string;
		readonly signal?: AbortSignal;
	}): Promise<GitHubWrite<undefined>>;
	/** The pull request from `branch` of the repo into any base, open or not. `undefined` means there is none. */
	findPullRequest(
		repo: RepoName,
		branch: string,
		signal?: AbortSignal,
	): Promise<GitHubRead<GitHubPullRequest | undefined>>;
	/** Opens a pull request. When one from the same branch already exists, GitHub refuses with `rejected`. */
	openPullRequest(
		repo: RepoName,
		input: NewPullRequest,
		signal?: AbortSignal,
	): Promise<GitHubWrite<GitHubPullRequest>>;
	/** One pull request by number. `undefined` means GitHub no longer shows it. */
	pullRequest(
		repo: RepoName,
		number: number,
		signal?: AbortSignal,
	): Promise<GitHubRead<GitHubPullRequest | undefined>>;
}

const RepoResponse = z.object({
	name: z.string(),
	owner: z.object({ login: z.string() }),
	default_branch: z.string(),
});

const PullResponse = z.object({
	number: z.number().int().positive(),
	html_url: z.string(),
	state: z.enum(["open", "closed"]),
	merged_at: z.string().nullish(),
});

const IssueResponse = z.object({
	number: z.number().int().positive(),
	title: z.string(),
	body: z.string().nullish(),
	labels: z.array(z.union([z.string(), z.object({ name: z.string() })])),
	assignees: z.array(z.object({ login: z.string() })).nullish(),
	state: z.enum(["open", "closed"]),
	html_url: z.string(),
	updated_at: z.iso.datetime(),
	repository_url: z.string().optional(),
	pull_request: z.unknown().optional(),
});

type Answer =
	| { readonly kind: "ok"; readonly response: Response }
	/** 404, 403 and 410: GitHub will not show this to the token, or it is gone. */
	| { readonly kind: "unreadable"; readonly status: number }
	| { readonly kind: "unauthorized"; readonly message: string }
	/** 422: GitHub understood the request and refused it. */
	| { readonly kind: "rejected"; readonly message: string }
	| {
			readonly kind: "rate_limited";
			readonly message: string;
			readonly retryAt?: string;
	  }
	| { readonly kind: "unknown"; readonly message: string };

const timeoutMs = 10_000;
const issuesPerPage = 100;
/** 10,000 open issues. Past it a `next` link that never ends would loop forever. */
const maxIssuePages = 100;
const noToken = "no GitHub token: set GITHUB_TOKEN or run gh auth login";

export function createGitHub(config: GitHubConfig): GitHub {
	const root = config.apiUrl.href.endsWith("/")
		? config.apiUrl
		: new URL(`${config.apiUrl.href}/`);
	const serverRoot = config.serverUrl.href.endsWith("/")
		? config.serverUrl
		: new URL(`${config.serverUrl.href}/`);
	let token = config.token;

	/** Takes the token out of text that git or GitHub wrote, in case either ever echoes it. */
	const redact = (text: string): string =>
		token === undefined
			? text
			: text
					.replaceAll(token, "***")
					.replaceAll(
						Buffer.from(`x-access-token:${token}`).toString("base64"),
						"***",
					);

	const reload = async (): Promise<boolean> => {
		const next = await config.reloadToken?.().catch(() => undefined);
		if (next === undefined || next === token) return false;
		token = next;
		return true;
	};

	const send = async (
		url: URL,
		bearer: string,
		signal: AbortSignal | undefined,
		body: object | undefined,
	): Promise<Answer> => {
		let response: Response;
		try {
			response = await fetch(url, {
				...(body === undefined
					? {}
					: { method: "POST", body: JSON.stringify(body) }),
				headers: {
					accept: "application/vnd.github+json",
					authorization: `Bearer ${bearer}`,
					"user-agent": "honeypot",
					"x-github-api-version": "2022-11-28",
				},
				signal: AbortSignal.any([
					AbortSignal.timeout(timeoutMs),
					...(signal === undefined ? [] : [signal]),
				]),
			});
		} catch (error) {
			return {
				kind: "unknown",
				message: `GitHub could not be reached (${error instanceof Error ? error.message : String(error)})`,
			};
		}
		if (response.ok) return { kind: "ok", response };
		const message = await response.text();
		// A secondary rate limit is a 403 that may carry neither rate limit
		// header, so GitHub's message is the only sign of it.
		const rateLimited =
			response.status === 429 ||
			(response.status === 403 &&
				(response.headers.get("x-ratelimit-remaining") === "0" ||
					/rate limit/i.test(message)));
		if (rateLimited) {
			const reset = Number(response.headers.get("x-ratelimit-reset"));
			const retryAt =
				Number.isFinite(reset) && reset > 0
					? new Date(reset * 1000).toISOString()
					: undefined;
			return {
				kind: "rate_limited",
				message: `GitHub rate limit reached${retryAt === undefined ? "" : `, retry after ${retryAt}`}`,
				...(retryAt === undefined ? {} : { retryAt }),
			};
		}
		// 404 is GitHub's answer for a missing repo and for a private one the
		// token cannot see. 403 here is an org's SSO or a fine-grained token's scope.
		if ([404, 403, 410].includes(response.status)) {
			return { kind: "unreadable", status: response.status };
		}
		if (response.status === 401) {
			return { kind: "unauthorized", message: "GitHub rejected the token" };
		}
		if (response.status === 422) {
			return { kind: "rejected", message: rejection(message) };
		}
		return {
			kind: "unknown",
			message: `GitHub answered ${response.status} for ${url.pathname.replace(root.pathname, "")}`,
		};
	};

	/** Sends with the token, and once more when a reloaded sign-in gives a different one. A `body` makes it a POST. */
	const request = async (
		url: URL,
		signal?: AbortSignal,
		body?: object,
	): Promise<Answer> => {
		if (token === undefined && !(await reload())) {
			return { kind: "unauthorized", message: noToken };
		}
		const answer = await send(url, token ?? "", signal, body);
		if (answer.kind !== "unauthorized" || !(await reload())) return answer;
		return send(url, token ?? "", signal, body);
	};

	const failure = (
		answer: Exclude<Answer, { kind: "ok" }>,
		repo: RepoName,
	): GitHubFailure => {
		switch (answer.kind) {
			case "unauthorized":
				return { reason: "auth_expired", message: answer.message };
			case "rate_limited":
				return {
					reason: "rate_limited",
					message: answer.message,
					...(answer.retryAt === undefined ? {} : { retryAt: answer.retryAt }),
				};
			case "unreadable":
				return {
					reason: "repo_unreadable",
					message: `GitHub has no repo ${repo} with issues that this token can read`,
				};
			case "rejected":
			case "unknown":
				return { reason: "github_unavailable", message: answer.message };
		}
	};

	const pullFailure = (
		answer: Exclude<Answer, { kind: "ok" }>,
		repo: RepoName,
	): GitHubFailure =>
		answer.kind === "unreadable"
			? {
					reason: "repo_unreadable",
					message: `GitHub has no repo ${repo} where this token can open a pull request`,
				}
			: failure(answer, repo);

	const readPull = async (
		answer: Extract<Answer, { kind: "ok" }>,
		repo: RepoName,
	): Promise<GitHubRead<GitHubPullRequest>> => {
		const body = PullResponse.safeParse(
			await answer.response.json().catch(() => undefined),
		);
		if (!body.success) {
			return {
				ok: false,
				failure: {
					reason: "github_unavailable",
					message: `GitHub's answer for a pull request of ${repo} was not in the expected shape`,
				},
			};
		}
		return { ok: true, value: toPull(body.data) };
	};

	const garbled = (repo: RepoName): GitHubFailure => ({
		reason: "github_unavailable",
		message: `GitHub's answer for ${repo} issues was not in the expected shape`,
	});

	return {
		async resolve(names) {
			if (token === undefined && !(await reload())) throw unavailable(noToken);
			const lookups = await Promise.all(
				names.map(async (name) => ({
					name,
					answer: await request(new URL(`repos/${name}`, root)),
				})),
			);
			const unknown = lookups.find(
				({ answer }) => answer.kind !== "ok" && answer.kind !== "unreadable",
			);
			if (
				unknown &&
				unknown.answer.kind !== "ok" &&
				unknown.answer.kind !== "unreadable"
			) {
				throw unavailable(unknown.answer.message);
			}
			const unreadable = lookups.flatMap(({ name, answer }) =>
				answer.kind === "unreadable" ? [name] : [],
			);
			if (unreadable.length > 0) {
				const noun = unreadable.length === 1 ? "repo" : "repos";
				throw new ApiError({
					code: "repo_unavailable",
					message: `GitHub has no ${noun} ${unreadable.join(", ")} that this token can read`,
					repos: unreadable,
				});
			}
			const found = new Map<RepoKey, GitHubRepoRef>();
			for (const { answer } of lookups) {
				if (answer.kind !== "ok") continue;
				const body = RepoResponse.parse(await answer.response.json());
				const repo: GitHubRepoRef = {
					kind: "github",
					owner: body.owner.login,
					name: body.name,
					defaultBranch: body.default_branch,
				};
				found.set(repoKey(repo), repo);
			}
			const [first, ...rest] = found.values();
			if (!first)
				throw new Error("resolve found no repos for a non-empty list");
			return [first, ...rest];
		},

		async openIssues(repo, signal) {
			const issues: GitHubIssue[] = [];
			let url: URL | undefined = new URL(
				`repos/${repo}/issues?state=open&per_page=${issuesPerPage}`,
				root,
			);
			for (let page = 0; url !== undefined; page++) {
				if (page === maxIssuePages) {
					return {
						ok: false,
						failure: {
							reason: "github_unavailable",
							message: `${repo} has more than ${maxIssuePages * issuesPerPage} open issues, which is more than Honeypot syncs`,
						},
					};
				}
				const answer = await request(url, signal);
				if (answer.kind !== "ok") {
					return { ok: false, failure: failure(answer, repo) };
				}
				const body = z
					.array(IssueResponse)
					.safeParse(await answer.response.json().catch(() => undefined));
				if (!body.success) return { ok: false, failure: garbled(repo) };
				// GitHub lists a pull request as an issue with a `pull_request` key.
				for (const item of body.data) {
					if (item.pull_request === undefined) issues.push(toIssue(item));
				}
				url = nextPage(answer.response, root);
			}
			return { ok: true, value: issues };
		},

		async issue(repo, number, signal) {
			const answer = await request(
				new URL(`repos/${repo}/issues/${number}`, root),
				signal,
			);
			if (answer.kind === "unreadable") return { ok: true, value: undefined };
			if (answer.kind !== "ok") {
				return { ok: false, failure: failure(answer, repo) };
			}
			const body = IssueResponse.safeParse(
				await answer.response.json().catch(() => undefined),
			);
			if (!body.success) return { ok: false, failure: garbled(repo) };
			if (body.data.number !== number || body.data.pull_request !== undefined) {
				return { ok: true, value: undefined };
			}
			if (!answer.response.redirected) {
				return { ok: true, value: toIssue(body.data) };
			}
			// fetch followed a redirect. A renamed repo leaves one and still holds the issue.
			// A transferred issue leaves one too, and it lands on another repo's issue.
			const home = await request(new URL(`repos/${repo}`, root), signal);
			if (home.kind !== "ok") {
				return { ok: false, failure: failure(home, repo) };
			}
			const current = RepoResponse.safeParse(
				await home.response.json().catch(() => undefined),
			);
			if (!current.success) return { ok: false, failure: garbled(repo) };
			const fullName = `${current.data.owner.login}/${current.data.name}`;
			const stayed = body.data.repository_url
				?.toLowerCase()
				.endsWith(`/repos/${fullName.toLowerCase()}`);
			return { ok: true, value: stayed ? toIssue(body.data) : undefined };
		},

		async push({ gitDir, commit, repo, branch, signal }) {
			const url = new URL(`${repo}.git`, serverRoot);
			const pushed = async (): Promise<GitHubWrite<undefined>> => {
				// The sign-in goes in an environment variable of Honeypot's own git, scoped to the GitHub host, and never
				// on a command line, in a remote URL, or in a file. No credential helper runs, so a failed sign-in fails.
				const auth: Record<string, string> =
					url.protocol === "file:"
						? {}
						: {
								"credential.helper": "",
								[`http.${serverRoot.origin}/.extraHeader`]: `Authorization: Basic ${Buffer.from(`x-access-token:${token ?? ""}`).toString("base64")}`,
							};
				try {
					await git(
						gitDir,
						[
							"push",
							"--quiet",
							"--no-verify",
							url.href,
							`${commit}:refs/heads/${branch}`,
						],
						{
							...(signal === undefined ? {} : { signal }),
							config: {
								...auth,
								"http.lowSpeedLimit": "1000",
								"http.lowSpeedTime": "60",
							},
						},
					);
					return { ok: true, value: undefined };
				} catch (error) {
					const said =
						error instanceof GitError
							? error.stderr
									.split("\n")
									.filter((line) => /^(fatal|error|remote|\s*!)/.test(line))
									.join(" ")
							: "";
					const message = redact(
						said || (error instanceof Error ? error.message : String(error)),
					);
					return {
						ok: false,
						failure: /authentication|could not read username|\b40[13]\b/i.test(
							message,
						)
							? {
									reason: "auth_expired",
									message: `GitHub refused Honeypot's sign-in for the push: ${message}`,
								}
							: /\[rejected\]|non-fast-forward|fetch first/i.test(message)
								? {
										reason: "rejected",
										message: `${branch} on GitHub holds commits that this run does not have, and Honeypot never force-pushes`,
									}
								: {
										reason: "github_unavailable",
										message: `the push to ${repo} failed: ${message}`,
									},
					};
				}
			};
			if (
				url.protocol !== "file:" &&
				token === undefined &&
				!(await reload())
			) {
				return {
					ok: false,
					failure: { reason: "auth_expired", message: noToken },
				};
			}
			const first = await pushed();
			if (
				first.ok ||
				first.failure.reason !== "auth_expired" ||
				!(await reload())
			) {
				return first;
			}
			return pushed();
		},

		async findPullRequest(repo, branch, signal) {
			const [owner] = repo.split("/");
			const url = new URL(`repos/${repo}/pulls`, root);
			url.searchParams.set("head", `${owner}:${branch}`);
			url.searchParams.set("state", "all");
			const answer = await request(url, signal);
			if (answer.kind !== "ok") {
				return { ok: false, failure: pullFailure(answer, repo) };
			}
			const body = z
				.array(PullResponse)
				.safeParse(await answer.response.json().catch(() => undefined));
			if (!body.success) {
				return {
					ok: false,
					failure: {
						reason: "github_unavailable",
						message: `GitHub's answer for the pull requests of ${repo} was not in the expected shape`,
					},
				};
			}
			const [first] = body.data;
			return { ok: true, value: first && toPull(first) };
		},

		async openPullRequest(repo, input, signal) {
			const answer = await request(
				new URL(`repos/${repo}/pulls`, root),
				signal,
				input,
			);
			if (answer.kind === "rejected") {
				return {
					ok: false,
					failure: { reason: "rejected", message: answer.message },
				};
			}
			if (answer.kind !== "ok") {
				return { ok: false, failure: pullFailure(answer, repo) };
			}
			return readPull(answer, repo);
		},

		async pullRequest(repo, number, signal) {
			const answer = await request(
				new URL(`repos/${repo}/pulls/${number}`, root),
				signal,
			);
			if (answer.kind === "unreadable") return { ok: true, value: undefined };
			if (answer.kind !== "ok") {
				return { ok: false, failure: pullFailure(answer, repo) };
			}
			return readPull(answer, repo);
		},
	};
}

function toPull(item: z.infer<typeof PullResponse>): GitHubPullRequest {
	return {
		number: item.number,
		url: item.html_url,
		state: item.merged_at ? "merged" : item.state,
	};
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

/** GitHub's own words for a 422: its message, then the message of each error it lists. */
function rejection(text: string): string {
	const body = z
		.object({
			message: z.string().optional(),
			errors: z
				.array(
					z.union([z.string(), z.object({ message: z.string().optional() })]),
				)
				.optional(),
		})
		.safeParse(parseJson(text));
	if (!body.success) return `GitHub refused the request: ${text.slice(0, 200)}`;
	const details = (body.data.errors ?? []).flatMap((error) =>
		typeof error === "string" ? [error] : error.message ? [error.message] : [],
	);
	return ["GitHub refused the request", body.data.message, ...details]
		.filter(Boolean)
		.join(": ");
}

function toIssue(item: z.infer<typeof IssueResponse>): GitHubIssue {
	return {
		number: item.number,
		title: item.title,
		body: item.body ?? "",
		labels: item.labels.map((label) =>
			typeof label === "string" ? label : label.name,
		),
		assignees: (item.assignees ?? []).map((assignee) => assignee.login),
		state: item.state,
		url: item.html_url,
		updatedAt: new Date(item.updated_at).toISOString(),
	};
}

/** The `next` page GitHub names in its Link header, and only when it is on the API's own host, because the request carries the token. */
function nextPage(response: Response, root: URL): URL | undefined {
	const link = response.headers.get("link") ?? "";
	const match = /<([^>]+)>;\s*rel="next"/.exec(link);
	if (!match?.[1]) return undefined;
	const next = new URL(match[1], root);
	return next.origin === root.origin ? next : undefined;
}

function unavailable(message: string): ApiError {
	return new ApiError({ code: "github_unavailable", message });
}

export async function loadGitHubToken(
	env: NodeJS.ProcessEnv,
): Promise<string | undefined> {
	if (env.GITHUB_TOKEN) return env.GITHUB_TOKEN;
	try {
		const { stdout } = await promisify(execFile)("gh", ["auth", "token"]);
		return stdout.trim() || undefined;
	} catch {
		return undefined;
	}
}
