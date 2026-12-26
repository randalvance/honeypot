import { Hono } from "hono";
import { z } from "zod";
import { jsonBodyLimit, validate } from "../../http.ts";
import { ChatId } from "../chat/model.ts";
import { RunId } from "../runs/model.ts";
import { AnswerQuestion, QuestionId } from "./model.ts";
import type { QuestionsStore } from "./store.ts";

const QuestionParam = z.object({ questionId: QuestionId });
const ListQuery = z.object({
	chatId: ChatId.optional(),
	runId: RunId.optional(),
	waiting: z.enum(["true", "false"]).optional(),
});

/** The owner reads and answers questions here. This API is the only way an answer reaches an agent. */
export function questionsRoute(questions: QuestionsStore) {
	return new Hono()
		.get("/", validate("query", ListQuery), (c) => {
			const { chatId, runId, waiting } = c.req.valid("query");
			const owner =
				chatId !== undefined
					? { kind: "chat" as const, chatId }
					: runId !== undefined
						? { kind: "run" as const, runId }
						: undefined;
			return c.json(
				{
					questions: questions.list({
						waiting: waiting === "true",
						...(owner === undefined ? {} : { owner }),
					}),
				},
				200,
			);
		})
		.get("/:questionId", validate("param", QuestionParam), (c) =>
			c.json({ question: questions.get(c.req.valid("param").questionId) }, 200),
		)
		.post(
			"/:questionId/answer",
			validate("param", QuestionParam),
			jsonBodyLimit,
			validate("json", AnswerQuestion),
			(c) =>
				c.json(
					{
						question: questions.answer(
							c.req.valid("param").questionId,
							c.req.valid("json"),
						),
					},
					200,
				),
		)
		.post("/:questionId/cancel", validate("param", QuestionParam), (c) =>
			c.json(
				{ question: questions.cancel(c.req.valid("param").questionId) },
				200,
			),
		);
}
