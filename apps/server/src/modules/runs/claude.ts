import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import {
	createSdkMcpServer,
	type Options,
	query,
	type SDKMessage,
	type SDKResultMessage,
	type SDKUserMessage,
	tool,
} from "@anthropic-ai/claude-agent-sdk";
import type { McpServerConfig, SkillRef } from "../agents/model.ts";
import { describeAccess, type FolderAccess } from "./access.ts";
import type { TranscriptPart } from "./model.ts";
import {
	type AgentToolSet,
	type ChatTurn,
	type ChatTurnEnd,
	type PermissionGate,
	type Resume,
	type RuntimeAdapter,
	type Session,
	type SessionEnd,
	toolServerName,
	type WaitingCall,
} from "./runtime.ts";

const pluginName = "honeypot";

/** The fixed refusals. Claude Code denies these itself, whatever Honeypot's permission check answers. */
const disallowedTools = [
	"Bash(git push *)",
	"Bash(git checkout *)",
	"Bash(git switch *)",
	"WebFetch",
	"WebSearch",
];

const permissionsBriefing =
	"# Permissions\n\nHoneypot checks every tool call against the owner's permissions before it runs. Some calls stop and wait for the owner to answer, which can take a long time. A denied call returns the reason as its result, with the owner's note when there is one. Work from that. Do not retry a denied call, and do not look for another way to do the same thing. Make a call that changes something by itself, and wait for its result before any call that depends on it. Calls made together are answered one at a time, in no fixed order.";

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

interface Deps {
	readonly skillsDir: string;
	readonly hiddenDirs: readonly string[];
	readonly executablePath?: string;
}

