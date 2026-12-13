import type { IconName } from "@primepaw/ui";

import type { TrackerLink, Workspace } from "@/data/types";

// Where a new workspace comes from: a remote Git repo that gets cloned onto
// this machine, or a folder that is already here. Every call below is mocked
// with the latency and failures the real one would have.

type GitHost = "github.com" | "gitlab.com";

export interface RepoRef {
	host: GitHost;
	owner: string;
	name: string;
}

export interface RemoteRepo extends RepoRef {
	description: string;
	private: boolean;
	defaultBranch: string;
	branches: string[];
	language: string;
	sizeMb: number;
	pushedAt: number;
}

interface LocalGit {
	branch: string;
	remote: RepoRef | null;
	/** Uncommitted files in the working tree. */
	dirty: number;
}

export interface LocalFolder {
	path: string;
	name: string;
	git: LocalGit | null;
	/** The project file that names the folder's project, if there is one. */
	manifest: { file: string; name: string; language: string } | null;
	inWorkspace: { id: string; name: string } | null;
}

export type RepoCheck =
	| { status: "found"; repo: RemoteRepo }
	| { status: "not-found"; ref: RepoRef }
	| { status: "no-access"; ref: RepoRef }
	| { status: "unreachable"; ref: RepoRef };

export type FolderCheck =
	| { status: "found"; folder: LocalFolder }
	| { status: "missing"; path: string }
	| { status: "is-file"; path: string }
	| { status: "no-permission"; path: string };

export type DestinationCheck =
	| { status: "free" }
	| { status: "same-repo"; folder: LocalFolder }
	| { status: "taken"; path: string };

type ClonePhase =
	| "Connecting"
	| "Receiving objects"
	| "Resolving deltas"
	| "Checking out files";

export interface CloneProgress {
	phase: ClonePhase;
	/** 0 to 100 across the whole clone. */
	percent: number;
	detail: string;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const now = Date.now();

const wait = (ms: number, signal?: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		const t = setTimeout(resolve, ms);
		signal?.addEventListener("abort", () => {
			clearTimeout(t);
			reject(new DOMException("Aborted", "AbortError"));
		});
	});
const jitter = (base: number) => base + Math.round(Math.random() * base * 0.6);

const repo = (
	owner: string,
	name: string,
	rest: Omit<RemoteRepo, "host" | "owner" | "name"> & { host?: GitHost },
): RemoteRepo => ({ host: "github.com", owner, name, ...rest });

export const yourRepos: RemoteRepo[] = [
	repo("primepaw", "mobile", {
		description: "React Native app for iOS and Android",
		private: true,
		defaultBranch: "main",
		branches: ["main", "release/4.2", "feat/offline-cart"],
		language: "TypeScript",
		sizeMb: 212,
		pushedAt: now - 40 * MINUTE,
	}),
	repo("primepaw", "checkout-service", {
		description: "Payments, tax and gift cards behind the storefront",
		private: true,
		defaultBranch: "main",
		branches: ["main", "fix/stripe-retry"],
		language: "Go",
		sizeMb: 38,
		pushedAt: now - 3 * HOUR,
	}),
	repo("primepaw", "web", {
		description: "Storefront web app",
		private: true,
		defaultBranch: "main",
		branches: ["main", "fix/flaky-checkout", "feat/settings-theme"],
		language: "TypeScript",
		sizeMb: 164,
		pushedAt: now - 5 * HOUR,
	}),
	repo("primepaw", "data-pipelines", {
		description: "Nightly order and inventory exports to the warehouse",
		private: true,
		defaultBranch: "trunk",
		branches: ["trunk"],
		language: "Python",
		sizeMb: 21,
		pushedAt: now - 2 * DAY,
	}),
	repo("primepaw", "api", {
		description: "Orders API",
		private: true,
		defaultBranch: "main",
		branches: ["main"],
		language: "Go",
		sizeMb: 57,
		pushedAt: now - 2 * DAY,
	}),
	repo("primepaw", "status-page", {
		description: "Public status page",
		private: false,
		defaultBranch: "main",
		branches: ["main"],
		language: "Astro",
		sizeMb: 6,
		pushedAt: now - 9 * DAY,
	}),
	repo("primepaw", "design-system", {
		description: "Tokens, components and Storybook",
		private: true,
		defaultBranch: "main",
		branches: ["main"],
		language: "TypeScript",
		sizeMb: 44,
		pushedAt: now - 12 * DAY,
	}),
	repo("primepaw", "legacy-admin", {
		description: "Rails admin, read-only since the 2025 migration",
		private: true,
		defaultBranch: "master",
		branches: ["master"],
		language: "Ruby",
		sizeMb: 890,
		pushedAt: now - 140 * DAY,
	}),
];

