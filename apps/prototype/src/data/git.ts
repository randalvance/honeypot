/**
 * A mock Git and GitHub for the workspace folders, with the calls real ones would
 * need: a repo's status, its commits, one file's diff, and the pull requests
 * raised from a branch. It reads the same in-memory disks as `files.ts`, so the
 * Git view and the Files view always describe the same folders. Read-only:
 * nothing here commits, pushes or merges.
 */
import {
	type Check,
	countDiff,
	type DiffChange,
	type DiffViewContent,
	diffLines,
	type FileChange,
} from "@primepaw/ui";

import {
	diskParts,
	type FileVersion,
	fileVersions,
	formatBytes,
	gitChanges,
	watchFiles,
} from "./files";

const wait = (ms: number) =>
	new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const between = (min: number, max: number) => min + Math.random() * (max - min);
const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const now = Date.now();

/* ── Repos ────────────────────────────────────────────────────────────── */

const WEB = "~/dev/primepaw/web";
const SHARED_UI = "~/dev/primepaw/shared-ui";
const API = "~/dev/primepaw/api";
const INFRA = "~/dev/primepaw/infra";
const DESIGN = "~/dev/primepaw/design-system";

interface RepoFacts {
	/** `owner/name` on GitHub. */
	github: string;
	/** False when the app has no access to it: pull requests can't be read. */
	connected: boolean;
	/** The branch the folder itself is on. */
	branch: string;
	defaultBranch: string;
}

// A folder that isn't listed here isn't a Git repository.
const repos: Record<string, RepoFacts> = {
	[WEB]: {
		github: "primepaw/web",
		connected: true,
		branch: "main",
		defaultBranch: "main",
	},
	[SHARED_UI]: {
		github: "primepaw/shared-ui",
		connected: true,
		branch: "main",
		defaultBranch: "main",
	},
	[API]: {
		github: "primepaw/api",
		connected: true,
		branch: "main",
		defaultBranch: "main",
	},
	[INFRA]: {
		github: "primepaw/infra",
		connected: false,
		branch: "main",
		defaultBranch: "main",
	},
	[DESIGN]: {
		github: "primepaw/design-system",
		connected: true,
		branch: "main",
		defaultBranch: "main",
	},
};

/* ── Commits ──────────────────────────────────────────────────────────── */

interface ScriptedCommit {
	sha: string;
	subject: string;
	/** An agent's id, or a person's name. */
	by: string;
	/** How long ago, in ms. */
	ago: number;
	paths: string[];
}

// What agents committed on a worktree's branch, newest first. Each file is touched by one commit.
const branchCommits: Record<string, ScriptedCommit[]> = {
	[`${WEB}#fix/flaky-checkout`]: [
		{
			sha: "9c41e7a",
			subject: "Retake the checkout snapshot and update the lockfile",
			by: "tester",
			ago: 9 * MIN,
			paths: ["e2e/__screenshots__/checkout-total.png", "pnpm-lock.yaml"],
		},
		{
			sha: "4be09d2",
			subject: "Move the orders fixture and drop the retry helper",
			by: "tester",
			ago: 14 * MIN,
			paths: ["e2e/fixtures/orders-with-tax.json", "e2e/support/retry.ts"],
		},
		{
			sha: "71f3ac8",
			subject: "Wait for the tax response before reading the total",
			by: "tester",
			ago: 22 * MIN,
			paths: ["e2e/checkout.spec.ts", "playwright.config.ts"],
		},
		{
			sha: "e02b6d5",
			subject: "Add a network throttling helper for e2e",
			by: "tester",
			ago: 31 * MIN,
			paths: ["e2e/support/throttle.ts"],
		},
	],
	[`${API}#fix/orders-index`]: [
		{
			sha: "3d8a1f6",
			subject: "Restore idx_orders_customer_created",
			by: "coder",
			ago: 2 * MIN,
			paths: ["db/migrations/0088_restore_orders_customer_created_idx.sql"],
		},
	],
};

