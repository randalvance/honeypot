import { randomUUID } from "node:crypto";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Database, Reader } from "../../db.ts";
import type { ServerEvent } from "../../events.ts";
import { ApiError, notFound } from "../../http.ts";
import type { GitHub } from "./github.ts";
import type { LocalRepos } from "./local.ts";
import {
	type ContextEntry,
	ContextId,
	type ContextInput,
	type LocalOrigin,
	type NewProject,
	type Project,
	ProjectId,
	type ProjectSummary,
	type RepoInspection,
	type RepoKey,
	type RepoRef,
	type RepoSource,
	repoKey,
	repoRef,
	sameRepoKey,
} from "./model.ts";
import { contextEntries, projectRepos, projects } from "./schema.ts";

/** Every method that misses a project throws `not_found`. */
export interface Projects {
	list(): ProjectSummary[];
	get(id: ProjectId): Project;
	create(input: NewProject): Promise<Project>;
	rename(id: ProjectId, name: string): ProjectSummary;
	/** Idempotent. A repo already attached returns the stored one and writes nothing. */
	attachRepo(id: ProjectId, source: RepoSource): Promise<RepoRef>;
	/** Idempotent. Detaching the last repo is a `conflict`, decided in the same transaction as the delete. */
	detachRepo(id: ProjectId, key: RepoKey): void;
	/** Resolves the source as create and attach do, and throws as they do, but writes nothing. */
	inspect(source: RepoSource): Promise<RepoInspection>;
	/**
	 * Reads the `origin` remote of every local repo of these projects again and stores what changed.
	 * Returns the folders it could not read, each with what to do. Such a repo keeps the origin it had.
	 */
	refreshOrigins(
		ids: readonly ProjectId[],
	): Promise<{ readonly repo: RepoKey; readonly message: string }[]>;
	addContext(id: ProjectId, input: ContextInput): ContextEntry;
	editContext(
		id: ProjectId,
		contextId: ContextId,
		input: ContextInput,
	): ContextEntry;
}

const rowid = sql`rowid`;

