import { randomUUID } from "node:crypto";
import { and, desc, eq, sql } from "drizzle-orm";
import type { Change, Database, Reader, Tx } from "../../db.ts";
import type { ServerEvent } from "../../events.ts";
import { ApiError, notFound } from "../../http.ts";
import type { ChatId } from "../chat/model.ts";
import type { RequestOwner } from "../permissions/model.ts";
import {
	canonical,
	type GateScope,
	ownerId,
	ownerOf,
} from "../permissions/store.ts";
import type { RunId } from "../runs/model.ts";
import {
	type AgentToolResult,
	type AgentToolSet,
	agentTool,
	agentToolName,
	type GateCall,
	type GateVerdict,
} from "../runs/runtime.ts";
import {
	type AnswerQuestion,
	AskInput,
	answerPrompt,
	askInput,
	askToolName,
	type Question,
	QuestionId,
	type QuestionState,
	resultText,
} from "./model.ts";
import { questions } from "./schema.ts";

/** What a chat or run that the server found on start still owes its newest question. */
export type UnsettledQuestion =
	| { readonly kind: "waiting" }
	/** Answered or cancelled, and the agent has not been told. `prompt` tells it. */
	| {
			readonly kind: "answered";
			readonly prompt: string;
			readonly dropsCall: true;
	  };

export interface QuestionsStore {
	/** Newest first. `waiting` lists only the questions nobody answered yet, oldest first. */
	list(filter: {
		readonly waiting?: boolean;
		readonly owner?: RequestOwner;
	}): Question[];
	get(id: QuestionId): Question;
	/** The first answer or cancel wins. A question that no longer waits is a `conflict`. */
	answer(id: QuestionId, answer: AnswerQuestion): Question;
	cancel(id: QuestionId): Question;

	/** The `ask_owner` tool of one chat turn or run. */
	tools(owner: RequestOwner): AgentToolSet;
	/** The permission check of an `ask_owner` call. */
	check(scope: GateScope, call: GateCall): GateVerdict;
	/** Stores the question for an `ask_owner` call the session stopped on. */
	ask(scope: GateScope, call: Pick<GateCall, "callId" | "input">): void;
	unsettled(owner: RequestOwner): UnsettledQuestion | undefined;
	/** Withdraws the owner's waiting question. */
	withdraw(owner: RequestOwner, reason: string): void;
	/** A turn ended: the agent has whatever answer it was going to get. */
	endTurn(owner: RequestOwner): void;
	/** Who carries a chat or run on after an answer. Set once, by the server. */
	attach(carryOn: (owner: RequestOwner) => void): void;
}

type Row = typeof questions.$inferSelect;
type Settled = Extract<QuestionState, { kind: "answered" | "cancelled" }>;

export const askToolCall = agentToolName({ name: askToolName });

const instructions = `Use ${askToolName} to ask the owner a question when you need a decision you cannot make from your brief, the code, or a sensible default, such as a choice between approaches that changes what you build. Do not ask for something you can find out yourself, and do not ask for permission to run a tool, because Honeypot asks about that by itself.

The call waits until the owner answers, which can take hours, and returns their answer as its result. Ask one question per call and wait for its answer before you ask the next. When the answer is one of a few known choices, list them as options, describe each in one sentence, and mark the one you recommend. Put what the owner needs to decide in context, since they may not have the code open.

The owner may cancel a question instead of answering. Then carry on with your best judgment, or stop and say why.`;

const subagentQuestion = `A subagent cannot ask the owner. End the subagent and say what you need to know, so the main agent can ask with ${askToolName}.`;

