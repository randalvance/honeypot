import { z } from "zod";
import type { Agent, McpServerConfig, SkillRef } from "../agents/model.ts";
import type { ChatId } from "../chat/model.ts";
import type { Project, RepoRef } from "../projects/model.ts";
import type { FolderAccess } from "./access.ts";
import type { RunId, TranscriptPart } from "./model.ts";
import { createStubRuntime } from "./stub.ts";

/** Which adapter runs agents and chats. It is data, so `main.ts` builds it from the environment and the browser tests pick the stub. */
export const RuntimeConfig = z.discriminatedUnion("kind", [
	z.strictObject({
		kind: z.literal("claude"),
		executablePath: z.string().min(1).optional(),
	}),
	/** With `gateDir`, each session writes `<gateDir>/<runId>.held` (or `chat-<chatId>.held`) and holds until that file is gone or the signal aborts. */
	z.strictObject({
		kind: z.literal("stub"),
		gateDir: z.string().min(1).optional(),
	}),
]);
export type RuntimeConfig = z.infer<typeof RuntimeConfig>;

export interface AgentToolResult {
	readonly output: string;
	readonly isError: boolean;
}

/** One tool that Honeypot gives an agent on top of the runtime's own. */
export interface AgentTool {
	readonly name: string;
	readonly description: string;
	/** The input's fields. An adapter shows them to the model. */
	readonly input: z.ZodRawShape;
	/** Checks the input against `input`, runs the tool, and never rejects. */
	call(input: unknown): Promise<AgentToolResult>;
}

/**
 * The tools of one run or chat turn. The store that builds them binds what they may reach,
 * so an adapter passes each call through and decides nothing.
 */
export interface AgentToolSet {
	/** How and when to use the tools. An adapter gives it to the model with them. */
	readonly instructions: string;
	readonly tools: readonly AgentTool[];
}

/** The MCP server name the tools appear under, so an agent calls `mcp__honeypot__<name>`. */
export const toolServerName = "honeypot";

export function agentToolName(tool: Pick<AgentTool, "name">): string {
	return `mcp__${toolServerName}__${tool.name}`;
}

export function agentTool<Shape extends z.ZodRawShape>(definition: {
	readonly name: string;
	readonly description: string;
	readonly input: Shape;
	run(
		input: z.infer<z.ZodObject<Shape>>,
	): AgentToolResult | Promise<AgentToolResult>;
}): AgentTool {
	const schema = z.object(definition.input);
	return {
		name: definition.name,
		description: definition.description,
		input: definition.input,
		async call(input) {
			const parsed = schema.safeParse(input);
			if (!parsed.success) {
				return { output: z.prettifyError(parsed.error), isError: true };
			}
			try {
				return await definition.run(parsed.data);
			} catch (error) {
				return {
					output: error instanceof Error ? error.message : String(error),
					isError: true,
				};
			}
		},
	};
}

/** Everything one agent needs to work one brief. The runs store builds it, so an adapter never reads the database. */
export interface Session {
	readonly runId: RunId;
	/** The run's worktree. The agent works only here. */
	readonly cwd: string;
	readonly branch: string;
	/** The run's own folder outside the worktree, for agent config. It stays with the run. */
	readonly scratch: string;
	/** The only folders the agent may touch. */
	readonly access: FolderAccess;
	/** The identity and no-signing variables for any git the agent runs. */
	readonly gitEnv: Readonly<Record<string, string>>;
	readonly agent: Agent;
	readonly project: Pick<Project, "name" | "context">;
	readonly repo: RepoRef;
	readonly brief: string;
	readonly tools?: AgentToolSet;
	readonly onPart?: (part: TranscriptPart) => void;
}

export type SessionEnd =
	| { readonly kind: "finished" }
	| { readonly kind: "failed"; readonly message: string };

export interface ChatTurn {
	readonly chatId: ChatId;
	/** The chat's own empty folder. It is never a repo, so the Claude session it keys stays resumable. */
	readonly cwd: string;
	readonly scratch: string;
	/** The only folders the agent may touch. */
	readonly access: FolderAccess;
	/** The local repo the chat was started on. The agent may read it and run `git status`, `diff`, and `log` on it, and may not change it. The chats store leaves it out for a path that a permission rule would not take literally. */
	readonly repoPath?: string;
	/** Variables for any git the agent runs. They stop git in `cwd` from finding a repo in a parent folder and from writing to a repo it only reads. */
	readonly gitEnv: Readonly<Record<string, string>>;
	readonly resumeSessionId?: string;
	readonly systemPrompt: string;
	readonly skills: readonly SkillRef[];
	readonly mcpServers: Readonly<Record<string, McpServerConfig>>;
	readonly prompt: string;
	readonly tools?: AgentToolSet;
	readonly onSessionId?: (sessionId: string) => void;
	readonly onPart?: (part: TranscriptPart) => void;
}

export type ChatTurnEnd =
	| { readonly kind: "finished"; readonly sessionId?: string }
	| {
			readonly kind: "failed";
			readonly message: string;
			readonly sessionId?: string;
	  };

export interface RuntimeAdapter {
	/**
	 * Runs the agent until it stops. An agent failure resolves `failed` and never rejects.
	 * After `signal` aborts, it ends the agent and settles promptly. The caller checks the signal.
	 */
	run(session: Session, signal: AbortSignal): Promise<SessionEnd>;
	/**
	 * Runs one turn of a chat session. Resolves `finished` or `failed` and never rejects.
	 * After `signal` aborts, it ends the agent and settles promptly. The caller checks the signal.
	 */
	chat(turn: ChatTurn, signal: AbortSignal): Promise<ChatTurnEnd>;
}

export function createRuntime(
	config: RuntimeConfig,
	deps: {
		readonly skillsDir: string;
		/** Folders no agent reads unless its `FolderAccess` names a folder inside: Honeypot's data, workspace, and checkout. */
		readonly hiddenDirs: readonly string[];
	},
): RuntimeAdapter {
	switch (config.kind) {
		case "claude": {
			const claudeDeps = {
				skillsDir: deps.skillsDir,
				hiddenDirs: deps.hiddenDirs,
				...(config.executablePath === undefined
					? {}
					: { executablePath: config.executablePath }),
			};
			return {
				async run(session, signal) {
					try {
						// Imported on first use, so a process on the stub never loads the SDK.
						const { createClaudeRuntime } = await import("./claude.ts");
						return await createClaudeRuntime(claudeDeps).run(session, signal);
					} catch (error) {
						return {
							kind: "failed",
							message: error instanceof Error ? error.message : String(error),
						};
					}
				},
				async chat(turn, signal) {
					try {
						const { createClaudeRuntime } = await import("./claude.ts");
						return await createClaudeRuntime(claudeDeps).chat(turn, signal);
					} catch (error) {
						return {
							kind: "failed",
							message: error instanceof Error ? error.message : String(error),
							...(turn.resumeSessionId === undefined
								? {}
								: { sessionId: turn.resumeSessionId }),
						};
					}
				},
			};
		}
		case "stub":
			return createStubRuntime(config);
	}
}