// The recent history of each folder's own branch.
const folderCommits: Record<string, ScriptedCommit[]> = {
	[WEB]: [
		{
			sha: "b7e2c90",
			subject: "Add an Appearance section to settings (#1431)",
			by: "coder",
			ago: 5 * HOUR,
			paths: [
				"src/app/settings/appearance.tsx",
				"src/lib/theme.ts",
				"src/components/ThemeToggle.tsx",
			],
		},
		{
			sha: "58a1d3e",
			subject: "Fix the cookie banner overlapping the cart drawer (#1428)",
			by: "coder",
			ago: 1 * DAY + 2 * HOUR,
			paths: ["src/components/CartDrawer.tsx", "src/app/globals.css"],
		},
		{
			sha: "c3f9047",
			subject: "Upgrade Playwright to 1.65",
			by: "Mina Okafor",
			ago: 2 * DAY,
			paths: ["package.json", "playwright.config.ts"],
		},
		{
			sha: "0a6d5b2",
			subject: "Show tax in the order summary (#1417)",
			by: "coder",
			ago: 3 * DAY + 4 * HOUR,
			paths: [
				"src/checkout/OrderSummary.tsx",
				"src/checkout/tax.ts",
				"src/checkout/useOrderTotal.ts",
			],
		},
		{
			sha: "e91b77c",
			subject: "Format prices with the customer's currency",
			by: "Dario Leal",
			ago: 4 * DAY,
			paths: ["src/lib/currency.ts", "src/components/PriceTag.tsx"],
		},
		{
			sha: "2fd08a4",
			subject: "Sign in once per e2e worker",
			by: "tester",
			ago: 6 * DAY,
			paths: ["e2e/support/auth.ts", "e2e/cart.spec.ts"],
		},
		{
			sha: "8c4e1b9",
			subject: "Document the e2e commands in the README",
			by: "Mina Okafor",
			ago: 8 * DAY,
			paths: ["README.md"],
		},
		{
			sha: "a53c6f0",
			subject: "Add search e2e coverage (#1396)",
			by: "tester",
			ago: 11 * DAY,
			paths: ["e2e/search.spec.ts"],
		},
	],
	[SHARED_UI]: [
		{
			sha: "6ab2f71",
			subject: "Add a warning tone to Badge",
			by: "Dario Leal",
			ago: 3 * DAY,
			paths: ["src/Badge.tsx", "src/tokens.css"],
		},
		{
			sha: "d10e9c3",
			subject: "Export Toast from the index",
			by: "coder",
			ago: 9 * DAY,
			paths: ["src/index.ts"],
		},
	],
	[API]: [
		{
			sha: "7a90c12",
			subject: "Add fulfillment status to orders (#1444)",
			by: "coder",
			ago: 3 * DAY,
			paths: [
				"db/migrations/0087_add_fulfillment_status.sql",
				"internal/orders/query.go",
			],
		},
		{
			sha: "be4417d",
			subject: "Limit login attempts per IP",
			by: "coder",
			ago: 5 * DAY,
			paths: [
				"internal/middleware/login_limiter.go",
				"internal/gateway/router.go",
			],
		},
		{
			sha: "1c8f3a5",
			subject: "Return newest orders first",
			by: "Priya Raman",
			ago: 8 * DAY,
			paths: ["internal/orders/query.go", "internal/orders/query_test.go"],
		},
		{
			sha: "f26b0e8",
			subject: "Add a request id to every log line",
			by: "Priya Raman",
			ago: 12 * DAY,
			paths: ["internal/middleware/request_id.go"],
		},
	],
	[INFRA]: [
		{
			sha: "40d7be1",
			subject: "Tag preview stacks with their pull request",
			by: "Sam Whitlock",
			ago: 6 * DAY,
			paths: [
				"modules/preview-stack/main.tf",
				"modules/preview-stack/variables.tf",
			],
		},
		{
			sha: "9e15a27",
			subject: "Raise the orders database to db.r7g.large",
			by: "Sam Whitlock",
			ago: 15 * DAY,
			paths: ["modules/rds/main.tf"],
		},
	],
	[DESIGN]: [
		{
			sha: "5b3c8d4",
			subject: "Round Button corners with the radius token",
			by: "Dario Leal",
			ago: 4 * DAY,
			paths: ["src/components/Button.tsx", "src/tokens/radii.css"],
		},
	],
};

/* ── Status ───────────────────────────────────────────────────────────── */

export interface GitFile {
	path: string;
	/** A renamed file's old path. */
	previousPath?: string;
	change: DiffChange;
	additions: number;
	deletions: number;
}

export interface GitCommit {
	sha: string;
	subject: string;
	/** An agent's id, or a person's name. */
	by: string;
	at: number;
	files: GitFile[];
}

export interface GitStatus {
	repo: true;
	branch: string;
	/** The branch this one started from, when it isn't the default branch itself. */
	base?: string;
	/** Commits on the branch that the base doesn't have, and the other way round. */
	ahead: number;
	behind: number;
	/** `owner/name` on GitHub. */
	github: string;
	uncommitted: GitFile[];
	committed: GitFile[];
	/** Newest first. */
	commits: GitCommit[];
}

