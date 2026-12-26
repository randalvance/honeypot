import { z } from "zod";
import { AgentId } from "./modules/agents/model.ts";
import { BoardId, TaskId } from "./modules/boards/model.ts";
import { ChatId, ChatMessageId } from "./modules/chat/model.ts";
import { FactoryId } from "./modules/factories/model.ts";
import {
	PermissionRequestId,
	PermissionSubject,
} from "./modules/permissions/model.ts";
import { ProjectId } from "./modules/projects/model.ts";
import { QuestionId } from "./modules/questions/model.ts";
import { RunId, TranscriptPart } from "./modules/runs/model.ts";
import { End, Outcome, StepId } from "./modules/workflows/model.ts";

/** A position in the event log. It only grows and is never reused, so a client can hold it across restarts. */
export const Seq = z.number().int().nonnegative().brand<"Seq">();
export type Seq = z.infer<typeof Seq>;

export const ServerEvent = z.discriminatedUnion("type", [
	z.object({ type: z.literal("server.started") }),
	z.object({ type: z.literal("project.changed"), projectId: ProjectId }),
	z.object({ type: z.literal("companion.changed") }),
	z.object({ type: z.literal("agent.changed"), agentId: AgentId }),
	z.object({ type: z.literal("run.changed"), runId: RunId }),
	z.object({
		type: z.literal("run.part"),
		runId: RunId,
		partId: z.number().int().positive().optional(),
		part: TranscriptPart,
		/** The step visit the part belongs to, for a run that follows a workflow. */
		visit: z.number().int().nonnegative().optional(),
	}),
	/** A step visit of the run ended with its agent's outcome, and the run moved to `to`: the next step, or an end. */
	z.object({
		type: z.literal("run.handoff"),
		runId: RunId,
		visit: z.number().int().nonnegative(),
		from: StepId,
		outcome: Outcome,
		to: z.union([End, StepId]),
	}),
	z.object({ type: z.literal("chat.changed"), chatId: ChatId }),
	z.object({
		type: z.literal("chat.part"),
		chatId: ChatId,
		messageId: ChatMessageId,
		part: TranscriptPart,
	}),
	z.object({ type: z.literal("board.changed"), boardId: BoardId }),
	/** An issue sync added or changed tasks of the project. */
	z.object({ type: z.literal("tasks.synced"), projectId: ProjectId }),
	/** A person assigned the task to the agent, or to none when `agentId` is unset. */
	z.object({
		type: z.literal("task.assigned"),
		taskId: TaskId,
		projectId: ProjectId,
		agentId: AgentId.optional(),
	}),
	/**
	 * A factory was made, switched, or given a new run limit, or a person retried, moved, or took out one of its tasks.
	 * Unset `factoryId`: the limit across every factory changed, or a person paused or resumed every factory. `on` is
	 * set when the factory's switch changed, and `paused` when Pause all did. The factory's ledger reads both.
	 */
	z.object({
		type: z.literal("factory.changed"),
		factoryId: FactoryId.optional(),
		on: z.boolean().optional(),
		paused: z.boolean().optional(),
	}),
	/** Honeypot pushed a finished factory run's branch and opened its pull request, failed to, read a new state of it from GitHub, or a person asked it to try again. */
	z.object({ type: z.literal("pull_request.changed"), runId: RunId }),
	/** The levels or rules of the companion or one agent changed. */
	z.object({
		type: z.literal("permissions.changed"),
		subject: PermissionSubject,
	}),
	/** A permission request of the chat or the run was asked, answered, or withdrawn, or its action moved on. */
	z.object({
		type: z.literal("permission.request.changed"),
		requestId: PermissionRequestId,
		chatId: ChatId.optional(),
		runId: RunId.optional(),
	}),
	/** An agent of the chat or the run asked a question, the owner answered or cancelled it, it was withdrawn, or its answer reached the agent. */
	z.object({
		type: z.literal("question.changed"),
		questionId: QuestionId,
		chatId: ChatId.optional(),
		runId: RunId.optional(),
	}),
]);
export type ServerEvent = z.infer<typeof ServerEvent>;
export type ServerEventType = ServerEvent["type"];
export type EventOf<T extends ServerEventType> = Extract<
	ServerEvent,
	{ type: T }
>;

export const StoredEvent = z.intersection(
	ServerEvent,
	z.object({ seq: Seq, at: z.iso.datetime() }),
);
export type StoredEvent = ServerEvent & {
	readonly seq: Seq;
	readonly at: string;
};