export function createQuestions(deps: {
	readonly db: Database;
}): QuestionsStore {
	const { db } = deps;
	let carryOn: ((owner: RequestOwner) => void) | undefined;

	const changed = (row: Pick<Row, "id" | "ownerKind" | "ownerId">) =>
		({
			type: "question.changed",
			questionId: row.id,
			...(row.ownerKind === "chat"
				? { chatId: row.ownerId as ChatId }
				: { runId: row.ownerId as RunId }),
		}) satisfies ServerEvent;

	const ownerRows = (read: Reader, owner: RequestOwner) =>
		read
			.select()
			.from(questions)
			.where(
				and(
					eq(questions.ownerKind, owner.kind),
					eq(questions.ownerId, ownerId(owner)),
				),
			)
			.orderBy(desc(sql`rowid`))
			.all();

	const requireRow = (read: Reader, id: QuestionId) => {
		const row = read.select().from(questions).where(eq(questions.id, id)).get();
		if (!row) throw new ApiError(notFound("question").error);
		return row;
	};

	const setState = (tx: Tx, row: Row, state: QuestionState) => {
		tx.update(questions)
			.set({ state, stateKind: state.kind })
			.where(eq(questions.id, row.id))
			.run();
	};

	/** Moves a waiting question to `state`, or throws `conflict` when an answer or cancel got there first. */
	const settle = (id: QuestionId, state: (row: Row) => Settled): Question => {
		const row = db.commit((tx) => {
			const row = requireRow(tx, id);
			if (row.state.kind !== "waiting") {
				throw new ApiError({
					code: "conflict",
					message:
						"this question was already answered or cancelled. The first answer stands.",
				});
			}
			const next = { ...row, state: state(row) };
			setState(tx, row, next.state);
			return { value: next, events: [changed(row)] };
		});
		carryOn?.(ownerOf(row));
		return toQuestion(row);
	};

	const undelivered = (row: Row): row is Row & { state: Settled } =>
		(row.state.kind === "answered" || row.state.kind === "cancelled") &&
		!row.state.delivered;

	/** The answer goes back to the agent: its newest question, once it is answered and the agent has not had it. */
	const deliver = (owner: RequestOwner): AgentToolResult =>
		db.commit((tx): Change<AgentToolResult> => {
			const [row] = ownerRows(tx, owner);
			if (row === undefined || !undelivered(row)) {
				return {
					value: {
						output: `Honeypot has no answer for this call. Make the ${askToolName} call again to ask.`,
						isError: true,
					},
					events: [],
				};
			}
			setState(tx, row, { ...row.state, delivered: true });
			return {
				value: { output: resultText(row.state), isError: false },
				events: [changed(row)],
			};
		});

	return {
		list(filter) {
			const rows = db.read
				.select()
				.from(questions)
				.where(
					and(
						filter.waiting ? eq(questions.stateKind, "waiting") : undefined,
						filter.owner === undefined
							? undefined
							: and(
									eq(questions.ownerKind, filter.owner.kind),
									eq(questions.ownerId, ownerId(filter.owner)),
								),
					),
				)
				.orderBy(desc(sql`rowid`))
				.limit(500)
				.all()
				.map(toQuestion);
			return filter.waiting ? rows.reverse() : rows;
		},

		get(id) {
			return toQuestion(requireRow(db.read, id));
		},

		answer(id, answer) {
			const at = new Date().toISOString();
			return settle(id, (row) => {
				if (
					answer.option !== undefined &&
					!row.options.some((option) => option.label === answer.option)
				) {
					throw invalid("option", "That is not one of the question's options.");
				}
				if (answer.text !== undefined && !row.allowText) {
					throw invalid(
						"text",
						"This question takes one of its options, not a written answer.",
					);
				}
				return { kind: "answered", answer, at, delivered: false };
			});
		},

		cancel(id) {
			const at = new Date().toISOString();
			return settle(id, () => ({ kind: "cancelled", at, delivered: false }));
		},

		tools(owner) {
			return {
				instructions,
				tools: [
					agentTool({
						name: askToolName,
						description:
							"Asks the owner a question and waits for their answer, which comes back as this call's result. Give options when the answer is one of a few known choices.",
						input: askInput,
						run: () => deliver(owner),
					}),
				],
			};
		},

		check(scope, call) {
			return db.commit((tx): Change<GateVerdict> => {
				const mine = ownerRows(tx, scope.owner);
				const asked =
					mine.find((row) => row.callId === call.callId) ??
					// After a restart the agent can make the call again under a new id. An answer it never got applies to it.
					mine.find(
						(row) =>
							undelivered(row) &&
							canonical(row.input) === canonical(call.input),
					);
				if (asked !== undefined) {
					if (asked.state.kind === "waiting")
						return { value: { kind: "ask" }, events: [] };
					if (undelivered(asked)) {
						if (asked.callId !== call.callId) {
							tx.update(questions)
								.set({ callId: call.callId })
								.where(eq(questions.id, asked.id))
								.run();
						}
						return { value: { kind: "allow" }, events: [] };
					}
					return {
						value: {
							kind: "deny",
							message:
								asked.state.kind === "withdrawn"
									? `Cancelled: ${asked.state.reason}`
									: "This question already has its answer. If you need to ask again, make a new call.",
						},
						events: [],
					};
				}
				if (call.subagent)
					return {
						value: { kind: "deny", message: subagentQuestion },
						events: [],
					};
				// A call the tool would refuse runs, so the agent reads why. Nobody is asked.
				if (!AskInput.safeParse(call.input).success)
					return { value: { kind: "allow" }, events: [] };
				return { value: { kind: "ask" }, events: [] };
			});
		},

		ask(scope, call) {
			const input = AskInput.parse(call.input);
			db.commit((tx) => {
				// A call asks once. The session can end on the same call again after a restart.
				if (
					ownerRows(tx, scope.owner).some((row) => row.callId === call.callId)
				)
					return { value: undefined, events: [] };
				const options = input.options ?? [];
				const row = {
					id: QuestionId.parse(randomUUID()),
					agentName: scope.agentName,
					ownerKind: scope.owner.kind,
					ownerId: ownerId(scope.owner),
					ownerLabel: scope.ownerLabel,
					projectId: scope.projectId ?? null,
					callId: call.callId,
					input: call.input,
					text: input.question,
					context: input.context ?? null,
					options,
					allowText: options.length === 0 || input.allow_text === true,
					state: { kind: "waiting" as const },
					stateKind: "waiting" as const,
					createdAt: new Date().toISOString(),
				};
				tx.insert(questions).values(row).run();
				return { value: undefined, events: [changed(row)] };
			});
		},

		unsettled(owner) {
			const [row] = ownerRows(db.read, owner);
			if (row === undefined) return undefined;
			if (row.state.kind === "waiting") return { kind: "waiting" };
			if (undelivered(row))
				return {
					kind: "answered",
					prompt: answerPrompt(row.id, row.state),
					dropsCall: true,
				};
			return undefined;
		},

		withdraw(owner, reason) {
			db.commit((tx) => {
				const at = new Date().toISOString();
				const events: ServerEvent[] = [];
				for (const row of ownerRows(tx, owner)) {
					if (row.state.kind === "waiting") {
						setState(tx, row, { kind: "withdrawn", reason, at });
					} else if (undelivered(row)) {
						setState(tx, row, { ...row.state, delivered: true });
					} else continue;
					events.push(changed(row));
				}
				return { value: undefined, events };
			});
		},

		endTurn(owner) {
			db.commit((tx) => {
				const events: ServerEvent[] = [];
				for (const row of ownerRows(tx, owner)) {
					if (!undelivered(row)) continue;
					setState(tx, row, { ...row.state, delivered: true });
					events.push(changed(row));
				}
				return { value: undefined, events };
			});
		},

		attach(hook) {
			carryOn = hook;
		},
	};
}

function invalid(path: string, message: string): ApiError {
	return new ApiError({
		code: "invalid_request",
		message: "the answer does not fit the question",
		issues: [{ path, message }],
	});
}

function toQuestion(row: Row): Question {
	return {
		id: row.id,
		agentName: row.agentName,
		owner: ownerOf(row),
		ownerLabel: row.ownerLabel,
		...(row.projectId === null ? {} : { projectId: row.projectId }),
		callId: row.callId,
		text: row.text,
		...(row.context === null ? {} : { context: row.context }),
		options: row.options,
		allowText: row.allowText,
		state: row.state,
		createdAt: row.createdAt,
	};
}
