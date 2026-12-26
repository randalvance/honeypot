import { Hono } from "hono";
import { z } from "zod";
import { jsonBodyLimit, validate } from "../../http.ts";
import { TaskId } from "../boards/model.ts";
import {
	AllFactoriesLimitChange,
	FactoryChange,
	FactoryId,
	NewFactory,
	PauseChange,
	QueueMove,
} from "./model.ts";
import type { Factories } from "./store.ts";

const FactoryParam = z.object({ factoryId: FactoryId });
const TaskParam = z.object({ factoryId: FactoryId, taskId: TaskId });

export function factoriesRoute(factories: Factories) {
	return new Hono()
		.get("/", (c) => c.json(factories.list(), 200))
		.post("/", jsonBodyLimit, validate("json", NewFactory), (c) =>
			c.json({ factory: factories.create(c.req.valid("json")) }, 201),
		)
		.put(
			"/limit",
			jsonBodyLimit,
			validate("json", AllFactoriesLimitChange),
			(c) => c.json({ limit: factories.setLimit(c.req.valid("json")) }, 200),
		)
		.put("/pause", jsonBodyLimit, validate("json", PauseChange), (c) =>
			c.json(factories.setPaused(c.req.valid("json")), 200),
		)
		.get("/inbox", (c) => c.json(factories.inbox(), 200))
		.get("/:factoryId", validate("param", FactoryParam), (c) =>
			c.json({ factory: factories.get(c.req.valid("param").factoryId) }, 200),
		)
		.put(
			"/:factoryId",
			validate("param", FactoryParam),
			jsonBodyLimit,
			validate("json", FactoryChange),
			(c) =>
				c.json(
					{
						factory: factories.update(
							c.req.valid("param").factoryId,
							c.req.valid("json"),
						),
					},
					200,
				),
		)
		.post(
			"/:factoryId/tasks/:taskId/retry",
			validate("param", TaskParam),
			(c) => {
				const { factoryId, taskId } = c.req.valid("param");
				return c.json({ factory: factories.retry(factoryId, taskId) }, 200);
			},
		)
		.post(
			"/:factoryId/tasks/:taskId/move",
			validate("param", TaskParam),
			jsonBodyLimit,
			validate("json", QueueMove),
			(c) => {
				const { factoryId, taskId } = c.req.valid("param");
				return c.json(
					{ factory: factories.move(factoryId, taskId, c.req.valid("json")) },
					200,
				);
			},
		)
		.post(
			"/:factoryId/tasks/:taskId/take-out",
			validate("param", TaskParam),
			(c) => {
				const { factoryId, taskId } = c.req.valid("param");
				return c.json({ factory: factories.takeOut(factoryId, taskId) }, 200);
			},
		)
		.get(
			"/:factoryId/tasks/:taskId/reports",
			validate("param", TaskParam),
			(c) => {
				const { factoryId, taskId } = c.req.valid("param");
				return c.json({ reports: factories.reports(factoryId, taskId) }, 200);
			},
		)
		.get("/:factoryId/ledger", validate("param", FactoryParam), (c) =>
			c.json({ ledger: factories.ledger(c.req.valid("param").factoryId) }, 200),
		);
}
