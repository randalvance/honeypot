import { z } from "zod";
import type { RequestOwner } from "../permissions/model.ts";
import type { ProjectId } from "../projects/model.ts";

export const QuestionId = z.uuid().brand<"QuestionId">();
export type QuestionId = z.infer<typeof QuestionId>;

/** The Honeypot tool an agent asks with. It appears to the agent as `mcp__honeypot__ask_owner`. */
export const askToolName = "ask_owner";

export const QuestionOption = z.strictObject({
	label: z
		.string()
		.trim()
		.min(1)
		.max(200)
		.describe("The choice, in a few words."),
	description: z
		.string()
		.trim()
		.max(1000)
		.optional()
		.describe("What picking it means, in one sentence."),
	recommended: z
		.boolean()
		.optional()
		.describe("Set true on the one choice you recommend."),
});
export type QuestionOption = z.infer<typeof QuestionOption>;

/** The fields of an `ask_owner` call. */
export const askInput = {
	question: z
		.string()
		.trim()
		.min(1)
		.max(2000)
		.describe("The question, as one sentence the owner can answer."),
	context: z
		.string()
		.trim()
		.max(4000)
		.optional()
		.describe(
			"Why you ask and what each answer changes, so the owner can decide without opening the code.",
		),
	options: z
		.array(QuestionOption)
		.max(6)
		.optional()
		.describe(
			"The choices, when the answer is one of a few known ones. Leave it out for an open question.",
		),
	allow_text: z
		.boolean()
		.optional()
		.describe(
			"Whether the owner may write their own answer as well as or instead of a choice. Always true when there are no options.",
		),
};

export const AskInput = z
	.object(askInput)
	.refine(
		(input) =>
			(input.options ?? []).filter((option) => option.recommended).length <= 1,
		{ message: "recommend one option at most", path: ["options"] },
	)
	.refine(
		(input) =>
			new Set((input.options ?? []).map((option) => option.label)).size ===
			(input.options ?? []).length,
		{ message: "each option needs its own label", path: ["options"] },
	);
export type AskInput = z.infer<typeof AskInput>;

export interface QuestionAnswer {
	/** The label of the option the owner picked. */
	readonly option?: string;
	/** What the owner wrote. */
	readonly text?: string;
}

/**
 * A question's life. `delivered` says the agent has the answer or the cancellation as its tool result,
 * or was told after a restart. `withdrawn` means its chat or run stopped before anyone answered.
 */
export type QuestionState =
	| { readonly kind: "waiting" }
	| {
			readonly kind: "answered";
			readonly answer: QuestionAnswer;
			readonly at: string;
			readonly delivered: boolean;
	  }
	| {
			readonly kind: "cancelled";
			readonly at: string;
			readonly delivered: boolean;
	  }
	| {
			readonly kind: "withdrawn";
			readonly reason: string;
			readonly at: string;
	  };

export interface Question {
	readonly id: QuestionId;
	/** The agent's name when it asked, or `Companion`. */
	readonly agentName: string;
	readonly owner: RequestOwner;
	/** The chat's title or the run's brief when it asked. */
	readonly ownerLabel: string;
	readonly projectId?: ProjectId;
	/** The `ask_owner` call's id, as its transcript part has it. */
	readonly callId: string;
	/** The question, as the agent wrote it. It is text, never markup. */
	readonly text: string;
	readonly context?: string;
	readonly options: readonly QuestionOption[];
	/** The owner may write an answer. Always true for a question with no options. */
	readonly allowText: boolean;
	readonly state: QuestionState;
	readonly createdAt: string;
}

export const AnswerQuestion = z
	.strictObject({
		option: z.string().trim().min(1).max(200).optional(),
		text: z.string().trim().min(1).max(10_000).optional(),
	})
	.refine(
		(answer) => answer.option !== undefined || answer.text !== undefined,
		{
			message: "pick an option or write an answer",
		},
	);
export type AnswerQuestion = z.infer<typeof AnswerQuestion>;

/** The `ask_owner` call's result once the owner answered or cancelled. */
/** The owner's reply, and nothing the agent or an issue wrote except the option label the owner chose. */
export function resultText(
	state: Extract<QuestionState, { kind: "answered" | "cancelled" }>,
): string {
	if (state.kind === "cancelled") return cancelledText;
	const lines = ["The owner answered your question."];
	if (state.answer.option !== undefined)
		lines.push(`They chose: ${state.answer.option}`);
	if (state.answer.text !== undefined)
		lines.push(`They wrote: ${state.answer.text}`);
	return lines.join("\n");
}

export const cancelledText =
	"The owner cancelled this question without answering, and no answer is coming. Do not ask it again. Carry on with your best judgment and say in your final message what you assumed, or stop and say why if you cannot go on without an answer.";

/** The prompt that resumes the session in place of the dropped call's result. */
export function answerPrompt(
	id: QuestionId,
	state: Extract<QuestionState, { kind: "answered" | "cancelled" }>,
): string {
	return `[Honeypot] The reply to your ${askToolName} question ${id}. It takes the place of that call's result, so do not make the call again.\n\n${resultText(state)}`;
}
