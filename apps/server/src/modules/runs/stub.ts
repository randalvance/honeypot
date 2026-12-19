import { access, appendFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { git } from "../../git.ts";
import type { ChatId } from "../chat/model.ts";
import type { RunId } from "./model.ts";
import type { ChatTurnEnd, RuntimeAdapter, SessionEnd } from "./runtime.ts";

export function stubGateFile(gateDir: string, runId: RunId): string {
	return join(gateDir, `${runId}.held`);
}

export function stubChatGateFile(gateDir: string, chatId: ChatId): string {
	return join(gateDir, `chat-${chatId}.held`);
}

/** A run appends the brief to `README.md` and never runs git. A chat turn reports its folders and the Git repo that git finds from its working directory. A brief `fail: <message>` ends the session failed after its edit. */
export function createStubRuntime(config: {
	readonly gateDir?: string;
}): RuntimeAdapter {
	return {
		async run(session, signal): Promise<SessionEnd> {
			const callId = `stub-${session.runId}`;
			try {
				session.onPart?.({
					kind: "tool_call",
					callId,
					name: "Edit",
					input: { file_path: "README.md", brief: session.brief },
				});
				await appendFile(join(session.cwd, "README.md"), `${session.brief}\n`);
				session.onPart?.({
					kind: "tool_result",
					callId,
					output: "Updated README.md",
					isError: false,
				});
				if (config.gateDir !== undefined) {
					const gate = stubGateFile(config.gateDir, session.runId);
					await writeFile(gate, "");
					while (await exists(gate)) await delay(20, undefined, { signal });
				}
			} catch (error) {
				return {
					kind: "failed",
					message: error instanceof Error ? error.message : String(error),
				};
			}
			const failure = /^fail:\s*(.+)/.exec(session.brief);
			if (failure?.[1] !== undefined) {
				return { kind: "failed", message: failure[1] };
			}
			session.onPart?.({
				kind: "text",
				text: `Updated README.md with: ${session.brief}`,
			});
			return { kind: "finished" };
		},

		async chat(turn, signal): Promise<ChatTurnEnd> {
			const sessionId = `stub-session-${turn.chatId}`;
			try {
				turn.onSessionId?.(sessionId);
				turn.onPart?.({
					kind: "reasoning",
					text: `Planning response for: ${turn.prompt}`,
				});
				const callId = `call-${turn.chatId}-${Date.now()}`;
				turn.onPart?.({
					kind: "tool_call",
					callId,
					name: "Read",
					input: {
						cwd: turn.cwd,
						...(turn.repoPath === undefined ? {} : { repoPath: turn.repoPath }),
					},
				});
				const enclosingRepo = await git(
					turn.cwd,
					["rev-parse", "--show-toplevel"],
					{ env: turn.gitEnv, signal },
				).catch(() => undefined);
				turn.onPart?.({
					kind: "tool_result",
					callId,
					output: `Workspace ready at ${turn.cwd}, ${enclosingRepo === undefined ? "outside any Git repo" : `inside the Git repo ${enclosingRepo}`}`,
					isError: false,
				});
				if (config.gateDir !== undefined) {
					const gate = stubChatGateFile(config.gateDir, turn.chatId);
					await writeFile(gate, "");
					while (await exists(gate)) await delay(20, undefined, { signal });
				}
			} catch (error) {
				return {
					kind: "failed",
					message: error instanceof Error ? error.message : String(error),
					sessionId,
				};
			}
			const failure = /^fail:\s*(.+)/.exec(turn.prompt);
			if (failure?.[1] !== undefined) {
				return { kind: "failed", message: failure[1], sessionId };
			}
			turn.onPart?.({
				kind: "text",
				text: turn.resumeSessionId
					? `Resumed (${turn.resumeSessionId}): ${turn.prompt}`
					: `Echo: ${turn.prompt}`,
			});
			return { kind: "finished", sessionId };
		},
	};
}

async function exists(path: string): Promise<boolean> {
	try {
		await access(path);
		return true;
	} catch {
		return false;
	}
}
