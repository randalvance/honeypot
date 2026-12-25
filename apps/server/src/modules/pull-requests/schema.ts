import { sql } from "drizzle-orm";
import { check, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import type { RunId } from "../runs/model.ts";
import { runs } from "../runs/schema.ts";
import type { PullRequest, PullRequestStep } from "./model.ts";

/** A finished factory run with no row is `opening`. A person's Open or Retry deletes the row, which makes it `opening` again. */
export const pullRequests = sqliteTable(
	"pull_requests",
	{
		runId: text("run_id")
			.$type<RunId>()
			.primaryKey()
			.references(() => runs.id),
		state: text("state")
			.$type<Exclude<PullRequest["state"], "opening">>()
			.notNull(),
		step: text("step").$type<PullRequestStep>(),
		message: text("message"),
		number: integer("number"),
		url: text("url"),
		at: text("at").notNull(),
	},
	() => [
		check(
			"pull_request_state_columns",
			sql`(state = 'held' and step is null and message is null and number is null and url is null)
			or (state = 'failed' and step in ('push', 'open') and message is not null and number is null and url is null)
			or (state in ('open', 'closed', 'merged') and step is null and message is null and number is not null and url is not null)`,
		),
	],
);
