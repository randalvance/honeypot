import { randomUUID } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { Database, Reader } from "../../db.ts";
import type { ServerEvent } from "../../events.ts";
import { agentGitEnv } from "../../git.ts";
import { ApiError, notFound } from "../../http.ts";
import { emptyProfile, type MemoryNote } from "../agents/model.ts";
import type { Agents } from "../agents/store.ts";
import type { Boards } from "../boards/store.ts";
import { boardTools } from "../boards/tools.ts";
import type { RequestOwner } from "../permissions/model.ts";
import type { GateScope, PermissionsStore } from "../permissions/store.ts";
import {
	type Project,
	type RepoRef,
	repoKey,
	repoRef,
	sameRepoKey,
} from "../projects/model.ts";
import type { Projects } from "../projects/store.ts";
import type { QuestionsStore } from "../questions/store.ts";
import { TranscriptPart } from "../runs/model.ts";
import {
	type ChatTurn,
	createRuntime,
	joinTools,
	type RuntimeConfig,
} from "../runs/runtime.ts";
import {
	type Chat,
	type ChatAgent,
	ChatId,
	type ChatMessage,
	ChatMessageId,
	ChatMessageStatus,
	type NewChat,
	type SendChatMessage,
} from "./model.ts";
import { chatMessages, chats } from "./schema.ts";

export interface ChatDetail {
	readonly chat: Chat;
	readonly messages: ChatMessage[];
}

export interface Chats {
	/** Ordered newest `updatedAt` first. */
	list(): Chat[];
	/** Throws `not_found` for a missing chat. */
	get(id: ChatId): ChatDetail;
	/** Creates a chat, appends the first user message and streaming assistant message, and starts the first turn. */
	create(input: NewChat): ChatDetail;
	/** Appends a follow-up user message and starts a resumed turn. Throws `conflict` if the chat is running or waiting. */
	send(id: ChatId, input: SendChatMessage): ChatDetail;
	/** Stops a running or waiting turn, marks its streaming message `stopped`, and withdraws its request. Throws `not_found` for a missing chat. */
	stop(id: ChatId): Chat;
	/** Deletes a chat and its messages, and withdraws its request. Idempotent. */
	remove(id: ChatId): void;
	/** Carries a waiting chat's turn on once its request has an answer. Does nothing for any other chat. Idempotent. */
	carryOn(id: ChatId): void;
	/**
	 * Settles every chat a previous process left unfinished. A chat that waits for an answer keeps waiting.
	 * A chat whose answer the agent never got carries on and applies it once. A chat that was working fails
	 * and its streaming message becomes `stopped`. The error says so when an allowed action was running,
	 * because nobody knows whether it finished. Idempotent.
	 */
	recover(): void;
	/** Aborts every live turn without writing and resolves once all in-flight turns settle. */
	close(): Promise<void>;
}

const rowid = sql`rowid`;

