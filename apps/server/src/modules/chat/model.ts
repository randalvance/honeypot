import { z } from "zod";
import { AgentId } from "../agents/model.ts";
import { ProjectId, RepoKey, type RepoRef } from "../projects/model.ts";
import type { TranscriptPart } from "../runs/model.ts";

export const ChatId = z.uuid().brand<"ChatId">();
export type ChatId = z.infer<typeof ChatId>;

export const ChatMessageId = z.uuid().brand<"ChatMessageId">();
export type ChatMessageId = z.infer<typeof ChatMessageId>;

export const ChatAgent = z.discriminatedUnion("kind", [
	z.strictObject({ kind: z.literal("companion") }),
	z.strictObject({
		kind: z.literal("agent"),
		agentId: AgentId,
		name: z.string().min(1),
	}),
]);
export type ChatAgent = z.infer<typeof ChatAgent>;

export const ChatAgentInput = z.discriminatedUnion("kind", [
	z.strictObject({ kind: z.literal("companion") }),
	z.strictObject({ kind: z.literal("agent"), agentId: AgentId }),
]);
export type ChatAgentInput = z.infer<typeof ChatAgentInput>;

export const ChatStatus = z.enum(["idle", "running", "waiting", "failed"]);
export type ChatStatus = z.infer<typeof ChatStatus>;

export const ChatMessageStatus = z.enum([
	"streaming",
	"done",
	"error",
	"stopped",
]);
export type ChatMessageStatus = z.infer<typeof ChatMessageStatus>;

export interface Chat {
	readonly id: ChatId;
	readonly title: string;
	readonly agent: ChatAgent;
	readonly projectId?: ProjectId;
	readonly repo?: RepoRef;
	readonly claudeSessionId?: string;
	readonly status: ChatStatus;
	readonly error?: string;
	readonly createdAt: string;
	readonly updatedAt: string;
}

export interface ChatMessage {
	readonly id: ChatMessageId;
	readonly chatId: ChatId;
	readonly role: "user" | "assistant";
	readonly parts: readonly TranscriptPart[];
	readonly status: ChatMessageStatus;
	readonly createdAt: string;
}

export const NewChat = z.strictObject({
	agent: ChatAgentInput.default({ kind: "companion" }),
	projectId: ProjectId.optional(),
	repo: RepoKey.optional(),
	message: z.string().trim().min(1).max(100_000),
});
export type NewChat = z.infer<typeof NewChat>;

export const SendChatMessage = z.strictObject({
	message: z.string().trim().min(1).max(100_000),
});
export type SendChatMessage = z.infer<typeof SendChatMessage>;
