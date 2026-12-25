import { Hono } from "hono";
import { z } from "zod";
import { validate } from "../../http.ts";
import { WorkflowId } from "./model.ts";
import type { Workflows } from "./store.ts";

const WorkflowParam = z.object({ workflowId: WorkflowId });

export function workflowsRoute(workflows: Workflows) {
	return new Hono()
		.get("/", (c) => c.json({ workflows: workflows.list() }, 200))
		.get("/:workflowId", validate("param", WorkflowParam), (c) =>
			c.json({ workflow: workflows.get(c.req.valid("param").workflowId) }, 200),
		);
}