export type GitInfo = GitStatus | { repo: false };

/** Where a diff reads its two versions from. */
export type DiffScope = "work" | "branch" | `c-${string}`;

const lines = (version: FileVersion) =>
	version?.type === "text" ? version.text : "";

/** Line counts for a change. Pictures, binaries and files too large to read have none. */
function sizeOf(before: FileVersion, after: FileVersion) {
	if ((before && before.type !== "text") || (after && after.type !== "text")) {
		// A stand-in for the lockfile, whose real diff nobody has read yet.
		const large = before?.type === "large" || after?.type === "large";
		return large
			? { additions: 2406, deletions: 2406 }
			: { additions: 0, deletions: 0 };
	}
	return countDiff(diffLines(lines(before), lines(after)));
}

/**
 * An earlier version of a text, made by taking a few lines out and changing one,
 * so a commit in a folder's history has something real to show. The same text
 * and seed always give the same result.
 */
function earlier(text: string, seed: string) {
	const all = text.split("\n");
	if (all.length < 4) return "";
	let h = 7;
	for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
	const from = 1 + (h % Math.max(1, all.length - 3));
	const take = 1 + (h % 3);
	const kept = [...all.slice(0, from), ...all.slice(from + take)];
	const at = (h >>> 3) % kept.length;
	if (kept[at]?.trim())
		kept[at] = kept[at].replace(/\S+$/, (word) =>
			word.length > 2 ? word.slice(0, -1) : `${word}_`,
		);
	return kept.join("\n");
}

/** The two versions a diff compares, and what kind of change that makes it. */
function versionsFor(
	diskId: string,
	scope: DiffScope,
	path: string,
): {
	before: FileVersion;
	after: FileVersion;
	previousPath?: string;
	change: DiffChange;
} | null {
	const { branch } = diskParts(diskId);
	const changes = gitChanges(diskId);

	if (scope === "work") {
		const entry = changes.uncommitted.find((c) => c.path === path);
		if (!entry) return null;
		const { head, work } = fileVersions(diskId, path);
		return { before: head, after: work, change: entry.change };
	}

	const committed = changes.committed.find((c) => c.path === path);
	if (
		scope === "branch" ||
		(branch && branchCommits[diskId]?.some((c) => `c-${c.sha}` === scope))
	) {
		if (!committed) return null;
		const { base, head } = fileVersions(diskId, path, committed.previousPath);
		return {
			before: base,
			after: head,
			previousPath: committed.previousPath,
			change: committed.change,
		};
	}

	// A commit in the folder's own history.
	const commit = folderCommits[diskParts(diskId).folder]?.find(
		(c) => `c-${c.sha}` === scope,
	);
	if (!commit?.paths.includes(path)) return null;
	const { head } = fileVersions(diskId, path);
	if (head?.type !== "text")
		return { before: head, after: head, change: "modified" };
	const before = earlier(head.text, `${commit.sha}:${path}`);
	return {
		before: before ? { ...head, text: before } : null,
		after: head,
		change: before ? "modified" : "added",
	};
}

const gitFile = (
	diskId: string,
	scope: DiffScope,
	path: string,
): GitFile | null => {
	const v = versionsFor(diskId, scope, path);
	return v
		? {
				path,
				previousPath: v.previousPath,
				change: v.change,
				...sizeOf(v.before, v.after),
			}
		: null;
};

const present = <T>(value: T | null): value is T => value !== null;

// Scripted failures, so those states can be seen. Each happens once, then the retry works.
const failOnce = new Set([
	`diff:${WEB}#fix/flaky-checkout|branch|playwright.config.ts`,
	`prs:${API}@main`,
]);
const failed = (key: string) => failOnce.delete(key);