export function createClaudeRuntime(deps: Deps): RuntimeAdapter {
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
				const { options, access } = runOptions(
					session,
					plugin,
					abortController,
					deps,
				);
				const input = promptInput(
					session.resume === undefined ? session.brief : session.resume.prompt,
					abortController.signal,
				);
				let sessionId = session.resume?.sessionId;
				try {
					for await (const message of query({
						prompt: input.prompt,
						options,
					})) {
						const observed = extractSdkSessionId(message);
						if (observed !== undefined && observed !== sessionId) {
							sessionId = observed;
							session.onSessionId?.(observed);
						}
						for (const part of extractSdkParts(message)) {
							session.onPart?.(part);
						}
						if (
							message.type === "result" &&
							!droppedCall(message, session.resume)
						) {
							return toEnd(message, sessionId, session.cwd, access);
						}
					}
				} finally {
					input.close();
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
				const { options, access } = chatOptions(
					turn,
					plugin,
					abortController,
					deps,
				);
				const input = promptInput(
					turn.prompt ?? turn.afterRequest?.prompt,
					abortController.signal,
				);
				try {
					for await (const message of query({
						prompt: input.prompt,
						options,
					})) {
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
						if (
							message.type === "result" &&
							!droppedCall(message, turn.afterRequest)
						) {
							const end = toEnd(message, sessionId, turn.cwd, access);
							return end.kind === "waiting" || sessionId === undefined
								? end
								: { ...end, sessionId };
						}
					}
				} finally {
					input.close();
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
	deps: Deps,
): { options: Options; access: FolderAccess } {
	const { profile } = session.agent;
	const access = withClaudeFolders(
		session.access,
		session.cwd,
		session.scratch,
		plugin,
	);
	const options: Options = {
		cwd: session.cwd,
		...confine(
			access,
			session.cwd,
			deps.hiddenDirs,
			session.gitEnv,
			session.permissions,
		),
		...(session.resume === undefined
			? {}
			: { resume: session.resume.sessionId }),
		...(deps.executablePath === undefined
			? {}
			: { pathToClaudeCodeExecutable: deps.executablePath }),
		systemPrompt: {
			type: "preset",
			preset: "claude_code",
			append: `${briefing(session)}\n\n# Folder limits\n\n${describeAccess(access)}\n\n${permissionsBriefing}`,
		},
		settingSources: [],
		strictMcpConfig: true,
		mcpServers: withTools(profile.mcpServers, session.tools),
		plugins: plugin === undefined ? [] : [{ type: "local", path: plugin }],
		skills: profile.skills.map((ref) => `${pluginName}:${ref}`),
		permissionMode,
		disallowedTools,
		maxTurns: 100,
		env: agentEnv(
			session.scratch,
			session.gitEnv,
			session.resume?.dropDeferredCall === true,
		),
		abortController,
	};
	return { options, access };
}

function chatOptions(
	turn: ChatTurn,
	plugin: string | undefined,
	abortController: AbortController,
	deps: Deps,
): { options: Options; access: FolderAccess } {
	const { repoPath } = turn;
	const access = withClaudeFolders(turn.access, turn.cwd, turn.scratch, plugin);
	const limits = `# Folder limits\n\n${describeAccess(access)}\n\n${permissionsBriefing}`;
	const options: Options = {
		cwd: turn.cwd,
		...confine(
			access,
			turn.cwd,
			deps.hiddenDirs,
			turn.gitEnv,
			turn.permissions,
		),
		...(repoPath === undefined ? {} : { additionalDirectories: [repoPath] }),
		...(turn.resumeSessionId === undefined
			? {}
			: { resume: turn.resumeSessionId }),
		...(deps.executablePath === undefined
			? {}
			: { pathToClaudeCodeExecutable: deps.executablePath }),
		systemPrompt: {
			type: "preset",
			preset: "claude_code",
			append: turn.systemPrompt ? `${turn.systemPrompt}\n\n${limits}` : limits,
		},
		settingSources: [],
		strictMcpConfig: true,
		mcpServers: withTools(turn.mcpServers, turn.tools),
		plugins: plugin === undefined ? [] : [{ type: "local", path: plugin }],
		skills: turn.skills.map((ref) => `${pluginName}:${ref}`),
		permissionMode,
		disallowedTools: [
			...disallowedTools,
			// The sandbox takes this rule as a folder no command writes.
			...(repoPath === undefined ? [] : [`Edit(/${repoPath}/**)`]),
		],
		maxTurns: 100,
		env: agentEnv(
			turn.scratch,
			turn.gitEnv,
			turn.afterRequest?.dropDeferredCall === true,
		),
		abortController,
	};
	return { options, access };
}

/**
 * Claude Code approves nothing by itself: a call runs only when Honeypot's check allows it.
 * A call the check does not answer is denied, because no one is there to prompt.
 */
const permissionMode = "dontAsk" satisfies Options["permissionMode"];

/**
 * The prompt for one query. A resume without a prompt sends nothing and keeps the input open,
 * because Claude Code then makes the waiting call again, and it cancels that call when the input ends.
 */
function promptInput(
	prompt: string | undefined,
	signal: AbortSignal,
): { prompt: string | AsyncIterable<SDKUserMessage>; close(): void } {
	if (prompt !== undefined) return { prompt, close() {} };
	let close = () => {};
	const closed = new Promise<void>((resolve) => {
		close = resolve;
	});
	signal.addEventListener("abort", close, { once: true });
	const silent: AsyncIterable<SDKUserMessage> = {
		[Symbol.asyncIterator]: () => ({
			next: async () => {
				await closed;
				return { done: true, value: undefined };
			},
		}),
	};
	return { prompt: silent, close };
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

/**
 * Adds the two folders Claude Code itself fills for the agent to read: its skills, and the tool results too long
 * for the conversation, which Claude Code saves under its config folder and tells the agent to read back.
 */
function withClaudeFolders(
	access: FolderAccess,
	cwd: string,
	scratch: string,
	plugin: string | undefined,
): FolderAccess {
	// Claude Code names a session folder after the working folder, with `-` for every other character.
	const sessions = join(
		configDir(scratch) ?? join(homedir(), ".claude"),
		"projects",
		cwd.replace(/[^a-zA-Z0-9]/g, "-"),
	);
	return {
		...access,
		read: [...access.read, ...(plugin === undefined ? [] : [plugin]), sessions],
	};
}

/** The agent's own config folder, or undefined when it keeps the one that holds the developer's login. */
function configDir(scratch: string): string | undefined {
	// Claude Code keeps its login under its config folder's name, so a folder of the agent's own has no login.
	return hasClaudeCredential(process.env)
		? join(scratch, "claude")
		: process.env.CLAUDE_CONFIG_DIR;
}

/** A sandbox path list reads `*`, `?`, and brackets as wildcards, so only a path without them goes in one. */
const literal = (paths: readonly string[]) =>
	paths.filter((path) => /^[\w /.@+=,:~%-]+$/.test(path));

/** The variables a command needs to find programs and print text. Every other variable the server inherited stays with Claude Code, except the git variables Honeypot sets for the agent. */
const commandEnv =
	/^(PATH|HOME|USER|LOGNAME|SHELL|LANG|LC_[A-Z_]+|TERM|TZ|TMPDIR)$/;

/**
 * Two layers hold an agent to its folders. The operating system sandbox holds every command and its child processes,
 * and Claude Code refuses to start a session whose sandbox cannot start. The sandbox does not cover the file tools,
 * which Claude Code runs itself, so the hook passes every tool call to Honeypot's permission check, which holds
 * the file tools to the folders and applies the owner's levels and rules.
 */
function confine(
	access: FolderAccess,
	cwd: string,
	hiddenDirs: readonly string[],
	gitEnv: Readonly<Record<string, string>>,
	permissions: PermissionGate,
): Pick<Options, "sandbox" | "hooks"> {
	return {
		sandbox: {
			enabled: true,
			failIfUnavailable: true,
			// A sandboxed command still needs Honeypot's check to allow it.
			autoAllowBashIfSandboxed: false,
			allowUnsandboxedCommands: false,
			filesystem: {
				denyRead: [homedir(), ...hiddenDirs],
				allowRead: literal([
					...access.write,
					...access.read,
					...access.commands.read,
					...access.commands.write,
				]),
				allowWrite: literal([...access.write, ...access.commands.write]),
				denyWrite: literal(access.read),
			},
			credentials: {
				envVars: Object.keys(process.env)
					.filter((name) => !commandEnv.test(name) && !(name in gitEnv))
					.map((name) => ({ name, mode: "deny" as const })),
			},
		},
		hooks: {
			PreToolUse: [
				{
					onFailure: "block",
					hooks: [
						async (input) => {
							if (input.hook_event_name !== "PreToolUse") {
								throw new Error(`unexpected hook ${input.hook_event_name}`);
							}
							const verdict = permissions.check({
								callId: input.tool_use_id,
								tool: input.tool_name,
								input: isRecord(input.tool_input) ? input.tool_input : {},
								subagent: input.agent_id !== undefined,
								cwd,
								access,
							});
							return {
								hookSpecificOutput: {
									hookEventName: "PreToolUse",
									permissionDecision:
										verdict.kind === "ask" ? "defer" : verdict.kind,
									...(verdict.kind === "deny"
										? { permissionDecisionReason: verdict.message }
										: {}),
								},
							};
						},
					],
				},
			],
		},
	};
}

/**
 * Claude Code checks a deferred call's tool before the in-process Honeypot tools connect, so it cannot make a
 * Honeypot tool's call again. A resume that answers one drops the call instead, and only that resume, so a
 * permission resume still makes its call again.
 */
function agentEnv(
	scratch: string,
	extra: Readonly<Record<string, string>>,
	dropDeferredCall: boolean,
): Record<string, string | undefined> {
	const {
		GITHUB_TOKEN: _github,
		GH_TOKEN: _gh,
		CLAUDE_CODE_DROP_UNAVAILABLE_DEFERRED_TOOL: _drop,
		...inherited
	} = process.env;
	const config = configDir(scratch);
	return {
		...inherited,
		...extra,
		...(config === undefined ? {} : { CLAUDE_CONFIG_DIR: config }),
		...(dropDeferredCall
			? { CLAUDE_CODE_DROP_UNAVAILABLE_DEFERRED_TOOL: "1" }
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

/**
 * The result Claude Code ends a turn with when it drops a deferred call. It then reads the resume's prompt
 * as the next turn, so the session goes on.
 */
function droppedCall(
	result: SDKResultMessage,
	resume: Pick<Resume, "dropDeferredCall"> | undefined,
): boolean {
	return (
		resume?.dropDeferredCall === true &&
		result.terminal_reason === "tool_deferred_unavailable"
	);
}

function toEnd(
	result: SDKResultMessage,
	sessionId: string | undefined,
	cwd: string,
	access: FolderAccess,
): SessionEnd {
	if (result.subtype === "success") {
		if (result.terminal_reason === "tool_deferred") {
			const call = result.deferred_tool_use;
			if (call === undefined || sessionId === undefined) {
				return {
					kind: "failed",
					message: "the agent stopped to ask, and named no call or session",
				};
			}
			const waiting: WaitingCall = {
				callId: call.id,
				tool: call.name,
				input: call.input,
				cwd,
				access,
			};
			return { kind: "waiting", sessionId, call: waiting };
		}
		return result.is_error
			? { kind: "failed", message: result.result }
			: { kind: "finished" };
	}
	return {
		kind: "failed",
		message: [result.subtype, ...result.errors]
			.join(": ")
			// Claude Code's advice here is its setting that runs commands with no sandbox.
			.replace(
				/Set sandbox\.failIfUnavailable=false.*$/,
				"Honeypot does not run an agent without the sandbox.",
			),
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
