import { access, appendFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { git } from "../../git.ts";
import type { ChatId } from "../chat/model.ts";
import type { RunId, TranscriptPart } from "./model.ts";
import {
	type AgentToolSet,
	agentToolName,
	type ChatTurnEnd,
	type RuntimeAdapter,
	type SessionEnd,
} from "./runtime.ts";

export function stubGateFile(gateDir: string, runId: RunId): string {
	return join(gateDir, `${runId}.held`);
}

export function stubChatGateFile(gateDir: string, chatId: ChatId): string {
	return join(gateDir, `chat-${chatId}.held`);
}

/**
 * A run appends the brief to `README.md` and never runs git. A chat turn reports its folders and the Git repo that git finds from its working directory.
 * Each line `tool <name> <json>` in a brief or a prompt calls that Honeypot tool with that input. A brief `fail: <message>` ends the session failed after its edit.
 */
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
				await callTools(session.brief, session.tools, callId, session.onPart);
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
						access: turn.access,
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
				await callTools(turn.prompt, turn.tools, callId, turn.onPart);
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

async function callTools(
	text: string,
	set: AgentToolSet | undefined,
	callPrefix: string,
	onPart: ((part: TranscriptPart) => void) | undefined,
): Promise<void> {
	const lines = [...text.matchAll(/^tool (\w+) (\{.*\})$/gm)];
	for (const [index, [, name = "", json = "{}"]] of lines.entries()) {
		const callId = `${callPrefix}-tool-${index}`;
		const input = JSON.parse(json) as Record<string, unknown>;
		onPart?.({
			kind: "tool_call",
			callId,
			name: agentToolName({ name }),
			input,
		});
		const offered = set?.tools.find((entry) => entry.name === name);
		const result = offered
			? await offered.call(input)
			: { output: `no tool ${name} in this session`, isError: true };
		onPart?.({ kind: "tool_result", callId, ...result });
	}
}

async function exists(path: string): Promise<boolean> {
	try {
		await access(path);
		return true;
	} catch {
		return false;
	}
}
