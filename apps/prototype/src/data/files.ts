/**
 * A mock file system for the workspace folders, with the calls a real one would
 * need: list a folder, read a file, search by path, report what changed, and
 * watch for an agent's writes. Everything is in memory and answers after a delay.
 */
import type { FileChange, FileViewContent } from "@primepaw/ui";

import * as c from "./files-content";
import type { Thread, Workspace } from "./types";

/* ── The disk ─────────────────────────────────────────────────────────── */

interface DiskFile {
	kind: "file";
	name: string;
	/** Text contents. Left out for a file nobody wrote by hand: it gets a stand-in. */
	content?: string;
	ignored?: boolean;
	image?: { src: string; width: number; height: number; bytes: number };
	/** Not text: what it is, and its size. */
	binary?: { what: string; bytes: number };
	/** Text, but too big to load: its size. */
	large?: number;
}

interface DiskDir {
	kind: "dir";
	name: string;
	children: DiskNode[];
	ignored?: boolean;
	/** Takes a while to list. */
	slow?: boolean;
}

type DiskNode = DiskDir | DiskFile;

interface Disk {
	root: DiskDir;
	/** Changes since the branch point (a worktree) or since the last commit (a folder). */
	status: Map<string, FileChange>;
	/** What the last commit holds for each file changed since it: the file as it was, or null if it wasn't there. */
	head: Map<string, DiskFile | null>;
	/** Changes since the last commit. */
	dirty: Map<string, FileChange>;
	/** Files a commit on the branch moved: new path to old path. */
	renames: Map<string, string>;
	/** Goes up on every write, to refresh what was derived from the tree. */
	rev: number;
}

const dir = (
	name: string,
	children: DiskNode[],
	opts: Partial<DiskDir> = {},
): DiskDir => ({ kind: "dir", name, children, ...opts });
const file = (
	name: string,
	content?: string,
	opts: Partial<DiskFile> = {},
): DiskFile => ({ kind: "file", name, content, ...opts });
const files = (...names: string[]) => names.map((n) => file(n));
const pkg = (name: string) =>
	dir(
		name,
		[
			file("package.json"),
			file("README.md"),
			dir("dist", files("index.js", "index.d.ts")),
		],
		{ ignored: true },
	);

const WEB = "~/dev/primepaw/web";
const SHARED_UI = "~/dev/primepaw/shared-ui";
const API = "~/dev/primepaw/api";
const INFRA = "~/dev/primepaw/infra";
const DESIGN = "~/dev/primepaw/design-system";
const RUNBOOKS = "~/dev/primepaw/runbooks";

const webRoot = () =>
	dir("web", [
		dir(".github", [dir("workflows", files("ci.yml", "e2e.yml"))]),
		dir("e2e", [
			dir("__screenshots__", [
				file("checkout-total.png", undefined, {
					image: {
						src: c.picture(217, 800, 500),
						width: 800,
						height: 500,
						bytes: 41_208,
					},
				}),
			]),
			dir("fixtures", [
				file("orders.json", c.ordersFixture(false)),
				file("products.json"),
				file("slow-network.json"),
			]),
			dir("support", [
				file("auth.ts", c.authSupportTs),
				file("retry.ts", c.retrySupportTs),
			]),
			file("cart.spec.ts"),
			file("checkout.spec.ts", c.checkoutSpecBase),
			file("search.spec.ts"),
		]),
		dir(
			"node_modules",
			[
				dir(".bin", files("next", "playwright", "tsc", "vitest"), {
					ignored: true,
				}),
				dir("@playwright", [pkg("test")], { ignored: true }),
				dir("@tanstack", [pkg("react-query")], { ignored: true }),
				pkg("next"),
				pkg("react"),
				pkg("react-dom"),
				pkg("typescript"),
				pkg("vitest"),
			],
			{ ignored: true, slow: true },
		),
		dir("public", [
			dir("fonts", [
				file("Inter-Variable.woff2", undefined, {
					binary: { what: "WOFF2 font", bytes: 344_812 },
				}),
			]),
			file("favicon.svg", undefined, {
				image: {
					src: c.picture(217, 64, 64),
					width: 64,
					height: 64,
					bytes: 612,
				},
			}),
			file("logo.svg", undefined, {
				image: {
					src: c.picture(262, 320, 96),
					width: 320,
					height: 96,
					bytes: 1_840,
				},
			}),
			file("og-image.png", undefined, {
				image: {
					src: c.picture(217, 1200, 630),
					width: 1200,
					height: 630,
					bytes: 86_420,
				},
			}),
		]),
		dir("src", [
			dir("app", [
				dir("checkout", files("page.tsx")),
				dir("settings", [
					file("appearance.tsx", c.appearanceTsx),
					file("page.tsx"),
				]),
				file("globals.css"),
				file("layout.tsx"),
				file("page.tsx"),
			]),
			dir("checkout", [
				file("OrderSummary.tsx", c.orderSummaryTsx),
				file("tax.ts", c.taxTs),
				file("useOrderTotal.ts", c.useOrderTotalTs),
			]),
			dir(
				"components",
				files(
					"Button.tsx",
					"CartDrawer.tsx",
					"PriceTag.tsx",
					"ThemeToggle.tsx",
				),
			),
			dir("legacy", files("cart-v1.js")),
			dir("lib", files("api.ts", "currency.ts", "theme.ts")),
		]),
		file(".env.local", undefined, { ignored: true }),
		file(".gitignore"),
		file("next.config.ts"),
		file("package.json", c.webPackageJson),
		file("playwright.config.ts", c.playwrightConfig(2, "on-first-retry")),
		file("pnpm-lock.yaml", undefined, { large: 421_906 }),
		file("README.md", c.webReadme),
		file("tsconfig.json"),
	]);

