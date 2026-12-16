import { z } from "zod";
import { MinionId } from "./modules/agents/model.ts";
import { ChatId, ChatMessageId } from "./modules/chat/model.ts";
import { ProjectId } from "./modules/projects/model.ts";
import { RunId, TranscriptPart } from "./modules/runs/model.ts";

/** A position in the event log. It only grows and is never reused, so a client can hold it across restarts. */
export const Seq = z.number().int().nonnegative().brand<"Seq">();
export type Seq = z.infer<typeof Seq>;

export const ServerEvent = z.discriminatedUnion("type", [
	z.object({ type: z.literal("server.started") }),
	z.object({ type: z.literal("project.changed"), projectId: ProjectId }),
	z.object({ type: z.literal("companion.changed") }),
	z.object({ type: z.literal("minion.changed"), minionId: MinionId }),
	z.object({ type: z.literal("run.changed"), runId: RunId }),
	z.object({
		type: z.literal("run.part"),
		runId: RunId,
		partId: z.number().int().positive().optional(),
		part: TranscriptPart,
	}),
	z.object({ type: z.literal("chat.changed"), chatId: ChatId }),
	z.object({
		type: z.literal("chat.part"),
		chatId: ChatId,
		messageId: ChatMessageId,
		part: TranscriptPart,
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