const publicRepos: RemoteRepo[] = [
	repo("vercel", "next.js", {
		description: "The React framework",
		private: false,
		defaultBranch: "canary",
		branches: ["canary"],
		language: "JavaScript",
		sizeMb: 1480,
		pushedAt: now - 20 * MINUTE,
	}),
	repo("honojs", "hono", {
		description: "Web framework built on web standards",
		private: false,
		defaultBranch: "main",
		branches: ["main"],
		language: "TypeScript",
		sizeMb: 19,
		pushedAt: now - 6 * HOUR,
	}),
	{
		...repo("fdroid", "fdroidclient", {
			description: "Android client for F-Droid",
			private: false,
			defaultBranch: "master",
			branches: ["master"],
			language: "Kotlin",
			sizeMb: 96,
			pushedAt: now - DAY,
		}),
		host: "gitlab.com",
	},
];

/** Private repos that exist but the account can't read. */
const forbidden = new Set(["acme/secret-sauce", "primepaw/payroll"]);
/** The host times out for these, so they can be retried. */
const flaky = new Set(["primepaw/legacy-admin"]);

const key = (r: RepoRef) => `${r.owner}/${r.name}`.toLowerCase();

export function parseRepoUrl(input: string): RepoRef | null {
	const s = input.trim();
	const m =
		s.match(
			/^(?:https?:\/\/)?(?:www\.)?(github\.com|gitlab\.com)[/:]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i,
		) ??
		s.match(/^git@(github\.com|gitlab\.com):([\w.-]+)\/([\w.-]+?)(?:\.git)?$/i);
	if (m)
		return {
			host: m[1]?.toLowerCase() as GitHost,
			owner: m[2] ?? "",
			name: m[3] ?? "",
		};
	const short = s.match(/^([\w.-]+)\/([\w.-]+)$/);
	if (short && !s.startsWith("."))
		return { host: "github.com", owner: short[1] ?? "", name: short[2] ?? "" };
	return null;
}

export const looksLikePath = (input: string) =>
	/^(~|\/|\.{1,2}\/)/.test(input.trim());

export const repoUrl = (r: RepoRef) => `https://${r.host}/${r.owner}/${r.name}`;

const timedOutOnce = new Set<string>();

export async function checkRepo(
	ref: RepoRef,
	signal?: AbortSignal,
): Promise<RepoCheck> {
	await wait(jitter(450), signal);
	const k = key(ref);
	if (flaky.has(k) && !timedOutOnce.has(k)) {
		timedOutOnce.add(k);
		return { status: "unreachable", ref };
	}
	if (forbidden.has(k)) return { status: "no-access", ref };
	const found = [...yourRepos, ...publicRepos].find(
		(r) => key(r) === k && r.host === ref.host,
	);
	return found
		? { status: "found", repo: found }
		: { status: "not-found", ref };
}

interface DiskFolder {
	git?: LocalGit;
	manifest?: LocalFolder["manifest"];
	locked?: boolean;
}

const gh = (owner: string, name: string): RepoRef => ({
	host: "github.com",
	owner,
	name,
});