const baseDisks: Record<string, () => DiskDir> = {
	[WEB]: webRoot,
	[SHARED_UI]: () =>
		dir("shared-ui", [
			dir(
				"src",
				files("Badge.tsx", "Button.tsx", "Toast.tsx", "index.ts", "tokens.css"),
			),
			file(".gitignore"),
			file("package.json"),
			file("README.md", c.sharedUiReadme),
			file("tsconfig.json"),
		]),
	[API]: () =>
		dir("api", [
			dir("cmd", [dir("api", files("main.go"))]),
			dir("db", [
				dir("migrations", [
					file("0085_add_refunds.sql"),
					file("0086_orders_customer_index.sql"),
					file("0087_add_fulfillment_status.sql", c.migration0087),
				]),
			]),
			dir("internal", [
				dir("gateway", files("public.go", "router.go")),
				dir("middleware", [
					file("auth.go"),
					file("login_limiter.go", c.loginLimiterGo),
					file("request_id.go"),
				]),
				dir("orders", [
					file("handler.go"),
					file("query.go", c.ordersQueryGo),
					file("query_test.go"),
				]),
				dir("session", files("token.go", "token_test.go")),
			]),
			file(".gitignore"),
			file("Dockerfile"),
			file("go.mod"),
			file("go.sum", undefined, { large: 188_304 }),
			file("Makefile"),
			file("README.md", c.apiReadme),
		]),
	[INFRA]: () =>
		dir("infra", [
			dir(".github", [dir("workflows", files("plan.yml"))]),
			dir(
				".terraform",
				[
					dir(
						"providers",
						[
							file("terraform-provider-aws_v6.14.0", undefined, {
								binary: { what: "Executable", bytes: 684_219_392 },
							}),
						],
						{ ignored: true },
					),
				],
				{ ignored: true, slow: true },
			),
			dir("environments", [
				dir("production", files("terragrunt.hcl")),
				dir("staging", files("terragrunt.hcl")),
			]),
			dir("modules", [
				dir("preview-stack", files("main.tf", "variables.tf")),
				dir("rds", [
					file("main.tf", c.rdsMainTf),
					file("outputs.tf"),
					file("variables.tf"),
				]),
			]),
			dir("scripts", files("cleanup-previews.sh")),
			file(".gitignore"),
			file("README.md", c.infraReadme),
			file("terragrunt.hcl"),
		]),
	[RUNBOOKS]: () =>
		dir("runbooks", [
			dir("incidents", [
				file("2026-11-02-rds-failover.md", c.runbookIncident),
				file("2026-11-19-preview-quota.md"),
			]),
			file("on-call.md", c.runbookOnCall),
			file("preview-stacks.md"),
		]),
	[DESIGN]: () =>
		dir("design-system", [
			dir(".storybook", files("main.ts", "preview.ts")),
			dir("node_modules", [pkg("react"), pkg("storybook")], {
				ignored: true,
				slow: true,
			}),
			dir("src", [
				dir("components", [
					file("Badge.tsx"),
					file("Button.stories.tsx"),
					file("Button.tsx", c.dsButtonTsx),
					file("Toast.tsx"),
				]),
				dir("tokens", files("colors.css", "radii.css")),
			]),
			file(".gitignore"),
			file("package.json"),
			file("README.md", c.dsReadme),
			file("tsconfig.json"),
		]),
};