export function createChats(deps: {
	readonly db: Database;
	readonly projects: Projects;
	readonly agents: Agents;
	readonly boards: Boards;
	readonly permissions: PermissionsStore;
	readonly questions: QuestionsStore;
	readonly workspaceDir: string;
	readonly skillsDir: string;
	readonly hiddenDirs: readonly string[];
	readonly runtime: RuntimeConfig;
}): Chats {
	const { db, projects, agents, boards, permissions, questions } = deps;
	const workspaceRoot = resolve(deps.workspaceDir);
	const runtime = createRuntime(deps.runtime, {
		skillsDir: deps.skillsDir,
		hiddenDirs: deps.hiddenDirs,
	});
	const live = new Map<
		ChatId,
		{ readonly controller: AbortController; readonly settled: Promise<void> }
	>();
	const inFlight = new Set<Promise<void>>();
	let closing: Promise<void> | undefined;

	const changed = (chatId: ChatId): ServerEvent[] => [
		{ type: "chat.changed", chatId },
	];

	const get = (id: ChatId): ChatDetail => {
		const row = requireChat(db.read, id);
		const messages = db.read
			.select()
			.from(chatMessages)
			.where(eq(chatMessages.chatId, id))
			.orderBy(asc(rowid))
			.all()
			.map(toMessage);
		return { chat: toChat(row), messages };
	};

	const buildTurnContext = (chat: Chat) => {
		let profile = emptyProfile;
		let memory: readonly MemoryNote[] = [];
		if (chat.agent.kind === "companion") {
			profile = agents.companion().profile;
		} else {
			try {
				const agent = agents.getAgent(chat.agent.agentId);
				profile = agent.profile;
				memory = agent.memory;
			} catch (error) {
				if (
					!(error instanceof ApiError && error.body.error.code === "not_found")
				) {
					throw error;
				}
			}
		}
		let project: Project | undefined;
		if (chat.projectId !== undefined) {
			try {
				project = projects.get(chat.projectId);
			} catch (error) {
				if (
					!(error instanceof ApiError && error.body.error.code === "not_found")
				) {
					throw error;
				}
			}
		}
		const sections = [profile.systemPrompt];
		if (project !== undefined && project.context.length > 0) {
			sections.push(
				`# Context for the project ${project.name}`,
				...project.context.map((entry) => `## ${entry.title}\n\n${entry.body}`),
			);
		}
		if (chat.repo !== undefined) {
			const repoSummary =
				chat.repo.kind === "github"
					? `${chat.repo.owner}/${chat.repo.name} (default branch ${chat.repo.defaultBranch})`
					: `${chat.repo.path} (default branch ${chat.repo.defaultBranch}). You may read this folder and you may not change it. Your working directory is a separate empty folder, so name files here by absolute path. ${
							readablePath(chat.repo) === undefined
								? "Read it with the Read, Glob, and Grep tools. Bash and git cannot reach it."
								: `Run git as \`git -C "${chat.repo.path}"\` with \`status\`, \`diff\`, or \`log\`. No other git command is allowed, and neither is \`cd\` into the folder before git.`
						}`;
			sections.push(`# Repo\n\n${repoSummary}`);
		}
		if (memory.length > 0) {
			sections.push(
				"# Your memory notes",
				...memory.map((note) => `## ${note.name}\n\n${note.body}`),
			);
		}
		return {
			systemPrompt: sections.filter((section) => section !== "").join("\n\n"),
			skills: profile.skills,
			mcpServers: profile.mcpServers,
		};
	};

	const ownerOf = (id: ChatId): RequestOwner => ({ kind: "chat", chatId: id });
	const scopeOf = (chat: Chat): GateScope => ({
		subject: chat.agent.kind === "agent" ? chat.agent.agentId : "companion",
		agentName: chat.agent.kind === "agent" ? chat.agent.name : "Companion",
		owner: ownerOf(chat.id),
		ownerLabel: chat.title,
		...(chat.projectId === undefined ? {} : { projectId: chat.projectId }),
	});

	const driveTurn = async (
		chat: Chat,
		messageId: ChatMessageId,
		input: TurnInput,
		resumeSessionId: string | undefined,
		signal: AbortSignal,
	): Promise<"waiting" | undefined> => {
		const scope = scopeOf(chat);
		const chatDir = join(workspaceRoot, "chats", `chat-${chat.id}`);
		const cwd = join(chatDir, "cwd");
		const scratch = join(chatDir, "scratch");
		const context = buildTurnContext(chat);
		const repoPath = chat.repo && readablePath(chat.repo);
		const tools = joinTools(
			chat.projectId === undefined
				? undefined
				: boardTools(
						boards,
						chat.projectId,
						chat.agent.kind === "agent" ? chat.agent.agentId : undefined,
					),
			questions.tools(scope.owner),
		);

		const failTurn = (message: string, sessionId?: string) => {
			if (signal.aborted) return;
			db.commit((tx) => {
				const now = new Date().toISOString();
				tx.update(chatMessages)
					.set({ status: "error" })
					.where(
						and(
							eq(chatMessages.id, messageId),
							eq(chatMessages.status, "streaming"),
						),
					)
					.run();
				const { changes } = tx
					.update(chats)
					.set({
						status: "failed",
						error: message,
						...(sessionId === undefined ? {} : { claudeSessionId: sessionId }),
						updatedAt: now,
					})
					.where(and(eq(chats.id, chat.id), eq(chats.status, "running")))
					.run();
				return {
					value: undefined,
					events: changes > 0 ? changed(chat.id) : [],
				};
			});
		};

		try {
			await mkdir(cwd, { recursive: true });
			await mkdir(scratch, { recursive: true });
		} catch (error) {
			failTurn(error instanceof Error ? error.message : String(error));
			return undefined;
		}

		const end = await runtime.chat(
			{
				chatId: chat.id,
				cwd,
				scratch,
				access: {
					write: [cwd],
					read: chat.repo?.kind === "local" ? [chat.repo.path] : [],
					commands: { read: [], write: [] },
				},
				...(repoPath === undefined ? {} : { repoPath }),
				gitEnv: {
					...agentGitEnv(),
					GIT_CEILING_DIRECTORIES: chatDir,
					// `git status` otherwise rewrites the index of the folder it reads.
					GIT_OPTIONAL_LOCKS: "0",
				},
				...(resumeSessionId === undefined ? {} : { resumeSessionId }),
				systemPrompt: context.systemPrompt,
				skills: context.skills,
				mcpServers: context.mcpServers,
				...input,
				permissions: permissions.gate(scope),
				...(tools === undefined ? {} : { tools }),
				onSessionId: (sessionId) => {
					if (signal.aborted) return;
					db.commit((tx) => {
						tx.update(chats)
							.set({
								claudeSessionId: sessionId,
								updatedAt: new Date().toISOString(),
							})
							.where(eq(chats.id, chat.id))
							.run();
						return { value: undefined, events: [] };
					});
				},
				onPart: (part) => {
					if (signal.aborted) return;
					db.commit((tx) => {
						const row = tx
							.select({ parts: chatMessages.parts })
							.from(chatMessages)
							.where(
								and(
									eq(chatMessages.id, messageId),
									eq(chatMessages.status, "streaming"),
								),
							)
							.get();
						if (!row) return { value: undefined, events: [] };
						const nextParts = [...row.parts, part];
						tx.update(chatMessages)
							.set({ parts: nextParts })
							.where(eq(chatMessages.id, messageId))
							.run();
						tx.update(chats)
							.set({ updatedAt: new Date().toISOString() })
							.where(eq(chats.id, chat.id))
							.run();
						return {
							value: undefined,
							events: [
								{
									type: "chat.part",
									chatId: chat.id,
									messageId,
									part,
								},
							],
						};
					});
					if (part.kind === "tool_result") {
						permissions.finished(scope.owner, part.callId);
					}
				},
			},
			signal,
		);

		if (signal.aborted) return;
		if (end.kind === "waiting") {
			// The request first: a stop between the two writes leaves a running chat with a waiting request, which `recover` reads as waiting.
			permissions.ask(scope, end.call);
			db.commit((tx) => {
				const { changes } = tx
					.update(chats)
					.set({
						status: "waiting",
						claudeSessionId: end.sessionId,
						updatedAt: new Date().toISOString(),
					})
					.where(and(eq(chats.id, chat.id), eq(chats.status, "running")))
					.run();
				return {
					value: undefined,
					events: changes > 0 ? changed(chat.id) : [],
				};
			});
			return "waiting";
		}
		permissions.endTurn(scope.owner);
		if (end.kind === "failed") {
			failTurn(end.message, end.sessionId);
			return undefined;
		}
		db.commit((tx) => {
			const now = new Date().toISOString();
			tx.update(chatMessages)
				.set({ status: "done" })
				.where(
					and(
						eq(chatMessages.id, messageId),
						eq(chatMessages.status, "streaming"),
					),
				)
				.run();
			const { changes } = tx
				.update(chats)
				.set({
					status: "idle",
					error: null,
					...(end.sessionId === undefined
						? {}
						: { claudeSessionId: end.sessionId }),
					updatedAt: now,
				})
				.where(and(eq(chats.id, chat.id), eq(chats.status, "running")))
				.run();
			return { value: undefined, events: changes > 0 ? changed(chat.id) : [] };
		});
		return undefined;
	};

	const launchTurn = (
		chat: Chat,
		messageId: ChatMessageId,
		input: TurnInput,
		resumeSessionId: string | undefined,
	) => {
		const controller = new AbortController();
		const settled: Promise<void> = driveTurn(
			chat,
			messageId,
			input,
			resumeSessionId,
			controller.signal,
		)
			.catch((error: unknown) => {
				console.error(`chat ${chat.id} turn failed unexpectedly`, error);
				return undefined;
			})
			.then((state) => {
				if (live.get(chat.id)?.controller === controller) {
					live.delete(chat.id);
				}
				inFlight.delete(settled);
				// The answer can arrive before the chat says it waits.
				if (state === "waiting") carryOn(chat.id);
			});
		live.set(chat.id, { controller, settled });
		inFlight.add(settled);
	};

	/** The assistant message the turn was writing when it stopped to ask. */
	const openMessage = (id: ChatId): ChatMessageId | undefined =>
		db.read
			.select({ id: chatMessages.id })
			.from(chatMessages)
			.where(
				and(eq(chatMessages.chatId, id), eq(chatMessages.status, "streaming")),
			)
			.orderBy(desc(rowid))
			.get()?.id;

	const carryOn = (id: ChatId) => {
		if (closing !== undefined || live.has(id)) return;
		const row = db.read.select().from(chats).where(eq(chats.id, id)).get();
		if (row?.status !== "waiting") return;
		const unsettled = permissions.unsettled(ownerOf(id));
		if (unsettled?.kind === "waiting") return;
		const messageId = openMessage(id);
		const { claudeSessionId } = row;
		if (messageId === undefined || claudeSessionId === null) return;
		const resumed = db.commit((tx) => {
			const { changes } = tx
				.update(chats)
				.set({ status: "running", updatedAt: new Date().toISOString() })
				.where(and(eq(chats.id, id), eq(chats.status, "waiting")))
				.run();
			return { value: changes > 0, events: changes > 0 ? changed(id) : [] };
		});
		if (!resumed) return;
		launchTurn(
			toChat(requireChat(db.read, id)),
			messageId,
			{
				afterRequest:
					unsettled?.kind === "answered" && unsettled.dropsCall
						? { prompt: unsettled.prompt, dropDeferredCall: true }
						: {},
			},
			claudeSessionId,
		);
	};

	return {
		list() {
			return db.read
				.select()
				.from(chats)
				.orderBy(desc(chats.updatedAt), desc(rowid))
				.all()
				.map(toChat);
		},

		get,

		create(input) {
			if (closing !== undefined) throw new Error("the chats store is closed");
			if (input.repo !== undefined && input.projectId === undefined) {
				throw new ApiError({
					code: "invalid_request",
					message: "repo requires projectId",
					issues: [{ path: "repo", message: "requires projectId" }],
				});
			}
			let repo: RepoRef | undefined;
			if (input.projectId !== undefined) {
				const project = projects.get(input.projectId);
				const requestedRepo = input.repo;
				if (requestedRepo !== undefined) {
					const matched = project.repos.find((r) =>
						sameRepoKey(repoKey(r), requestedRepo),
					);
					if (!matched) {
						throw new ApiError({
							code: "not_found",
							message: `the project has no repo ${requestedRepo}`,
						});
					}
					repo = matched;
				}
			}
			let agent: ChatAgent;
			if (input.agent.kind === "agent") {
				const { id, name } = agents.getAgent(input.agent.agentId);
				agent = { kind: "agent", agentId: id, name };
			} else {
				agent = { kind: "companion" };
			}

			const id = ChatId.parse(randomUUID());
			const userMessageId = ChatMessageId.parse(randomUUID());
			const assistantMessageId = ChatMessageId.parse(randomUUID());
			const now = new Date().toISOString();
			db.commit((tx) => {
				tx.insert(chats)
					.values({
						id,
						title: chatTitle(input.message),
						agentKind: agent.kind,
						agentId: agent.kind === "agent" ? agent.agentId : null,
						agentName: agent.kind === "agent" ? agent.name : null,
						projectId: input.projectId ?? null,
						repoKind: repo?.kind ?? null,
						repoKey: repo ? repoKey(repo) : null,
						repoDefaultBranch: repo?.defaultBranch ?? null,
						claudeSessionId: null,
						status: "running",
						error: null,
						createdAt: now,
						updatedAt: now,
					})
					.run();
				tx.insert(chatMessages)
					.values([
						{
							id: userMessageId,
							chatId: id,
							role: "user",
							parts: [{ kind: "text", text: input.message }],
							status: "done",
							createdAt: now,
						},
						{
							id: assistantMessageId,
							chatId: id,
							role: "assistant",
							parts: [],
							status: "streaming",
							createdAt: now,
						},
					])
					.run();
				return { value: undefined, events: changed(id) };
			});
			const detail = get(id);
			launchTurn(
				detail.chat,
				assistantMessageId,
				{ prompt: input.message },
				undefined,
			);
			return detail;
		},

		send(id, input) {
			if (closing !== undefined) throw new Error("the chats store is closed");
			const userMessageId = ChatMessageId.parse(randomUUID());
			const assistantMessageId = ChatMessageId.parse(randomUUID());
			const { resumeSessionId } = db.commit((tx) => {
				const row = requireChat(tx, id);
				if (row.status === "running") {
					throw new ApiError({
						code: "conflict",
						message: "chat already has a running turn",
					});
				}
				if (row.status === "waiting") {
					throw new ApiError({
						code: "conflict",
						message: "the chat is waiting for your answer to a request",
					});
				}
				const now = new Date().toISOString();
				tx.update(chats)
					.set({ status: "running", error: null, updatedAt: now })
					.where(eq(chats.id, id))
					.run();
				tx.insert(chatMessages)
					.values([
						{
							id: userMessageId,
							chatId: id,
							role: "user",
							parts: [{ kind: "text", text: input.message }],
							status: "done",
							createdAt: now,
						},
						{
							id: assistantMessageId,
							chatId: id,
							role: "assistant",
							parts: [],
							status: "streaming",
							createdAt: now,
						},
					])
					.run();
				return {
					value: { resumeSessionId: row.claudeSessionId ?? undefined },
					events: changed(id),
				};
			});
			const detail = get(id);
			launchTurn(
				detail.chat,
				assistantMessageId,
				{ prompt: input.message },
				resumeSessionId,
			);
			return detail;
		},

		stop(id) {
			requireChat(db.read, id);
			live.get(id)?.controller.abort();
			permissions.withdraw(ownerOf(id), "The chat was stopped.");
			db.commit((tx) => {
				const now = new Date().toISOString();
				tx.update(chatMessages)
					.set({ status: "stopped" })
					.where(
						and(
							eq(chatMessages.chatId, id),
							eq(chatMessages.status, "streaming"),
						),
					)
					.run();
				const { changes } = tx
					.update(chats)
					.set({ status: "idle", error: null, updatedAt: now })
					.where(
						and(
							eq(chats.id, id),
							inArray(chats.status, ["running", "waiting"]),
						),
					)
					.run();
				return { value: undefined, events: changes > 0 ? changed(id) : [] };
			});
			return toChat(requireChat(db.read, id));
		},

		remove(id) {
			live.get(id)?.controller.abort();
			permissions.withdraw(ownerOf(id), "The chat was deleted.");
			db.commit((tx) => {
				const { changes } = tx.delete(chats).where(eq(chats.id, id)).run();
				return { value: undefined, events: changes > 0 ? changed(id) : [] };
			});
		},

		carryOn,

		recover() {
			const unfinished = db.read
				.select()
				.from(chats)
				.where(inArray(chats.status, ["running", "waiting"]))
				.all();
			for (const row of unfinished) {
				if (live.has(row.id)) continue;
				if (row.status === "waiting") {
					carryOn(row.id);
					continue;
				}
				const unsettled = permissions.unsettled(ownerOf(row.id));
				if (unsettled?.kind === "waiting") {
					db.commit((tx) => {
						tx.update(chats)
							.set({ status: "waiting" })
							.where(and(eq(chats.id, row.id), eq(chats.status, "running")))
							.run();
						return { value: undefined, events: changed(row.id) };
					});
					continue;
				}
				const messageId = openMessage(row.id);
				if (
					unsettled?.kind === "answered" &&
					row.claudeSessionId !== null &&
					messageId !== undefined
				) {
					launchTurn(
						toChat(row),
						messageId,
						{
							afterRequest: {
								prompt: unsettled.prompt,
								dropDeferredCall: unsettled.dropsCall,
							},
						},
						row.claudeSessionId,
					);
					continue;
				}
				if (unsettled?.kind === "unknown") {
					permissions.lostTrack(unsettled.request.id);
				}
				db.commit((tx) => {
					tx.update(chatMessages)
						.set({ status: "stopped" })
						.where(
							and(
								eq(chatMessages.chatId, row.id),
								eq(chatMessages.status, "streaming"),
							),
						)
						.run();
					tx.update(chats)
						.set({
							status: "failed",
							error:
								unsettled?.kind === "unknown"
									? `the server stopped while an action you allowed was running: ${unsettled.request.action.target}. It is not known whether it finished`
									: "the server stopped during the turn",
							updatedAt: new Date().toISOString(),
						})
						.where(and(eq(chats.id, row.id), eq(chats.status, "running")))
						.run();
					return { value: undefined, events: changed(row.id) };
				});
			}
		},

		close() {
			closing ??= (async () => {
				for (const { controller } of live.values()) controller.abort();
				await Promise.all([...inFlight]);
			})();
			return closing;
		},
	};
}