/** A repo's branch, how far it is from its base, what has changed and its commits. */
export async function gitStatus(diskId: string): Promise<GitInfo> {
	await wait(between(220, 480));
	const { folder, branch } = diskParts(diskId);
	const facts = repos[folder];
	if (!facts) return { repo: false };
	const changes = gitChanges(diskId);
	const scripted = branch
		? (branchCommits[diskId] ?? [])
		: (folderCommits[folder] ?? []);
	const commits = scripted.map(
		(c): GitCommit => ({
			sha: c.sha,
			subject: c.subject,
			by: c.by,
			at: now - c.ago,
			files: c.paths
				.map((p) => gitFile(diskId, `c-${c.sha}`, p))
				.filter(present),
		}),
	);
	return {
		repo: true,
		branch: branch ?? facts.branch,
		base: branch ? facts.defaultBranch : undefined,
		ahead: branch ? commits.length : 0,
		// main has moved on since the flaky-checkout branch was cut.
		behind: branch === "fix/flaky-checkout" ? 2 : 0,
		github: facts.github,
		uncommitted: changes.uncommitted
			.map((c) => gitFile(diskId, "work", c.path))
			.filter(present),
		committed: changes.committed
			.map((c) => gitFile(diskId, "branch", c.path))
			.filter(present),
		commits,
	};
}

/* ── Diffs ────────────────────────────────────────────────────────────── */

export interface DiffData {
	path: string;
	previousPath?: string;
	change: DiffChange;
	/** What is compared, in a few words. */
	comparison: string;
	content: DiffViewContent;
}

/** The change went away: it was committed, reverted, or its commit isn't in this repo. */
export class DiffGoneError extends Error {}

/** A stand-in for a lockfile's diff: long, regular and dull, as the real thing is. */
function lockfile(version: "before" | "after") {
	const out = [
		"lockfileVersion: '9.0'",
		"",
		"importers:",
		"  .:",
		"    dependencies:",
	];
	for (let i = 0; i < 140; i++) {
		const bumped = version === "after" && i % 3 === 0;
		out.push(
			`  /@scope/package-${String(i).padStart(3, "0")}@${bumped ? "2.4.1" : "2.4.0"}:`,
		);
		out.push(
			`    resolution: {integrity: sha512-${(i * 2654435761 + (bumped ? 97 : 0)).toString(36).padStart(12, "0")}}`,
		);
		out.push("    engines: {node: '>=20'}");
	}
	return `${out.join("\n")}\n`;
}

const picture = (
	v: Extract<FileVersion, { type: "image" }>,
	name: string,
	when: string,
) => ({
	src: v.src,
	alt: `${name}, ${when}`,
	width: v.width,
	height: v.height,
	size: formatBytes(v.bytes),
});

/**
 * One file's diff. `scope` says what is compared: `work` is the last commit
 * against the file as it is now, `branch` is the branch point against the last
 * commit, and `c-<sha>` is what one commit did to the file.
 */
export async function diffOf(
	diskId: string,
	scope: DiffScope,
	path: string,
	opts: { loadLarge?: boolean } = {},
): Promise<DiffData> {
	await wait(opts.loadLarge ? 1100 : between(200, 520));
	if (failed(`diff:${diskId}|${scope}|${path}`))
		throw new Error("git diff didn't answer in time.");
	const v = versionsFor(diskId, scope, path);
	if (!v) throw new DiffGoneError("This change isn't there any more.");
	const { folder, branch } = diskParts(diskId);
	const facts = repos[folder];
	const comparison =
		scope === "work"
			? "Working tree vs HEAD"
			: scope === "branch"
				? `${branch} vs ${facts?.defaultBranch ?? "main"}`
				: `Commit ${scope.slice(2)}`;
	const name = path.split("/").pop() ?? path;
	const { before, after } = v;

	let content: DiffViewContent;
	if (before?.type === "image" || after?.type === "image") {
		content = {
			type: "image",
			before:
				before?.type === "image" ? picture(before, name, "before") : undefined,
			after:
				after?.type === "image" ? picture(after, name, "after") : undefined,
		};
	} else if (before?.type === "binary" || after?.type === "binary") {
		content = {
			type: "binary",
			before: before
				? formatBytes(before.type === "binary" ? before.bytes : 0)
				: undefined,
			after: after
				? formatBytes(after.type === "binary" ? after.bytes : 0)
				: undefined,
		};
	} else if (before?.type === "large" || after?.type === "large") {
		content = opts.loadLarge
			? {
					type: "text",
					before: lockfile("before"),
					after: lockfile("after"),
					language: "yaml",
				}
			: { type: "large", lines: 4812 };
	} else {
		const language =
			(after?.type === "text"
				? after.language
				: before?.type === "text"
					? before.language
					: "text") ?? "text";
		content = {
			type: "text",
			before: lines(before),
			after: lines(after),
			language,
		};
	}
	return {
		path,
		previousPath: v.previousPath,
		change: v.change,
		comparison,
		content,
	};
}

/* ── Pull requests ────────────────────────────────────────────────────── */