const disks = new Map<string, Disk>();

const findNode = (root: DiskDir, path: string): DiskNode | undefined => {
	let node: DiskNode = root;
	for (const part of path.split("/").filter(Boolean)) {
		if (node.kind !== "dir") return undefined;
		const next: DiskNode | undefined = node.children.find(
			(n) => n.name === part,
		);
		if (!next) return undefined;
		node = next;
	}
	return node;
};

const parentOf = (path: string) => path.split("/").slice(0, -1).join("/");
const nameOf = (path: string) => path.split("/").pop() ?? path;

function putFile(disk: Disk, path: string, content: string) {
	const parts = parentOf(path).split("/").filter(Boolean);
	let at = disk.root;
	for (const part of parts) {
		let next = at.children.find(
			(n): n is DiskDir => n.kind === "dir" && n.name === part,
		);
		if (!next) {
			next = dir(part, []);
			at.children.push(next);
		}
		at = next;
	}
	const existing = at.children.find(
		(n): n is DiskFile => n.kind === "file" && n.name === nameOf(path),
	);
	if (existing) existing.content = content;
	else at.children.push(file(nameOf(path), content));
	disk.rev++;
}

/** Puts a file that isn't plain text, such as a picture, at a path whose folders exist. */
function putNode(disk: Disk, path: string, node: DiskFile) {
	const parent = findNode(disk.root, parentOf(path));
	if (parent?.kind !== "dir") return;
	parent.children = [
		...parent.children.filter((n) => n.name !== node.name),
		node,
	];
	disk.rev++;
}

function removeFile(disk: Disk, path: string) {
	const parent = findNode(disk.root, parentOf(path));
	if (parent?.kind !== "dir") return;
	parent.children = parent.children.filter((n) => n.name !== nameOf(path));
	disk.rev++;
}

/** The id of a worktree's own copy of a folder. */
const worktreeDisk = (folder: string, branch: string) => `${folder}#${branch}`;

