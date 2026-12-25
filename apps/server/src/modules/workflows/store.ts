import { asc, eq, sql } from "drizzle-orm";
import type { Database, Reader } from "../../db.ts";
import { ApiError, notFound } from "../../http.ts";
import { seedWorkflow, Workflow, type WorkflowId } from "./model.ts";
import { workflows } from "./schema.ts";

export interface Workflows {
	/** In the order they were stored. */
	list(): Workflow[];
	/** Throws `not_found` for a missing workflow. */
	get(id: WorkflowId): Workflow;
}

/** Stores the seed workflow once, so a person can read the steps every factory runs. */
export function createWorkflows(deps: { readonly db: Database }): Workflows {
	const { db } = deps;
	db.commit((tx) => {
		tx.insert(workflows)
			.values({
				id: seedWorkflow.id,
				definition: seedWorkflow,
				createdAt: new Date().toISOString(),
			})
			.onConflictDoNothing()
			.run();
		return { value: undefined, events: [] };
	});
	return {
		list() {
			return db.read
				.select()
				.from(workflows)
				.orderBy(asc(sql`rowid`))
				.all()
				.map((row) => Workflow.parse(row.definition));
		},
		get(id) {
			return workflowOf(db.read, id);
		},
	};
}

export function workflowOf(read: Reader, id: WorkflowId): Workflow {
	const row = read.select().from(workflows).where(eq(workflows.id, id)).get();
	if (!row) throw new ApiError(notFound("workflow").error);
	return Workflow.parse(row.definition);
}