type TurnInput = Pick<ChatTurn, "prompt"> | Pick<ChatTurn, "afterRequest">;

/**
 * The folder a chat may read with Bash and git, or undefined for a GitHub repo and for a path with a character
 * that a permission rule or a double-quoted shell word would not take literally. Such a chat gets no rule at all.
 */
function readablePath(repo: RepoRef): string | undefined {
	return repo.kind === "local" && /^[\w /.@+=,:~%-]+$/.test(repo.path)
		? repo.path
		: undefined;
}

function requireChat(read: Reader, id: ChatId) {
	const row = read.select().from(chats).where(eq(chats.id, id)).get();
	if (!row) throw new ApiError(notFound("chat").error);
	return row;
}

function chatTitle(message: string): string {
	const firstLine = message.split("\n")[0]?.trim() ?? "";
	return [...firstLine].slice(0, 80).join("");
}

function toChat(row: typeof chats.$inferSelect): Chat {
	const agent: ChatAgent =
		row.agentKind === "agent" && row.agentId !== null && row.agentName !== null
			? { kind: "agent", agentId: row.agentId, name: row.agentName }
			: { kind: "companion" };
	const repo =
		row.repoKind !== null &&
		row.repoKey !== null &&
		row.repoDefaultBranch !== null
			? repoRef(row.repoKind, row.repoKey, row.repoDefaultBranch)
			: undefined;
	return {
		id: row.id,
		title: row.title,
		agent,
		...(row.projectId === null ? {} : { projectId: row.projectId }),
		...(repo === undefined ? {} : { repo }),
		...(row.claudeSessionId === null
			? {}
			: { claudeSessionId: row.claudeSessionId }),
		status: row.status,
		...(row.error === null ? {} : { error: row.error }),
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

function toMessage(row: typeof chatMessages.$inferSelect): ChatMessage {
	return {
		id: row.id,
		chatId: row.chatId,
		role: row.role,
		parts: row.parts.map((part) => TranscriptPart.parse(part)),
		status: ChatMessageStatus.parse(row.status),
		createdAt: row.createdAt,
	};
}