export type PullRequestState = "draft" | "open" | "merged" | "closed";
export type ReviewState =
	| "none"
	| "requested"
	| "approved"
	| "changes-requested";

export interface PullRequest {
	number: number;
	title: string;
	state: PullRequestState;
	/** `owner/name` on GitHub. */
	github: string;
	branch: string;
	base: string;
	url: string;
	/** The agent that raised it. */
	by: string;
	openedAt: number;
	/** When it merged or was closed. */
	endedAt?: number;
	review: ReviewState;
	/** Who is reviewing: an agent's id or a person's name. */
	reviewer?: string;
	checks: Check[];
	commits: number;
	files: number;
	additions: number;
	deletions: number;
	/** Why it was closed without merging. */
	closedNote?: string;
}

export type PullRequests =
	| { connected: true; github: string; items: PullRequest[] }
	/** The app can't read this repo on GitHub. */
	| { connected: false; github: string };

interface ScriptedPullRequest
	extends Omit<PullRequest, "url" | "github" | "openedAt" | "endedAt"> {
	folder: string;
	opened: number;
	ended?: number;
	/** Not raised yet: it appears once the agent says it has opened it. */
	hidden?: boolean;
}

const scripted: ScriptedPullRequest[] = [
	{
		folder: WEB,
		number: 1452,
		title: "Fix the flaky checkout total test",
		state: "open",
		branch: "fix/flaky-checkout",
		base: "main",
		by: "tester",
		opened: 0,
		review: "none",
		checks: [
			{ name: "typecheck", status: "running" },
			{ name: "unit", status: "running" },
			{ name: "e2e", status: "running" },
			{ name: "a11y", status: "running" },
		],
		commits: 4,
		files: 7,
		additions: 2454,
		deletions: 2441,
		hidden: true,
	},
	{
		folder: WEB,
		number: 1431,
		title: "Add an Appearance section to settings",
		state: "merged",
		branch: "feat/settings-theme",
		base: "main",
		by: "coder",
		opened: 9 * HOUR,
		ended: 5 * HOUR,
		review: "approved",
		reviewer: "reviewer",
		checks: [
			{ name: "typecheck", status: "passed", duration: "51s" },
			{ name: "unit", status: "passed", duration: "2m 09s" },
			{ name: "e2e", status: "passed", duration: "6m 14s" },
			{ name: "a11y", status: "passed", duration: "1m 28s" },
		],
		commits: 3,
		files: 6,
		additions: 187,
		deletions: 12,
	},
	{
		folder: WEB,
		number: 1427,
		title: "Add a dark mode toggle to the header",
		state: "closed",
		branch: "feat/settings-theme",
		base: "main",
		by: "coder",
		opened: 1 * DAY + 3 * HOUR,
		ended: 10 * HOUR,
		review: "changes-requested",
		reviewer: "reviewer",
		checks: [
			{ name: "typecheck", status: "passed", duration: "49s" },
			{ name: "unit", status: "passed", duration: "2m 02s" },
			{ name: "e2e", status: "failed", duration: "4m 37s" },
			{ name: "a11y", status: "skipped" },
		],
		commits: 2,
		files: 3,
		additions: 64,
		deletions: 5,
		closedNote:
			"Closed in favour of #1431, which puts the setting on its own page.",
	},
	{
		folder: API,
		number: 1453,
		title: "Restore idx_orders_customer_created",
		state: "open",
		branch: "fix/orders-index",
		base: "main",
		by: "coder",
		opened: 2 * MIN,
		review: "requested",
		reviewer: "reviewer",
		checks: [
			{ name: "lint", status: "passed", duration: "34s" },
			{ name: "unit", status: "passed", duration: "1m 47s" },
			{ name: "migration dry run", status: "failed", duration: "22s" },
			{ name: "integration", status: "skipped" },
		],
		commits: 1,
		files: 1,
		additions: 8,
		deletions: 0,
	},
];

const checkLog = (
	pr: Pick<PullRequest, "github" | "number">,
	check: Check,
): Check =>
	check.status === "running" || check.status === "skipped"
		? check
		: {
				...check,
				href: `https://github.com/${pr.github}/pull/${pr.number}/checks`,
			};

const published = (s: ScriptedPullRequest): PullRequest => {
	const facts = repos[s.folder];
	if (!facts) throw new Error(`No mock repo for ${s.folder}`);
	const github = facts.github;
	const { folder: _folder, opened, ended, hidden: _hidden, ...rest } = s;
	return {
		...rest,
		github,
		url: `https://github.com/${github}/pull/${s.number}`,
		openedAt: now - opened,
		endedAt: ended === undefined ? undefined : now - ended,
		checks: s.checks.map((c) => checkLog({ github, number: s.number }, c)),
	};
};

