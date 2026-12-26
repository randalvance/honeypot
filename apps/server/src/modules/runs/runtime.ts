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

/** One set of the tool sets of a session, with their instructions one after another. */
export function joinTools(
	...sets: (AgentToolSet | undefined)[]
): AgentToolSet | undefined {
	const present = sets.filter((set) => set !== undefined);
	if (present.length === 0) return undefined;
	return {
		instructions: present.map((set) => set.instructions).join("\n\n"),
		tools: present.flatMap((set) => set.tools),
	};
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

/** One tool call, as the agent's runtime is about to make it. */
export interface GateCall {
	/** The call's id in the agent's session. A transcript part carries the same id. */
	readonly callId: string;
	readonly tool: string;
	readonly input: Record<string, unknown>;
	/** The call comes from a subagent, which cannot stop and ask. */
	readonly subagent: boolean;
	/** The session's working folder and the folders it may touch, with the runtime's own folders added. */
	readonly cwd: string;
	readonly access: FolderAccess;
}

export type GateVerdict =
	| { readonly kind: "allow" }
	/** The agent reads `message` as the call's result. */
	| { readonly kind: "deny"; readonly message: string }
	/** The session stops on this call and ends `waiting`. Nothing runs. */
	| { readonly kind: "ask" };

/**
 * Decides every tool call of one run or chat turn. The store that starts the agent builds it,
 * so an adapter passes each call through and decides nothing. A check that throws blocks the call.
 */
export interface PermissionGate {
	check(call: GateCall): GateVerdict;
}

/** A tool call the session stopped on, to ask a person. */
export interface WaitingCall {
	readonly callId: string;
	readonly tool: string;
	readonly input: Record<string, unknown>;
	readonly cwd: string;
	readonly access: FolderAccess;
}

/**
 * How a session picks up after it stopped to ask. Without `prompt` the runtime makes the waiting call
 * again under the same id. With `prompt`, after a restart, the agent reads it and makes the call itself.
 * With `dropDeferredCall` as well, the runtime drops the waiting call and the prompt stands in for its result.
 */
export interface Resume {
	readonly sessionId: string;
	readonly prompt?: string;
	readonly dropDeferredCall?: boolean;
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
	/** The step visit this session works, for a run that follows a workflow: the step, the run's visit number from 0, which visit of the step this is from 1, and the outcomes it may report. */
	readonly step?: {
		readonly id: string;
		readonly visit: number;
		readonly round: number;
		readonly outcomes: readonly string[];
	};
	readonly permissions: PermissionGate;
	/** Set when the run carries on after a request. The brief is not sent again. */
	readonly resume?: Resume;
	readonly onSessionId?: (sessionId: string) => void;
	readonly onPart?: (part: TranscriptPart) => void;
}

export type SessionEnd =
	| { readonly kind: "finished" }
	| { readonly kind: "failed"; readonly message: string }
	/** The agent stopped on a call that needs a person. The session resumes by its id. */
	| {
			readonly kind: "waiting";
			readonly sessionId: string;
			readonly call: WaitingCall;
	  };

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
	/** The person's message. Unset when the turn carries on from a request. */
	readonly prompt?: string;
	/** Set when the turn carries on from a request, with what the agent is told after a restart. */
	readonly afterRequest?: Pick<Resume, "prompt" | "dropDeferredCall">;
	readonly tools?: AgentToolSet;
	readonly permissions: PermissionGate;
	readonly onSessionId?: (sessionId: string) => void;
	readonly onPart?: (part: TranscriptPart) => void;
}

export type ChatTurnEnd =
	| { readonly kind: "finished"; readonly sessionId?: string }
	| {
			readonly kind: "waiting";
			readonly sessionId: string;
			readonly call: WaitingCall;
	  }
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
