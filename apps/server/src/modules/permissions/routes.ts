import { Hono } from "hono";
import { z } from "zod";
import { jsonBodyLimit, validate } from "../../http.ts";
import { ChatId } from "../chat/model.ts";
import { RunId } from "../runs/model.ts";
import {
	Answer,
	LevelChange,
	NewRule,
	PermissionRequestId,
	PermissionRuleId,
	PermissionSubject,
	type RequestOwner,
} from "./model.ts";
import type { PermissionsStore } from "./store.ts";

const SubjectParam = z.object({ subject: PermissionSubject });
const RuleParam = z.object({
	subject: PermissionSubject,
	ruleId: PermissionRuleId,
});
const RequestParam = z.object({ requestId: PermissionRequestId });

const OwnerQuery = z.object({
	chatId: ChatId.optional(),
	runId: RunId.optional(),
});
const RequestsQuery = OwnerQuery.extend({
	waiting: z.enum(["true", "false"]).optional(),
});
const DecisionsQuery = OwnerQuery.extend({
	subject: PermissionSubject.optional(),
	outcome: z.enum(["allowed", "denied", "cancelled"]).optional(),
	decider: z.enum(["asked", "auto"]).optional(),
	before: z.coerce.number().int().positive().optional(),
	limit: z.coerce.number().int().min(1).max(200).optional(),
});

function ownerOf(query: z.infer<typeof OwnerQuery>): RequestOwner | undefined {
	if (query.chatId !== undefined) return { kind: "chat", chatId: query.chatId };
	if (query.runId !== undefined) return { kind: "run", runId: query.runId };
	return undefined;
}

export function permissionsRoute(permissions: PermissionsStore) {
	return new Hono()
		.get("/requests", validate("query", RequestsQuery), (c) => {
			const query = c.req.valid("query");
			const owner = ownerOf(query);
			return c.json(
				{
					requests: permissions.requests({
						waiting: query.waiting === "true",
						...(owner === undefined ? {} : { owner }),
					}),
				},
				200,
			);
		})
		.get("/requests/:requestId", validate("param", RequestParam), (c) =>
			c.json(
				{ request: permissions.request(c.req.valid("param").requestId) },
				200,
			),
		)
		.post(
			"/requests/:requestId/answer",
			validate("param", RequestParam),
			jsonBodyLimit,
			validate("json", Answer),
			(c) =>
				c.json(
					{
						request: permissions.answer(
							c.req.valid("param").requestId,
							c.req.valid("json"),
						),
					},
					200,
				),
		)
		.get("/decisions", validate("query", DecisionsQuery), (c) => {
			const { chatId, runId, ...query } = c.req.valid("query");
			const owner = ownerOf({ chatId, runId });
			return c.json(
				{
					decisions: permissions.decisions({
						...query,
						...(owner === undefined ? {} : { owner }),
					}),
				},
				200,
			);
		})
		.get("/subjects/:subject", validate("param", SubjectParam), (c) =>
			c.json(permissions.get(c.req.valid("param").subject), 200),
		)
		.put(
			"/subjects/:subject/levels",
			validate("param", SubjectParam),
			jsonBodyLimit,
			validate("json", LevelChange),
			(c) =>
				c.json(
					permissions.setLevel(
						c.req.valid("param").subject,
						c.req.valid("json"),
					),
					200,
				),
		)
		.post(
			"/subjects/:subject/levels/reset",
			validate("param", SubjectParam),
			(c) => c.json(permissions.resetLevels(c.req.valid("param").subject), 200),
		)
		.post(
			"/subjects/:subject/rules",
			validate("param", SubjectParam),
			jsonBodyLimit,
			validate("json", NewRule),
			(c) =>
				c.json(
					{
						rule: permissions.addRule(
							c.req.valid("param").subject,
							c.req.valid("json"),
						),
					},
					201,
				),
		)
		.delete(
			"/subjects/:subject/rules/:ruleId",
			validate("param", RuleParam),
			(c) => {
				const { subject, ruleId } = c.req.valid("param");
				permissions.removeRule(subject, ruleId);
				return c.body(null, 204);
			},
		);
}
