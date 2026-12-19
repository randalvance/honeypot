import { Hono } from "hono";
import { z } from "zod";
import { jsonBodyLimit, validate } from "../../http.ts";
import { ProjectId } from "../projects/model.ts";
import { BoardId, BoardInput, TaskAssignment, TaskId } from "./model.ts";
import type { Boards } from "./store.ts";

const BoardParam = z.object({ boardId: BoardId });
const TaskParam = z.object({ taskId: TaskId });
/** `projectId` once for each project. */
const LabelsQuery = z.object({
	projectId: z
		.union([ProjectId, z.array(ProjectId).max(100)])
		.transform((value) => (Array.isArray(value) ? value : [value])),
});

export function boardsRoute(boards: Boards) {
	return new Hono()
		.get("/", (c) => c.json({ boards: boards.list() }, 200))
		.get("/labels", validate("query", LabelsQuery), (c) =>
			c.json({ labels: boards.labels(c.req.valid("query").projectId) }, 200),
		)
		.post("/", jsonBodyLimit, validate("json", BoardInput), (c) =>
			c.json({ board: boards.create(c.req.valid("json")) }, 201),
		)
		.get("/:boardId", validate("param", BoardParam), (c) =>
			c.json(boards.get(c.req.valid("param").boardId), 200),
		)
		.put(
			"/:boardId",
			validate("param", BoardParam),
			jsonBodyLimit,
			validate("json", BoardInput),
			(c) =>
				c.json(
					{
						board: boards.update(
							c.req.valid("param").boardId,
							c.req.valid("json"),
						),
					},
					200,
				),
		)
		.delete("/:boardId", validate("param", BoardParam), (c) => {
			boards.remove(c.req.valid("param").boardId);
			return c.body(null, 204);
		})
		.post("/:boardId/sync", validate("param", BoardParam), async (c) =>
			c.json(await boards.sync(c.req.valid("param").boardId), 200),
		);
}

export function tasksRoute(boards: Boards) {
	return new Hono()
		.get("/:taskId", validate("param", TaskParam), (c) =>
			c.json(boards.task(c.req.valid("param").taskId), 200),
		)
		.put(
			"/:taskId/agent",
			validate("param", TaskParam),
			jsonBodyLimit,
			validate("json", TaskAssignment),
			(c) =>
				c.json(
					{
						task: boards.assign(
							c.req.valid("param").taskId,
							c.req.valid("json").agentId,
						),
					},
					200,
				),
		);
}