function diskFor(id: string): Disk | undefined {
	const known = disks.get(id);
	if (known) return known;
	const { folder, branch } = diskParts(id);
	const make = baseDisks[folder];
	if (!make) return undefined;
	const disk: Disk = {
		root: make(),
		status: new Map(),
		head: new Map(),
		dirty: new Map(),
		renames: new Map(),
		rev: 0,
	};
	if (branch === "fix/flaky-checkout") {
		// What Tester had committed in the worktree by the time you open the thread.
		putFile(disk, "e2e/support/throttle.ts", c.throttleTs);
		putFile(disk, "e2e/checkout.spec.ts", c.checkoutSpecFixed("slow-3g"));
		putFile(
			disk,
			"playwright.config.ts",
			c.playwrightConfig(0, "retain-on-failure"),
		);
		disk.status
			.set("e2e/support/throttle.ts", "added")
			.set("e2e/checkout.spec.ts", "modified")
			.set("playwright.config.ts", "modified");
		// The fixture moved and gained tax lines, the retry helper went, the snapshot was retaken and the lockfile moved.
		removeFile(disk, "e2e/fixtures/orders.json");
		putFile(disk, "e2e/fixtures/orders-with-tax.json", c.ordersFixture(true));
		disk.renames.set(
			"e2e/fixtures/orders-with-tax.json",
			"e2e/fixtures/orders.json",
		);
		removeFile(disk, "e2e/support/retry.ts");
		putNode(
			disk,
			"e2e/__screenshots__/checkout-total.png",
			file("checkout-total.png", undefined, {
				image: {
					src: c.picture(152, 800, 500),
					width: 800,
					height: 500,
					bytes: 43_770,
				},
			}),
		);
		putNode(
			disk,
			"pnpm-lock.yaml",
			file("pnpm-lock.yaml", undefined, { large: 423_118 }),
		);
		disk.status
			.set("e2e/fixtures/orders.json", "deleted")
			.set("e2e/fixtures/orders-with-tax.json", "added")
			.set("e2e/support/retry.ts", "deleted")
			.set("e2e/__screenshots__/checkout-total.png", "modified")
			.set("pnpm-lock.yaml", "modified");
		// And what it hasn't committed yet.
		const cart = "e2e/cart.spec.ts";
		disk.head.set(cart, file("cart.spec.ts", c.stubFor(cart)));
		putFile(
			disk,
			cart,
			c.stubFor(cart).replace(/\n$/, "") +
				"\n\n// TODO(tester): the cart total has the same race. Wait for tax here too.\n",
		);
		disk.status.set(cart, "modified");
		disk.dirty.set(cart, "modified");
	}
	if (branch === "fix/orders-index") {
		putFile(
			disk,
			"db/migrations/0088_restore_orders_customer_created_idx.sql",
			c.migration0088,
		);
		disk.status.set(
			"db/migrations/0088_restore_orders_customer_created_idx.sql",
			"added",
		);
	}
	if (id === INFRA) {
		// An uncommitted edit left in the folder itself.
		const path = "scripts/cleanup-previews.sh";
		disk.head.set(path, file("cleanup-previews.sh", c.stubFor(path)));
		putFile(
			disk,
			path,
			`${c.stubFor(path)}\n# TODO: skip stacks tagged keep=true\n`,
		);
		disk.status.set(path, "modified");
		disk.dirty.set(path, "modified");
	}
	disks.set(id, disk);
	return disk;
}

/* ── Roots: what a thread's Files panel shows ─────────────────────────── */

const HOME = "/Users/randal";
const absolute = (path: string) => path.replace(/^~/, HOME);

export interface FileRoot {
	/** The folder's name: `web`. Unique within a workspace. */
	id: string;
	name: string;
	/** Which copy of the folder this is. */
	diskId: string;
	/** Where it is on disk. Inside the worktree when there is one. */
	path: string;
	kind: "worktree" | "folder";
	branch?: string;
}

export interface ThreadFiles {
	roots: FileRoot[];
	/** Why these aren't the files you might expect: the worktree has gone. */
	note?: string;
}

/**
 * The folders a thread's files come from: its worktree where it has one, and the
 * workspace's own folders otherwise. Empty until Triage has picked a workspace.
 */
export function rootsFor(
	thread: Pick<Thread, "worktree">,
	workspace: Workspace | undefined,
): ThreadFiles {
	if (!workspace) return { roots: [] };
	const wt = thread.worktree;
	const roots = workspace.folders.map((folder): FileRoot => {
		const name = nameOf(folder);
		if (wt?.state === "active" && wt.folder === folder) {
			return {
				id: name,
				name,
				diskId: worktreeDisk(folder, wt.branch),
				path: `${HOME}/.primepaw/worktrees/${name}/${wt.branch.replace(/\//g, "-")}`,
				kind: "worktree",
				branch: wt.branch,
			};
		}
		return {
			id: name,
			name,
			diskId: folder,
			path: absolute(folder),
			kind: "folder",
		};
	});
	const note =
		wt?.state === "removed"
			? `The worktree for ${wt.branch} was removed after it merged. These are the workspace's folders.`
			: undefined;
	return { roots, note };
}

/* ── Calls ────────────────────────────────────────────────────────────── */

export interface FsEntry {
	name: string;
	/** From the root, with no leading slash. */
	path: string;
	kind: "file" | "folder";
	ignored?: boolean;
	change?: FileChange;
	/** A folder with changed files inside it. */
	containsChanges?: boolean;
}

export interface FileData {
	path: string;
	bytes: number;
	content: FileViewContent;
}

export interface ChangedFile {
	path: string;
	change: FileChange;
}

/** The file went away between listing it and reading it. */
export class FileGoneError extends Error {}