export function createProjects(deps: {
	readonly db: Database;
	readonly github: GitHub;
	readonly local: LocalRepos;
}): Projects {
	const { db, github, local } = deps;
	/**
	 * Resolves every source before any write, local folders first because they need no network.
	 * Returns each repo once, the GitHub ones first.
	 */
	const resolve = async (
		sources: readonly [RepoSource, ...RepoSource[]],
	): Promise<[RepoRef, ...RepoRef[]]> => {
		const folders = await Promise.all(
			sources.flatMap((s) =>
				s.kind === "local" ? [local.resolve(s.path)] : [],
			),
		);
		const [name, ...names] = sources.flatMap((s) =>
			s.kind === "github" ? [s.repo] : [],
		);
		const repos = name ? await github.resolve([name, ...names]) : [];
		const unique = new Map<RepoKey, RepoRef>();
		for (const repo of [...repos, ...folders]) unique.set(repoKey(repo), repo);
		return nonEmpty([...unique.values()]);
	};
	const changed = (projectId: ProjectId): ServerEvent[] => [
		{ type: "project.changed", projectId },
	];
	const requireProject = (read: Reader, id: ProjectId) => {
		const row = read.select().from(projects).where(eq(projects.id, id)).get();
		if (!row) throw new ApiError(notFound("project").error);
		return row;
	};

	const get = (id: ProjectId): Project => {
		const row = requireProject(db.read, id);
		return {
			...row,
			repos: nonEmpty(reposByProject(db.read, id).get(id)),
			context: db.read
				.select({
					id: contextEntries.id,
					title: contextEntries.title,
					body: contextEntries.body,
				})
				.from(contextEntries)
				.where(eq(contextEntries.projectId, id))
				.orderBy(asc(rowid))
				.all(),
		};
	};

	return {
		list() {
			const repos = reposByProject(db.read);
			return db.read
				.select()
				.from(projects)
				.orderBy(asc(rowid))
				.all()
				.map((row) => ({ ...row, repos: nonEmpty(repos.get(row.id)) }));
		},

		get,

		async create(input) {
			const repos = await resolve(input.repos);
			const id = ProjectId.parse(randomUUID());
			db.commit((tx) => {
				tx.insert(projects).values({ id, name: input.name }).run();
				tx.insert(projectRepos)
					.values(repos.map((repo) => repoRow(id, repo)))
					.run();
				return { value: undefined, events: changed(id) };
			});
			return get(id);
		},

		rename(id, name) {
			return db.commit((tx) => {
				const row = requireProject(tx, id);
				if (row.name !== name) {
					tx.update(projects).set({ name }).where(eq(projects.id, id)).run();
				}
				const summary = {
					id,
					name,
					repos: nonEmpty(reposByProject(tx, id).get(id)),
				};
				return {
					value: summary,
					events: row.name === name ? [] : changed(id),
				};
			});
		},

		async attachRepo(id, source) {
			requireProject(db.read, id);
			const [repo] = await resolve([source]);
			return db.commit((tx) => {
				const row = repoRow(id, repo);
				const inserted = tx
					.insert(projectRepos)
					.values(row)
					.onConflictDoNothing()
					.returning()
					.all();
				if (inserted.length > 0) return { value: repo, events: changed(id) };
				const stored = tx
					.select()
					.from(projectRepos)
					.where(
						and(eq(projectRepos.projectId, id), eq(projectRepos.key, row.key)),
					)
					.get();
				return { value: stored ? toRepoRef(stored) : repo, events: [] };
			});
		},

		detachRepo(id, key) {
			db.commit((tx) => {
				requireProject(tx, id);
				const repos = tx
					.select()
					.from(projectRepos)
					.where(eq(projectRepos.projectId, id))
					.all();
				const target = repos.find((repo) => sameRepoKey(repo.key, key));
				if (!target) return { value: undefined, events: [] };
				if (repos.length === 1) {
					throw new ApiError({
						code: "conflict",
						message: `${target.key} is the project's last repo, and a project needs at least one`,
					});
				}
				tx.delete(projectRepos)
					.where(
						and(
							eq(projectRepos.projectId, id),
							eq(projectRepos.key, target.key),
						),
					)
					.run();
				return { value: undefined, events: changed(id) };
			});
		},

		async inspect(source) {
			const usedBy = (key: RepoKey) =>
				db.read
					.select({
						id: projects.id,
						name: projects.name,
						key: projectRepos.key,
					})
					.from(projectRepos)
					.innerJoin(projects, eq(projects.id, projectRepos.projectId))
					.orderBy(asc(sql`${projects}.rowid`))
					.all()
					.filter((row) => sameRepoKey(row.key, key))
					.map(({ id, name }) => ({ id, name }));
			switch (source.kind) {
				case "github": {
					const [repo] = await github.resolve([source.repo]);
					return { kind: "github", repo, usedBy: usedBy(repoKey(repo)) };
				}
				case "local": {
					const repo = await local.resolve(source.path);
					return {
						kind: "local",
						repo,
						uncommitted: await local.uncommitted(repo),
						usedBy: usedBy(repoKey(repo)),
					};
				}
			}
		},

		async refreshOrigins(ids) {
			const folders = new Map<RepoKey, LocalOrigin | undefined>();
			for (const id of ids) {
				for (const repo of get(id).repos) {
					if (repo.kind === "local") folders.set(repoKey(repo), repo.origin);
				}
			}
			const unreadable: { repo: RepoKey; message: string }[] = [];
			const moved = new Map<RepoKey, LocalOrigin>();
			await Promise.all(
				[...folders].map(async ([key, before]) => {
					try {
						const origin = await local.origin(key);
						if (JSON.stringify(origin) !== JSON.stringify(before)) {
							moved.set(key, origin);
						}
					} catch (error) {
						unreadable.push({
							repo: key,
							message: error instanceof Error ? error.message : String(error),
						});
					}
				}),
			);
			if (moved.size > 0) {
				db.commit((tx) => {
					const events: ServerEvent[] = [];
					for (const id of new Set(ids)) {
						let wrote = 0;
						for (const [key, origin] of moved) {
							wrote += tx
								.update(projectRepos)
								.set({ origin })
								.where(
									and(
										eq(projectRepos.projectId, id),
										eq(projectRepos.key, key),
									),
								)
								.run().changes;
						}
						if (wrote > 0) events.push(...changed(id));
					}
					return { value: undefined, events };
				});
			}
			return unreadable.sort((a, b) => (a.repo < b.repo ? -1 : 1));
		},

		addContext(id, input) {
			return db.commit((tx) => {
				requireProject(tx, id);
				const entry = { id: ContextId.parse(randomUUID()), ...input };
				tx.insert(contextEntries)
					.values({ ...entry, projectId: id })
					.run();
				return { value: entry, events: changed(id) };
			});
		},

		editContext(id, contextId, input) {
			return db.commit((tx) => {
				const where = and(
					eq(contextEntries.id, contextId),
					eq(contextEntries.projectId, id),
				);
				const row = tx.select().from(contextEntries).where(where).get();
				if (!row) throw new ApiError(notFound("context entry").error);
				const entry = { id: contextId, ...input };
				if (row.title === input.title && row.body === input.body) {
					return { value: entry, events: [] };
				}
				tx.update(contextEntries).set(input).where(where).run();
				return { value: entry, events: changed(id) };
			});
		},
	};
}

function reposByProject(
	read: Reader,
	only?: ProjectId,
): Map<ProjectId, RepoRef[]> {
	const rows = read
		.select()
		.from(projectRepos)
		.where(only === undefined ? undefined : eq(projectRepos.projectId, only))
		.orderBy(asc(rowid))
		.all();
	const byProject = new Map<ProjectId, RepoRef[]>();
	for (const row of rows) {
		const list = byProject.get(row.projectId) ?? [];
		list.push(toRepoRef(row));
		byProject.set(row.projectId, list);
	}
	return byProject;
}

function repoRow(
	projectId: ProjectId,
	repo: RepoRef,
): typeof projectRepos.$inferInsert {
	return {
		projectId,
		kind: repo.kind,
		key: repoKey(repo),
		defaultBranch: repo.defaultBranch,
		origin: repo.kind === "local" ? (repo.origin ?? null) : null,
	};
}

function toRepoRef(row: typeof projectRepos.$inferSelect): RepoRef {
	const repo = repoRef(row.kind, row.key, row.defaultBranch);
	return repo.kind === "local" && row.origin !== null
		? { ...repo, origin: row.origin }
		: repo;
}

function nonEmpty(repos: RepoRef[] | undefined): [RepoRef, ...RepoRef[]] {
	const [first, ...rest] = repos ?? [];
	if (!first) throw new Error("expected at least one repo");
	return [first, ...rest];
}
