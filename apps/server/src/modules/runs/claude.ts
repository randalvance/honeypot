import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	createSdkMcpServer,
	type Options,
	query,
	type SDKMessage,
	type SDKResultMessage,
	tool,
} from "@anthropic-ai/claude-agent-sdk";
import type { McpServerConfig, SkillRef } from "../agents/model.ts";
import type { TranscriptPart } from "./model.ts";
import {
	type AgentToolSet,
	type ChatTurn,
	type ChatTurnEnd,
	type RuntimeAdapter,
	type Session,
	type SessionEnd,
	toolServerName,
} from "./runtime.ts";

const pluginName = "honeypot";

const allowedTools = [
	"Read",
	"Glob",
	"Grep",
	"Edit",
	"Write",
	"Bash(git status *)",
	"Bash(git diff *)",
	"Bash(git log *)",
	"Bash(git add *)",
	"Bash(git commit *)",
];

const disallowedTools = [
	"Bash(git push *)",
	"Bash(git checkout *)",
	"Bash(git switch *)",
	"WebFetch",
	"WebSearch",
];

function extractSdkParts(message: SDKMessage): TranscriptPart[] {
	const parts: TranscriptPart[] = [];
	if (message.type === "assistant") {
		const content: unknown = message.message?.content;
		if (!Array.isArray(content)) return parts;
		for (const block of content) {
			if (!isRecord(block)) continue;
			if (
				block.type === "text" &&
				typeof block.text === "string" &&
				block.text.length > 0
			) {
				parts.push({ kind: "text", text: block.text });
			} else if (
				block.type === "thinking" &&
				typeof block.thinking === "string" &&
				block.thinking.length > 0
			) {
				parts.push({ kind: "reasoning", text: block.thinking });
			} else if (
				block.type === "tool_use" &&
				typeof block.id === "string" &&
				block.id.length > 0 &&
				typeof block.name === "string" &&
				block.name.length > 0
			) {
				parts.push({
					kind: "tool_call",
					callId: block.id,
					name: block.name,
					input: isRecord(block.input) ? block.input : {},
				});
			}
		}
		return parts;
	}
	if (message.type === "user") {
		const content: unknown = message.message?.content;
		if (!Array.isArray(content)) return parts;
		for (const block of content) {
			if (!isRecord(block)) continue;
			if (
				block.type === "tool_result" &&
				typeof block.tool_use_id === "string" &&
				block.tool_use_id.length > 0
			) {
				parts.push({
					kind: "tool_result",
					callId: block.tool_use_id,
					output: formatToolResultContent(block.content),
					isError: Boolean(block.is_error),
				});
			}
		}
	}
	return parts;
}

function extractSdkSessionId(message: SDKMessage): string | undefined {
	if (
		"session_id" in message &&
		typeof message.session_id === "string" &&
		message.session_id.length > 0
	) {
		return message.session_id;
	}
	return undefined;
}