const wait = (ms: number) =>
	new Promise<void>((resolve) => window.setTimeout(resolve, ms));
const between = (min: number, max: number) => min + Math.random() * (max - min);

// Scripted failures, so those states can be seen. Each happens once, then the retry works.
const failOnce = new Set([
	`${SHARED_UI}|`,
	`${WEB}|src/app/layout.tsx`,
	`${worktreeDisk(WEB, "fix/flaky-checkout")}|src/app/layout.tsx`,
]);
const failed = (diskId: string, path: string) =>
	failOnce.delete(`${diskId}|${path}`);

const byName = (a: DiskNode, b: DiskNode) =>
	a.kind === b.kind
		? a.name.localeCompare(b.name, "en", { sensitivity: "base" })
		: a.kind === "dir"
			? -1
			: 1;

/** The entries of one folder: folders first, then files, by name. */
export async function listFolder(
	diskId: string,
	path: string,
): Promise<FsEntry[]> {
	const disk = diskFor(diskId);
	const node = disk && findNode(disk.root, path);
	await wait(node?.kind === "dir" && node.slow ? 1400 : between(160, 380));
	if (failed(diskId, path))
		throw new Error(
			"This folder couldn't be read. It may have moved, or its drive isn't connected.",
		);
	if (!disk || node?.kind !== "dir")
		throw new Error("This folder isn't there any more.");
	const changed = [...disk.status.keys()];
	return [...node.children].sort(byName).map((child) => {
		const childPath = path ? `${path}/${child.name}` : child.name;
		return {
			name: child.name,
			path: childPath,
			kind: child.kind === "dir" ? "folder" : "file",
			ignored: child.ignored,
			change: child.kind === "file" ? disk.status.get(childPath) : undefined,
			containsChanges:
				child.kind === "dir"
					? changed.some((p) => p.startsWith(`${childPath}/`))
					: undefined,
		};
	});
}

const languages: Record<string, string> = {
	ts: "typescript",
	tsx: "tsx",
	js: "javascript",
	mjs: "javascript",
	cjs: "javascript",
	jsx: "jsx",
	json: "json",
	yml: "yaml",
	yaml: "yaml",
	css: "css",
	go: "go",
	mod: "go",
	sql: "sql",
	tf: "hcl",
	hcl: "hcl",
	sh: "shellscript",
	dockerfile: "dockerfile",
	makefile: "makefile",
	html: "html",
};
const languageFor = (name: string) =>
	languages[
		name.includes(".")
			? (name.split(".").pop() ?? "").toLowerCase()
			: name.toLowerCase()
	] ?? "text";

const textOf = (node: DiskFile, path: string) =>
	node.content ?? c.stubFor(path);

/** One file's contents, or why there is no preview of it. */
export async function readFile(
	diskId: string,
	path: string,
): Promise<FileData> {
	await wait(between(180, 450));
	if (failed(diskId, path))
		throw new Error("The agent's session didn't answer in time.");
	const disk = diskFor(diskId);
	const node = disk && findNode(disk.root, path);
	if (!disk || node?.kind !== "file")
		throw new FileGoneError(`${nameOf(path)} isn't there any more.`);
	if (node.image)
		return {
			path,
			bytes: node.image.bytes,
			content: {
				type: "image",
				src: node.image.src,
				alt: node.name,
				width: node.image.width,
				height: node.image.height,
			},
		};
	if (node.binary)
		return {
			path,
			bytes: node.binary.bytes,
			content: { type: "none", reason: `Binary file (${node.binary.what})` },
		};
	if (node.large)
		return {
			path,
			bytes: node.large,
			content: { type: "none", reason: "Too large to preview" },
		};
	const text = textOf(node, path);
	const bytes = new Blob([text]).size;
	if (/\.mdx?$/i.test(node.name))
		return { path, bytes, content: { type: "markdown", text } };
	return {
		path,
		bytes,
		content: { type: "code", code: text, language: languageFor(node.name) },
	};
}

