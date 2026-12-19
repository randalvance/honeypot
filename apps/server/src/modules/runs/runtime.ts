import { z } from "zod";
import type { Agent, McpServerConfig, SkillRef } from "../agents/model.ts";
import type { ChatId } from "../chat/model.ts";
import type { Project, RepoRef } from "../projects/model.ts";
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

/** Everything one agent needs to work one brief. The runs store builds it, so an adapter never reads the database. */
export interface Session {
	readonly runId: RunId;
	/** The run's worktree. The agent works only here. */
	readonly cwd: string;
	readonly branch: string;
	/** The run's own folder outside the worktree, for agent config. It stays with the run. */
	readonly scratch: string;
	/** The identity and no-signing variables for any git the agent runs. */
	readonly gitEnv: Readonly<Record<string, string>>;
	readonly agent: Agent;
	readonly project: Pick<Project, "name" | "context">;
	readonly repo: RepoRef;
	readonly brief: string;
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
	/** The local repo the chat was started on. The agent may read it and run `git status`, `diff`, and `log` on it, and may not change it. The chats store leaves it out for a path that a permission rule would not take literally. */
	readonly repoPath?: string;
	/** Variables for any git the agent runs. They stop git in `cwd` from finding a repo in a parent folder and from writing to a repo it only reads. */
	readonly gitEnv: Readonly<Record<string, string>>;
	readonly resumeSessionId?: string;
	readonly systemPrompt: string;
	readonly skills: readonly SkillRef[];
	readonly mcpServers: Readonly<Record<string, McpServerConfig>>;
	readonly prompt: string;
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
	deps: { readonly skillsDir: string },
): RuntimeAdapter {
	switch (config.kind) {
		case "claude": {
			const claudeDeps = {
				skillsDir: deps.skillsDir,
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
