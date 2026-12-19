import { sql } from "drizzle-orm";
import { check, primaryKey, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type {
	ContextId,
	LocalOrigin,
	ProjectId,
	RepoKey,
	RepoRef,
} from "./model.ts";

export const projects = sqliteTable("projects", {
	id: text("id").$type<ProjectId>().primaryKey(),
	name: text("name").notNull(),
});

export const projectRepos = sqliteTable(
	"project_repos",
	{
		projectId: text("project_id")
			.$type<ProjectId>()
			.notNull()
			.references(() => projects.id),
		kind: text("kind").$type<RepoRef["kind"]>().notNull(),
		key: text("key").$type<RepoKey>().notNull(),
		defaultBranch: text("default_branch").notNull(),
		/** A local repo's `origin` remote as last read. Null for a GitHub repo and for a folder not read yet. */
		origin: text("origin", { mode: "json" }).$type<LocalOrigin>(),
	},
	(t) => [
		primaryKey({ columns: [t.projectId, t.key] }),
		check(
			"project_repo_kind_key",
			sql`(kind = 'github' and substr(key, 1, 1) <> '/') or (kind = 'local' and substr(key, 1, 1) = '/')`,
		),
	],
);

export const contextEntries = sqliteTable("context_entries", {
	id: text("id").$type<ContextId>().primaryKey(),
	projectId: text("project_id")
		.$type<ProjectId>()
		.notNull()
		.references(() => projects.id),
	title: text("title").notNull(),
	body: text("body").notNull(),
});