/** Every file path on a disk that Git tracks: nothing ignored. Cached until the next write. */
const pathCache = new Map<string, { rev: number; paths: string[] }>();
function trackedPaths(diskId: string): string[] {
	const disk = diskFor(diskId);
	if (!disk) return [];
	const cached = pathCache.get(diskId);
	if (cached?.rev === disk.rev) return cached.paths;
	const paths: string[] = [];
	const walk = (node: DiskDir, prefix: string) => {
		for (const child of [...node.children].sort(byName)) {
			if (child.ignored) continue;
			const p = prefix ? `${prefix}/${child.name}` : child.name;
			if (child.kind === "dir") walk(child, p);
			else paths.push(p);
		}
	};
	walk(disk.root, "");
	pathCache.set(diskId, { rev: disk.rev, paths });
	return paths;
}

/** Files whose name or path contains the text. Ignored folders aren't searched. */
export async function searchFiles(
	diskId: string,
	query: string,
): Promise<{ path: string; change?: FileChange }[]> {
	await wait(between(180, 320));
	const disk = diskFor(diskId);
	const q = query.trim().toLowerCase();
	if (!disk || !q) return [];
	return trackedPaths(diskId)
		.filter((p) => p.toLowerCase().includes(q))
		.slice(0, 200)
		.map((path) => ({ path, change: disk.status.get(path) }));
}

/** What differs from the branch point (a worktree) or the last commit (a folder), deleted files included. */
export async function changedFiles(diskId: string): Promise<ChangedFile[]> {
	await wait(between(120, 260));
	const disk = diskFor(diskId);
	if (!disk) return [];
	return [...disk.status]
		.map(([path, change]) => ({ path, change }))
		.sort((a, b) => a.path.localeCompare(b.path));
}

/* ── Paths in a conversation ──────────────────────────────────────────── */

export interface FileRef {
	rootId: string;
	path: string;
}

/**
 * The file a piece of text names, if it names exactly one: a path from a root
 * (`e2e/checkout.spec.ts`), the end of one (`checkout/tax.ts`) or a bare name
 * that only one file has (`checkout.spec.ts`). A trailing `:12` line number is ignored.
 */