const disk: Record<string, DiskFolder> = {
	"~": {},
	"~/dev": {},
	"~/dev/primepaw": {},
	"~/dev/primepaw/web": {
		git: { branch: "main", remote: gh("primepaw", "web"), dirty: 0 },
		manifest: {
			file: "package.json",
			name: "@primepaw/web",
			language: "TypeScript",
		},
	},
	"~/dev/primepaw/shared-ui": {
		git: { branch: "main", remote: gh("primepaw", "shared-ui"), dirty: 0 },
		manifest: {
			file: "package.json",
			name: "@primepaw/shared-ui",
			language: "TypeScript",
		},
	},
	"~/dev/primepaw/api": {
		git: { branch: "main", remote: gh("primepaw", "api"), dirty: 2 },
		manifest: {
			file: "go.mod",
			name: "github.com/primepaw/api",
			language: "Go",
		},
	},
	"~/dev/primepaw/infra": {
		git: { branch: "main", remote: gh("primepaw", "infra"), dirty: 0 },
	},
	"~/dev/primepaw/runbooks": {
		git: { branch: "main", remote: gh("primepaw", "runbooks"), dirty: 0 },
	},
	"~/dev/primepaw/design-system": {
		git: { branch: "main", remote: gh("primepaw", "design-system"), dirty: 0 },
		manifest: {
			file: "package.json",
			name: "@primepaw/design-system",
			language: "TypeScript",
		},
	},
	"~/dev/primepaw/checkout-service": {
		git: {
			branch: "fix/stripe-retry",
			remote: gh("primepaw", "checkout-service"),
			dirty: 3,
		},
		manifest: {
			file: "go.mod",
			name: "github.com/primepaw/checkout-service",
			language: "Go",
		},
	},
	"~/dev/primepaw/docs-site": {
		git: {
			branch: "main",
			remote: { host: "gitlab.com", owner: "primepaw", name: "docs-site" },
			dirty: 0,
		},
		manifest: {
			file: "package.json",
			name: "docs-site",
			language: "TypeScript",
		},
	},
	"~/dev/primepaw/pricing-experiments": {
		git: { branch: "main", remote: null, dirty: 11 },
		manifest: {
			file: "pyproject.toml",
			name: "pricing-experiments",
			language: "Python",
		},
	},
	"~/dev/primepaw/scratch": {},
	"~/dev/oss": {},
	"~/dev/oss/hono": {
		git: { branch: "main", remote: gh("honojs", "hono"), dirty: 0 },
		manifest: { file: "package.json", name: "hono", language: "TypeScript" },
	},
	"~/dev/oss/ripgrep": {
		git: { branch: "master", remote: gh("BurntSushi", "ripgrep"), dirty: 0 },
		manifest: { file: "Cargo.toml", name: "ripgrep", language: "Rust" },
	},
	"~/Documents": {},
	"~/Documents/meeting-notes": {},
	"~/Downloads": {},
	"~/Library": { locked: true },
};

const files = new Set([
	"~/dev/primepaw/README.md",
	"~/Downloads/invoice-1182.pdf",
]);

export const recentFolders = [
	"~/dev/primepaw/checkout-service",
	"~/dev/primepaw/pricing-experiments",
	"~/dev/oss/hono",
];

export function normalizePath(input: string) {
	let p = input.trim().replace(/\/+$/, "");
	if (p.startsWith("/Users/") || p.startsWith("/home/"))
		p = `~${p.replace(/^\/(Users|home)\/[^/]+/, "")}`;
	return p || "~";
}

export const basename = (p: string) => p.split("/").pop() || p;
const parentOf = (p: string) => p.split("/").slice(0, -1).join("/") || "~";

export function childFolders(path: string): string[] {
	const p = normalizePath(path);
	return Object.keys(disk)
		.filter((k) => k !== p && parentOf(k) === p)
		.sort((a, b) => a.localeCompare(b));
}

const inWorkspace = (path: string, workspaces: Workspace[]) => {
	const ws = workspaces.find((w) => w.folders.includes(path));
	return ws ? { id: ws.id, name: ws.name } : null;
};

function toFolder(
	path: string,
	d: DiskFolder,
	workspaces: Workspace[],
): LocalFolder {
	return {
		path,
		name: basename(path),
		git: d.git ?? null,
		manifest: d.manifest ?? null,
		inWorkspace: inWorkspace(path, workspaces),
	};
}

export async function checkFolder(
	input: string,
	workspaces: Workspace[],
	signal?: AbortSignal,
): Promise<FolderCheck> {
	await wait(jitter(220), signal);
	const path = normalizePath(input);
	if (files.has(path)) return { status: "is-file", path };
	const d = disk[path];
	if (!d) return { status: "missing", path };
	if (d.locked) return { status: "no-permission", path };
	return { status: "found", folder: toFolder(path, d, workspaces) };
}

export const defaultDestination = (ref: RepoRef) =>
	ref.owner.toLowerCase() === "primepaw"
		? `~/dev/primepaw/${ref.name}`
		: `~/dev/oss/${ref.name}`;

export async function checkDestination(
	path: string,
	ref: RepoRef,
	workspaces: Workspace[],
	signal?: AbortSignal,
): Promise<DestinationCheck> {
	await wait(jitter(150), signal);
	const p = normalizePath(path);
	const d = disk[p];
	if (!d && !files.has(p)) return { status: "free" };
	if (d?.git?.remote && key(d.git.remote) === key(ref))
		return { status: "same-repo", folder: toFolder(p, d, workspaces) };
	return { status: "taken", path: p };
}