export function createClaudeRuntime(deps: {
	readonly skillsDir: string;
	readonly executablePath?: string;
}): RuntimeAdapter {
	return {
		async run(session, signal) {
			const abortController = new AbortController();
			const abort = () => abortController.abort(signal.reason);
			signal.addEventListener("abort", abort, { once: true });
			try {
				signal.throwIfAborted();
				const plugin = await copySkillsIntoPlugin(
					session.agent.profile.skills,
					session.scratch,
					deps.skillsDir,
				);
				const messages = query({
					prompt: session.brief,
					options: runOptions(session, plugin, abortController, deps),
				});
				for await (const message of messages) {
					for (const part of extractSdkParts(message)) {
						session.onPart?.(part);
					}
					if (message.type === "result") return toEnd(message);
				}
				return {
					kind: "failed",
					message: "the agent stopped without a result",
				};
			} catch (error) {
				return {
					kind: "failed",
					message: error instanceof Error ? error.message : String(error),
				};
			} finally {
				signal.removeEventListener("abort", abort);
			}
		},

		async chat(turn, signal): Promise<ChatTurnEnd> {
			const abortController = new AbortController();
			const abort = () => abortController.abort(signal.reason);
			signal.addEventListener("abort", abort, { once: true });
			let sessionId = turn.resumeSessionId;
			let reportedSessionId = turn.resumeSessionId;
			try {
				signal.throwIfAborted();
				await mkdir(turn.cwd, { recursive: true });
				await mkdir(join(turn.scratch, "claude"), { recursive: true });
				const plugin = await copySkillsIntoPlugin(
					turn.skills,
					turn.scratch,
					deps.skillsDir,
				);
				const messages = query({
					prompt: turn.prompt,
					options: chatOptions(turn, plugin, abortController, deps),
				});
				for await (const message of messages) {
					const observed = extractSdkSessionId(message);
					if (observed !== undefined) {
						sessionId = observed;
						if (observed !== reportedSessionId) {
							reportedSessionId = observed;
							turn.onSessionId?.(observed);
						}
					}
					for (const part of extractSdkParts(message)) {
						turn.onPart?.(part);
					}
					if (message.type === "result") {
						return {
							...toEnd(message),
							...(sessionId === undefined ? {} : { sessionId }),
						};
					}
				}
				return {
					kind: "failed",
					message: "the agent stopped without a result",
					...(sessionId === undefined ? {} : { sessionId }),
				};
			} catch (error) {
				return {
					kind: "failed",
					message: error instanceof Error ? error.message : String(error),
					...(sessionId === undefined ? {} : { sessionId }),
				};
			} finally {
				signal.removeEventListener("abort", abort);
			}
		},
	};
}

function runOptions(
	session: Session,
	plugin: string | undefined,
	abortController: AbortController,
	deps: { readonly executablePath?: string },
): Options {
	const { profile } = session.agent;
	return {
		cwd: session.cwd,
		...(deps.executablePath === undefined
			? {}
			: { pathToClaudeCodeExecutable: deps.executablePath }),
		systemPrompt: {
			type: "preset",
			preset: "claude_code",
			append: briefing(session),
		},
		settingSources: [],
		strictMcpConfig: true,
		mcpServers: withTools(profile.mcpServers, session.tools),
		plugins: plugin === undefined ? [] : [{ type: "local", path: plugin }],
		skills: profile.skills.map((ref) => `${pluginName}:${ref}`),
		permissionMode: "acceptEdits",
		allowedTools: [
			...allowedTools,
			...Object.keys(withTools(profile.mcpServers, session.tools)).map(
				(name) => `mcp__${name}`,
			),
		],
		disallowedTools,
		maxTurns: 100,
		env: agentEnv(session.scratch, session.gitEnv),
		abortController,
	};
}

function chatOptions(
	turn: ChatTurn,
	plugin: string | undefined,
	abortController: AbortController,
	deps: { readonly executablePath?: string },
): Options {
	const { repoPath } = turn;
	return {
		cwd: turn.cwd,
		...(repoPath === undefined ? {} : { additionalDirectories: [repoPath] }),
		...(turn.resumeSessionId === undefined
			? {}
			: { resume: turn.resumeSessionId }),
		...(deps.executablePath === undefined
			? {}
			: { pathToClaudeCodeExecutable: deps.executablePath }),
		systemPrompt: turn.systemPrompt
			? {
					type: "preset",
					preset: "claude_code",
					append: turn.systemPrompt,
				}
			: { type: "preset", preset: "claude_code" },
		settingSources: [],
		strictMcpConfig: true,
		mcpServers: withTools(turn.mcpServers, turn.tools),
		plugins: plugin === undefined ? [] : [{ type: "local", path: plugin }],
		skills: turn.skills.map((ref) => `${pluginName}:${ref}`),
		permissionMode: "acceptEdits",
		allowedTools: [
			...allowedTools,
			// Claude Code never auto-approves `cd <repo> && git`, so the repo's git goes through `git -C`.
			// A rule matches the command as written, so each spelling of the path needs its own rule.
			...(repoPath === undefined
				? []
				: [
						`"${repoPath}"`,
						...(repoPath.includes(" ") ? [] : [repoPath]),
					].flatMap((path) =>
						["status", "diff", "log"].map(
							(command) => `Bash(git -C ${path} ${command} *)`,
						),
					)),
			...Object.keys(withTools(turn.mcpServers, turn.tools)).map(
				(name) => `mcp__${name}`,
			),
		],
		disallowedTools: [
			...disallowedTools,
			// An added directory lets `acceptEdits` approve `rm`, `mv`, and `sed` there. This rule denies those and the edit tools.
			...(repoPath === undefined ? [] : [`Edit(/${repoPath}/**)`]),
		],
		maxTurns: 100,
		env: agentEnv(turn.scratch, turn.gitEnv),
		abortController,
	};
}