export function resolveFileRef(
	roots: FileRoot[],
	text: string,
): FileRef | null {
	const wanted = text
		.trim()
		.replace(/^\.\//, "")
		.replace(/(:\d+){1,2}$/, "");
	if (
		!wanted ||
		/\s/.test(wanted) ||
		!/[a-zA-Z0-9]\.[a-zA-Z0-9]+$|^(Makefile|Dockerfile)$/.test(wanted)
	)
		return null;
	const matches: FileRef[] = [];
	for (const root of roots) {
		const paths = trackedPaths(root.diskId);
		if (paths.includes(wanted)) return { rootId: root.id, path: wanted };
		const rooted = wanted.startsWith(`${root.name}/`)
			? wanted.slice(root.name.length + 1)
			: null;
		if (rooted && paths.includes(rooted))
			return { rootId: root.id, path: rooted };
		for (const p of paths)
			if (p.endsWith(`/${wanted}`)) matches.push({ rootId: root.id, path: p });
	}
	return matches.length === 1 ? (matches[0] ?? null) : null;
}

/* ── Watching: an agent writing while you look ────────────────────────── */

export interface FsEvent {
	diskId: string;
	type: "write" | "create" | "delete";
	path: string;
	/** The agent that did it. */
	by: string;
	at: number;
}

const watchers = new Set<(event: FsEvent) => void>();

/** Hear about every write to the folders, as a file watcher would report them. */
export function watchFiles(onEvent: (event: FsEvent) => void) {
	watchers.add(onEvent);
	return () => {
		watchers.delete(onEvent);
	};
}

function emit(diskId: string, type: FsEvent["type"], path: string, by: string) {
	const event: FsEvent = { diskId, type, path, by, at: Date.now() };
	for (const w of watchers) w(event);
}

/** Before a file changes, keep what the last commit has for it. */
function keepHead(disk: Disk, path: string) {
	if (disk.head.has(path)) return;
	const node = findNode(disk.root, path);
	disk.head.set(
		path,
		node?.kind === "file" ? { ...node, content: textOf(node, path) } : null,
	);
}

function agentWrites(
	diskId: string,
	path: string,
	content: string,
	by: string,
) {
	const disk = diskFor(diskId);
	if (!disk) return;
	const exists = findNode(disk.root, path)?.kind === "file";
	keepHead(disk, path);
	putFile(disk, path, content);
	disk.dirty.set(path, disk.head.get(path) ? "modified" : "added");
	const was = disk.status.get(path);
	disk.status.set(
		path,
		exists
			? was === "added"
				? "added"
				: "modified"
			: was === "deleted"
				? "modified"
				: "added",
	);
	emit(diskId, exists ? "write" : "create", path, by);
}

function agentDeletes(diskId: string, path: string, by: string) {
	const disk = diskFor(diskId);
	if (!disk || findNode(disk.root, path)?.kind !== "file") return;
	keepHead(disk, path);
	removeFile(disk, path);
	if (disk.head.get(path)) disk.dirty.set(path, "deleted");
	else disk.dirty.delete(path);
	if (disk.status.get(path) === "added") disk.status.delete(path);
	else disk.status.set(path, "deleted");
	emit(diskId, "delete", path, by);
}

/**
 * Tester keeps working in the flaky-checkout worktree while the app is open, so
 * the tree, an open file and the tab indicators can be seen changing. It stops
 * whenever the thread isn't running, and picks up again when it is.
 */
export function startAgentActivity(isRunning: (threadId: string) => boolean) {
	const threadId = "t-flaky-checkout";
	const disk = worktreeDisk(WEB, "fix/flaky-checkout");
	const spec = "e2e/checkout.spec.ts";
	const steps: { after: number; run: () => void }[] = [
		{
			after: 16_000,
			run: () =>
				agentWrites(disk, spec, c.checkoutSpecFixed("fast-3g"), "tester"),
		},
		{
			after: 14_000,
			run: () =>
				agentWrites(
					disk,
					"e2e/support/wait-for-tax.ts",
					c.waitForTaxTs,
					"tester",
				),
		},
		{
			after: 12_000,
			run: () => agentDeletes(disk, "e2e/fixtures/slow-network.json", "tester"),
		},
		{
			after: 18_000,
			run: () =>
				agentWrites(
					disk,
					spec,
					c.checkoutSpecFixed(
						"slow-3g",
						"    // 20 of 20 runs pass at slow-3g with the wait in place.\n",
					),
					"tester",
				),
		},
	];
	// After the scripted steps, it keeps trying the two network profiles in turn.
	const profiles = ["fast-3g", "slow-3g"] as const;
	let step = 0;
	let timer = 0;
	const next = () => {
		const current = steps[step] ?? {
			after: 40_000,
			run: () =>
				agentWrites(
					disk,
					spec,
					c.checkoutSpecFixed(
						profiles[step % 2],
						`    // Run ${step - steps.length + 2}: ${profiles[step % 2]}.\n`,
					),
					"tester",
				),
		};
		timer = window.setTimeout(function attempt() {
			if (!isRunning(threadId)) {
				timer = window.setTimeout(attempt, 4_000);
				return;
			}
			current.run();
			step++;
			next();
		}, current.after);
	};
	next();
	return () => window.clearTimeout(timer);
}

/* ── Versions: what Git compares ──────────────────────────────────────── */

/** One version of a file: its text, or what it is when it has none to compare. Null when it isn't there. */
export type FileVersion =
	| { type: "text"; text: string; language: string }
	| { type: "image"; src: string; width: number; height: number; bytes: number }
	| { type: "binary"; bytes: number }
	| { type: "large"; bytes: number }
	| null;

const versionOf = (
	node: DiskNode | null | undefined,
	path: string,
): FileVersion => {
	if (node?.kind !== "file") return null;
	if (node.image) return { type: "image", ...node.image };
	if (node.binary) return { type: "binary", bytes: node.binary.bytes };
	if (node.large) return { type: "large", bytes: node.large };
	return {
		type: "text",
		text: textOf(node, path),
		language: languageFor(node.name),
	};
};

/** The folder a disk is a copy of, and the branch it is on when it is a worktree. */
export function diskParts(diskId: string): {
	folder: string;
	branch: string | undefined;
} {
	const at = diskId.indexOf("#");
	if (at === -1) return { folder: diskId, branch: undefined };
	return { folder: diskId.slice(0, at), branch: diskId.slice(at + 1) };
}

/**
 * A file at the three points Git compares: `base` is the branch point (the
 * folder the worktree was copied from), `head` the last commit, and `work` the
 * file as it is now. In a plain folder, base and head are the same.
 */
export function fileVersions(
	diskId: string,
	path: string,
	previousPath?: string,
): { base: FileVersion; head: FileVersion; work: FileVersion } {
	const disk = diskFor(diskId);
	if (!disk) return { base: null, head: null, work: null };
	const { folder, branch } = diskParts(diskId);
	const work = versionOf(findNode(disk.root, path), path);
	const head = disk.head.has(path)
		? versionOf(disk.head.get(path), path)
		: work;
	const from = previousPath ?? path;
	const baseDisk = branch ? diskFor(folder) : undefined;
	const base = baseDisk ? versionOf(findNode(baseDisk.root, from), from) : head;
	return { base, head, work };
}

export interface GitChanges {
	/** Changed by commits on the branch, against the branch point. Empty in a plain folder. */
	committed: {
		path: string;
		change: FileChange | "renamed";
		previousPath?: string;
	}[];
	/** Changed since the last commit. */
	uncommitted: { path: string; change: FileChange }[];
}

/** What Git would report for a disk, split the way `git status` and `git diff base...` split it. */
export function gitChanges(diskId: string): GitChanges {
	const disk = diskFor(diskId);
	if (!disk) return { committed: [], uncommitted: [] };
	const { folder, branch } = diskParts(diskId);
	const baseDisk = branch ? diskFor(folder) : undefined;
	const byPath = <T extends { path: string }>(list: T[]) =>
		list.sort((a, b) => a.path.localeCompare(b.path));
	const uncommitted = byPath(
		[...disk.dirty].map(([path, change]) => ({ path, change })),
	);
	if (!baseDisk) return { committed: [], uncommitted };

	const moved = new Set(disk.renames.values());
	const committed: GitChanges["committed"] = [];
	for (const path of disk.status.keys()) {
		if (moved.has(path)) continue;
		const previousPath = disk.renames.get(path);
		const before =
			findNode(baseDisk.root, previousPath ?? path)?.kind === "file";
		// What the branch's commits hold: the last commit's copy if it has changed since, else the file as it is.
		const after = disk.head.has(path)
			? disk.head.get(path) !== null
			: findNode(disk.root, path)?.kind === "file";
		if (previousPath) committed.push({ path, change: "renamed", previousPath });
		else if (before && !after) committed.push({ path, change: "deleted" });
		else if (!before && after) committed.push({ path, change: "added" });
		else if (
			before &&
			after &&
			!(disk.dirty.has(path) && sameAsBase(disk, baseDisk, path))
		)
			committed.push({ path, change: "modified" });
	}
	return { committed: byPath(committed), uncommitted };
}

/** True when the last commit's copy of a file is what the branch started from, so only uncommitted edits differ. */
function sameAsBase(disk: Disk, baseDisk: Disk, path: string) {
	const head = versionOf(disk.head.get(path), path);
	const base = versionOf(findNode(baseDisk.root, path), path);
	return (
		head?.type === "text" && base?.type === "text" && head.text === base.text
	);
}

/* ── Small helpers for the UI ─────────────────────────────────────────── */

/** The one tab every thread has. It can't be closed. */
export const CONVERSATION = "conversation";

export const fileTabId = (ref: FileRef) => `file:${ref.rootId}:${ref.path}`;
export const parseFileTab = (id: string): FileRef | null => {
	const [, rootId, path] = /^file:([^:]+):(.+)$/.exec(id) ?? [];
	return rootId && path ? { rootId, path } : null;
};

/** How a loaded folder or file is filed: by the copy of the folder it is in, and its path. */
export const diskKey = (diskId: string, path: string) => `${diskId}|${path}`;

/** The Files panel's width in px: its limits, and where it starts. */
export const PANEL_MIN = 240;
export const PANEL_MAX = 480;
export const PANEL_DEFAULT = 300;

export const formatBytes = (bytes: number) =>
	bytes < 1024
		? `${bytes} B`
		: bytes < 1024 * 1024
			? `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
			: `${(bytes / 1024 / 1024).toFixed(1)} MB`;
