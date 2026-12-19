import { z } from "zod";

export const ProjectId = z.uuid().brand<"ProjectId">();
export type ProjectId = z.infer<typeof ProjectId>;
export const ContextId = z.uuid().brand<"ContextId">();
export type ContextId = z.infer<typeof ContextId>;

const repoNamePattern =
	/^[A-Za-z0-9][A-Za-z0-9-]{0,38}\/(?!\.\.?$)[A-Za-z0-9._-]{1,100}$/;

export const RepoName = z
	.string()
	.trim()
	.regex(repoNamePattern, "use owner/name, such as acme/api")
	.brand<"RepoName">();
export type RepoName = z.infer<typeof RepoName>;

export interface GitHubRepoRef {
	readonly kind: "github";
	readonly owner: string;
	readonly name: string;
	readonly defaultBranch: string;
}

/** A Git repo in a folder on the server's disk. `path` is its top level with symlinks resolved, and `name` is the folder's name. */
export interface LocalRepoRef {
	readonly kind: "local";
	readonly path: string;
	readonly name: string;
	/** The branch checked out when the repo was added. */
	readonly defaultBranch: string;
	/** Set on a project's repo once the folder's `origin` remote was read. */
	readonly origin?: LocalOrigin;
}

/**
 * What a local repo's `origin` remote names, as last read. `github` is a repo on the GitHub host the
 * server is set up for, and an issue sync reads its issues. `elsewhere` keeps the remote's host and
 * nothing else of its URL, and has no host when the remote is a path.
 */
export const LocalOrigin = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("github"), repo: z.string() }),
	z.object({ kind: z.literal("none") }),
	z.object({ kind: z.literal("elsewhere"), host: z.string().optional() }),
]);
export type LocalOrigin = z.infer<typeof LocalOrigin>;

export type RepoRef = GitHubRepoRef | LocalRepoRef;

/** One repo's identity: `owner/name` for a GitHub repo, the path for a local one. GitHub keys compare ignoring case, local keys exactly. */
export const RepoKey = z
	.string()
	.refine(
		(key) => key.startsWith("/") || repoNamePattern.test(key),
		"use owner/name or an absolute folder path",
	)
	.brand<"RepoKey">();
export type RepoKey = z.infer<typeof RepoKey>;

export function repoKey(ref: RepoRef): RepoKey {
	return RepoKey.parse(
		ref.kind === "github" ? `${ref.owner}/${ref.name}` : ref.path,
	);
}

export function sameRepoKey(a: RepoKey, b: RepoKey): boolean {
	return a.startsWith("/") ? a === b : a.toLowerCase() === b.toLowerCase();
}

/** The repo that a stored kind and key name, the inverse of `repoKey`. */
export function repoRef(
	kind: RepoRef["kind"],
	key: RepoKey,
	defaultBranch: string,
): RepoRef {
	switch (kind) {
		case "github": {
			const slash = key.indexOf("/");
			return {
				kind,
				owner: key.slice(0, slash),
				name: key.slice(slash + 1),
				defaultBranch,
			};
		}
		case "local":
			return {
				kind,
				path: key,
				name: key.slice(key.lastIndexOf("/") + 1) || key,
				defaultBranch,
			};
	}
}

const scpRemote = /^(?:[^@/]+@)?([^:/]+):(?!\/\/)(.*)$/;

/**
 * Reads a Git remote URL against `server`, the GitHub host's clone root. It takes `https://host/owner/name`,
 * `ssh://git@host/owner/name`, and `git@host:owner/name`, each with or without `.git`, and GitHub's
 * `ssh.<host>` for SSH over port 443. The result never holds the URL's user name or password.
 */
export function parseOrigin(remote: string, server: URL): LocalOrigin {
	const scp = remote.includes("://") ? null : scpRemote.exec(remote);
	const url = scp ? null : URL.parse(remote);
	if (!scp && !url) return { kind: "elsewhere" };
	const host = (scp?.[1] ?? url?.hostname ?? "").toLowerCase();
	const web = url?.protocol === "http:" || url?.protocol === "https:";
	const sameHost =
		server.protocol === "file:"
			? url?.protocol === "file:" && host === ""
			: web
				? url.host === server.host
				: url?.protocol !== "file:" &&
					(host === server.hostname || host === `ssh.${server.hostname}`);
	const elsewhere: LocalOrigin = {
		kind: "elsewhere",
		...(host === "" ? {} : { host }),
	};
	if (!sameHost) return elsewhere;
	const root = server.pathname.replace(/\/$/, "");
	const path = scp ? `/${scp[2]}` : (url?.pathname ?? "");
	// A path under the host's root that is not owner/name is not a repo, so it names no host to move to.
	if (!path.startsWith(`${root}/`)) return { kind: "elsewhere" };
	const name = RepoName.safeParse(
		path
			.slice(root.length + 1)
			.replace(/\/$/, "")
			.replace(/\.git$/, ""),
	);
	return name.success
		? { kind: "github", repo: name.data }
		: { kind: "elsewhere" };
}

/** What a repo source names, read before it is added. `usedBy` lists the projects that already have the repo. */
export type RepoInspection =
	| {
			readonly kind: "github";
			readonly repo: GitHubRepoRef;
			readonly usedBy: readonly Pick<Project, "id" | "name">[];
	  }
	| {
			readonly kind: "local";
			readonly repo: LocalRepoRef;
			/** The lines `git status --porcelain` prints in the folder. A run never sees these changes. */
			readonly uncommitted: number;
			readonly usedBy: readonly Pick<Project, "id" | "name">[];
	  };

/** Where to find a repo, parsed from what a person typed. A local path may still start with `~`. */
export type RepoSource =
	| { readonly kind: "github"; readonly repo: RepoName }
	| { readonly kind: "local"; readonly path: string };

const githubUrl = [
	/^https:\/\/github\.com\/([^/]+)\/([^/]+?)(?:\.git)?\/?$/,
	/^git@github\.com:([^/]+)\/([^/]+?)(?:\.git)?$/,
];

export const RepoSource = z
	.string()
	.trim()
	.transform((text, ctx): RepoSource => {
		if (text.startsWith("/") || text === "~" || text.startsWith("~/")) {
			return { kind: "local", path: text };
		}
		const match = githubUrl
			.map((pattern) => pattern.exec(text))
			.find((found) => found !== null);
		const name = RepoName.safeParse(match ? `${match[1]}/${match[2]}` : text);
		if (name.success) return { kind: "github", repo: name.data };
		ctx.addIssue({
			code: "custom",
			message: "use owner/name, a GitHub URL, or an absolute folder path",
		});
		return z.NEVER;
	});

export interface ContextEntry {
	readonly id: ContextId;
	readonly title: string;
	readonly body: string;
}

export interface Project {
	readonly id: ProjectId;
	readonly name: string;
	readonly repos: readonly [RepoRef, ...RepoRef[]];
	readonly context: readonly ContextEntry[];
}

export type ProjectSummary = Pick<Project, "id" | "name" | "repos">;

export const ProjectName = z.string().trim().min(1).max(120);

export const NewProject = z.object({
	name: ProjectName,
	repos: z
		.array(RepoSource)
		.refine(
			(repos): repos is [RepoSource, ...RepoSource[]] => repos.length > 0,
			"a project needs at least one repo",
		),
});
export type NewProject = z.infer<typeof NewProject>;

export const ProjectPatch = z.object({ name: ProjectName });

export const ContextInput = z.object({
	title: z.string().trim().min(1).max(200),
	body: z.string().max(100_000),
});
export type ContextInput = z.infer<typeof ContextInput>;