/** The agent's own MCP servers plus Honeypot's tools as an in-process server, which wins the name `honeypot`. */
function withTools(
	mcpServers: Readonly<Record<string, McpServerConfig>>,
	set: AgentToolSet | undefined,
): NonNullable<Options["mcpServers"]> {
	if (set === undefined || set.tools.length === 0) return { ...mcpServers };
	return {
		...mcpServers,
		[toolServerName]: createSdkMcpServer({
			name: toolServerName,
			instructions: set.instructions,
			alwaysLoad: true,
			tools: set.tools.map((entry) =>
				tool(entry.name, entry.description, entry.input, async (input) => {
					const result = await entry.call(input);
					return {
						content: [{ type: "text", text: result.output }],
						isError: result.isError,
					};
				}),
			),
		}),
	};
}

function agentEnv(
	scratch: string,
	extra?: Readonly<Record<string, string>>,
): Record<string, string | undefined> {
	const { GITHUB_TOKEN: _github, GH_TOKEN: _gh, ...inherited } = process.env;
	return {
		...inherited,
		...extra,
		// Claude Code keeps its login under its config folder's name, so a folder of the agent's own has no login.
		...(hasClaudeCredential(inherited)
			? { CLAUDE_CONFIG_DIR: join(scratch, "claude") }
			: {}),
		CLAUDE_CODE_DISABLE_AUTO_MEMORY: "1",
	};
}

export function hasClaudeCredential(env: NodeJS.ProcessEnv): boolean {
	return Boolean(env.ANTHROPIC_API_KEY || env.CLAUDE_CODE_OAUTH_TOKEN);
}

async function copySkillsIntoPlugin(
	skills: readonly SkillRef[],
	scratch: string,
	skillsDir: string,
): Promise<string | undefined> {
	const root = join(scratch, "plugin");
	await rm(root, { recursive: true, force: true });
	if (skills.length === 0) return undefined;
	await mkdir(join(root, ".claude-plugin"), { recursive: true });
	await writeFile(
		join(root, ".claude-plugin", "plugin.json"),
		JSON.stringify({ name: pluginName }),
	);
	await Promise.all(
		skills.map((ref) =>
			cp(join(skillsDir, ref), join(root, "skills", ref), {
				recursive: true,
				dereference: true,
			}),
		),
	);
	return root;
}

function briefing(session: Session): string {
	const { agent, project, cwd, branch } = session;
	const sections = [agent.profile.systemPrompt];
	if (project.context.length > 0) {
		sections.push(
			`# Context for the project ${project.name}`,
			...project.context.map((entry) => `## ${entry.title}\n\n${entry.body}`),
		);
	}
	if (agent.memory.length > 0) {
		sections.push(
			"# Your memory notes",
			...agent.memory.map((note) => `## ${note.name}\n\n${note.body}`),
		);
	}
	sections.push(
		`# This run\n\nWork only in ${cwd}, on the branch ${branch}. You may commit as you go. When you finish, Honeypot commits whatever you leave uncommitted. Do not push, and do not switch branches.`,
	);
	return sections.filter((section) => section !== "").join("\n\n");
}

function toEnd(result: SDKResultMessage): SessionEnd {
	if (result.subtype === "success") {
		return result.is_error
			? { kind: "failed", message: result.result }
			: { kind: "finished" };
	}
	return {
		kind: "failed",
		message: [result.subtype, ...result.errors].join(": "),
	};
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatToolResultContent(content: unknown): string {
	if (typeof content === "string") return content;
	if (Array.isArray(content)) {
		return content
			.map((item) => {
				if (typeof item === "string") return item;
				if (isRecord(item) && typeof item.text === "string") return item.text;
				return JSON.stringify(item);
			})
			.join("\n");
	}
	if (content === undefined || content === null) return "";
	return JSON.stringify(content);
}