const failedOnce = new Set<string>();

/** The first clone of primepaw/mobile drops its connection partway, so Retry has something to do. */
export async function cloneRepo(
	r: RemoteRepo,
	dest: string,
	branch: string,
	onProgress: (p: CloneProgress) => void,
	signal?: AbortSignal,
): Promise<LocalFolder> {
	const objects = Math.round(r.sizeMb * 410);
	const failAt =
		key(r) === "primepaw/mobile" && !failedOnce.has(key(r)) ? 63 : null;
	onProgress({ phase: "Connecting", percent: 0, detail: `${r.host}…` });
	await wait(jitter(500), signal);
	const seconds = Math.min(9, 2 + r.sizeMb / 60);
	const ticks = Math.round(seconds * 8);
	for (let i = 1; i <= ticks; i++) {
		await wait(125, signal);
		const percent = Math.round((i / ticks) * 80);
		if (failAt !== null && percent >= failAt) {
			failedOnce.add(key(r));
			throw new Error(
				"The connection to github.com closed early (RPC failed; curl 92 HTTP/2 stream 5 was not closed cleanly).",
			);
		}
		const got = Math.round((i / ticks) * objects);
		const mb = ((i / ticks) * r.sizeMb).toFixed(1);
		onProgress({
			phase: "Receiving objects",
			percent,
			detail: `${got.toLocaleString()} of ${objects.toLocaleString()} objects, ${mb} MB`,
		});
	}
	for (let i = 1; i <= 5; i++) {
		await wait(110, signal);
		onProgress({
			phase: "Resolving deltas",
			percent: 80 + i * 2,
			detail: `${i * 20}%`,
		});
	}
	for (let i = 1; i <= 4; i++) {
		await wait(140, signal);
		onProgress({
			phase: "Checking out files",
			percent: 90 + i * 2.5,
			detail: `${branch}, ${Math.round((i / 4) * objects * 0.18).toLocaleString()} files`,
		});
	}
	const path = normalizePath(dest);
	disk[path] = {
		git: {
			branch,
			remote: { host: r.host, owner: r.owner, name: r.name },
			dirty: 0,
		},
		manifest: { file: "package.json", name: r.name, language: r.language },
	};
	return toFolder(path, disk[path], []);
}

export async function initRepo(path: string, signal?: AbortSignal) {
	await wait(jitter(300), signal);
	const d = disk[normalizePath(path)];
	if (d) d.git = { branch: "main", remote: null, dirty: 0 };
}

const languageIcon: Record<string, IconName> = {
	TypeScript: "code",
	JavaScript: "code",
	Go: "server",
	Python: "flask",
	Rust: "cpu",
	Ruby: "box",
	Kotlin: "smartphone",
	Astro: "globe",
};

const palette = [
	"#3b82f6",
	"#06b6d4",
	"#10b981",
	"#84cc16",
	"#eab308",
	"#a855f7",
];

export function titleCase(slug: string) {
	return slug
		.replace(/^@[\w-]+\//, "")
		.split(/[-_.\s]+/)
		.filter(Boolean)
		.map((w) => w[0]?.toUpperCase() + w.slice(1))
		.join(" ");
}

export const suggestedName = (f: LocalFolder) =>
	titleCase(
		f.manifest && !f.manifest.name.includes("/") ? f.manifest.name : f.name,
	);

function trackerFor(remote: RepoRef | null): TrackerLink | null {
	if (remote?.host !== "github.com") return null;
	const project = `${remote.owner}/${remote.name}`;
	return {
		kind: "github",
		project,
		url: `https://github.com/${project}/issues`,
	};
}

export function newWorkspace(
	id: string,
	name: string,
	folder: LocalFolder,
	language?: string,
): Workspace {
	const lang = language ?? folder.manifest?.language ?? "";
	return {
		id,
		name,
		icon: languageIcon[lang] ?? "folder",
		color: palette[name.length % palette.length] ?? "#64748b",
		folders: [folder.path],
		instructions: "",
		tracker: trackerFor(folder.git?.remote ?? null),
		skillIds: [],
		mcpServerIds: ["mcp-github"],
		memory: [],
	};
}

export function ago(t: number) {
	const d = Date.now() - t;
	if (d < HOUR) return `${Math.max(1, Math.round(d / MINUTE))} min ago`;
	if (d < DAY) return `${Math.round(d / HOUR)} h ago`;
	return `${Math.round(d / DAY)} days ago`;
}