/** The pull requests raised from one branch of a repo, newest first. A folder that isn't a repo has none. */
export async function pullRequests(
	diskId: string,
	branch: string,
): Promise<PullRequests | null> {
	await wait(between(380, 760));
	const { folder } = diskParts(diskId);
	const facts = repos[folder];
	if (!facts) return null;
	if (!facts.connected) return { connected: false, github: facts.github };
	if (failed(`prs:${folder}@${branch}`))
		throw new Error("GitHub didn't answer: 502 Bad Gateway.");
	const items = scripted
		.filter((s) => s.folder === folder && s.branch === branch && !s.hidden)
		.map(published);
	return {
		connected: true,
		github: facts.github,
		items: items.sort((a, b) => b.number - a.number),
	};
}

/** The numbers of the pull requests a branch has, or will have: what a "PR #1452" in a conversation can point at. */
export function pullRequestNumbers(
	folder: string | undefined,
	branch: string | undefined,
): number[] {
	if (!folder || !branch) return [];
	return scripted
		.filter((s) => s.folder === folder && s.branch === branch)
		.map((s) => s.number);
}

/* ── Watching: GitHub moving while you look ───────────────────────────── */

export interface GitEvent {
	/** The folder whose repo it happened in, and the branch. */
	folder: string;
	branch: string;
	number: number;
	what: "opened" | "check" | "checks-finished" | "review";
}

const watchers = new Set<(event: GitEvent) => void>();

/** Hear about pull requests being opened, their checks moving and reviews arriving, as a webhook would report them. */
export function watchGit(onEvent: (event: GitEvent) => void) {
	watchers.add(onEvent);
	return () => {
		watchers.delete(onEvent);
	};
}

const emit = (s: ScriptedPullRequest, what: GitEvent["what"]) => {
	for (const w of watchers)
		w({ folder: s.folder, branch: s.branch, number: s.number, what });
};

const durations: Record<string, string> = {
	typecheck: "47s",
	unit: "2m 11s",
	e2e: "6m 20s",
	a11y: "1m 33s",
};

/**
 * The agent has raised a pull request it was working towards. It shows up with
 * its checks running; they finish one by one, and then the review arrives.
 */
export function raisePullRequest(number: number) {
	const pr = scripted.find((s) => s.number === number);
	if (!pr?.hidden) return;
	pr.hidden = false;
	// `opened` is "how long before `now`", so a request raised later is a negative age.
	pr.opened = -(Date.now() - now);
	emit(pr, "opened");
	const order = ["typecheck", "unit", "a11y", "e2e"];
	order.forEach((name, i) => {
		window.setTimeout(
			() => {
				pr.checks = pr.checks.map((c) =>
					c.name === name
						? { name, status: "passed", duration: durations[name] }
						: c,
				);
				emit(pr, i === order.length - 1 ? "checks-finished" : "check");
			},
			6000 + i * 5000,
		);
	});
	window.setTimeout(
		() => {
			pr.review = "approved";
			pr.reviewer = "reviewer";
			emit(pr, "review");
		},
		6000 + order.length * 5000 + 8000,
	);
}

/** Hear when what Git reports for a disk may have changed: an agent wrote to it. */
export const watchWorkingTree = watchFiles;

/* ── Small helpers for the UI ─────────────────────────────────────────── */

export const diffTabId = (rootId: string, scope: DiffScope, path: string) =>
	`diff:${rootId}:${scope}:${path}`;
export const parseDiffTab = (
	id: string,
): { rootId: string; scope: DiffScope; path: string } | null => {
	const [, rootId, scope, path] = /^diff:([^:]+):([^:]+):(.+)$/.exec(id) ?? [];
	return rootId && scope && path
		? { rootId, scope: scope as DiffScope, path }
		: null;
};

/** How a loaded diff is filed. */
export const diffKey = (diskId: string, scope: DiffScope, path: string) =>
	`${diskId}|${scope}|${path}`;
/** How a branch's pull requests are filed. */
export const prKey = (diskId: string, branch: string) =>
	`${diskParts(diskId).folder}@${branch}`;

/** The change mark a file tree can show: it has no word for a rename. */
export const treeChange = (change: DiffChange): FileChange =>
	change === "renamed" ? "modified" : change;
