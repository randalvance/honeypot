import { isAbsolute, relative, resolve, sep } from "node:path";
import { real } from "../runs/access.ts";
import { type AgentAction, type ReadCall, readCommandCall } from "./model.ts";

export interface CallContext {
	/** The session's working folder. A relative path in a call starts here. */
	readonly cwd: string;
	/** The folders the agent reaches. A path inside one becomes a target relative to it. */
	readonly roots: readonly string[];
}

/** Tools that change nothing outside the agent's own conversation. They never ask and leave no history. */
const internalTools = new Set([
	"TodoWrite",
	"Agent",
	"Task",
	"Skill",
	"ToolSearch",
	"TaskOutput",
	"BashOutput",
	"TaskStop",
	"KillShell",
	"KillBash",
]);

const fileTools: Readonly<
	Record<string, { readonly field: string; readonly kind: "read" | "edit" }>
> = {
	Read: { field: "file_path", kind: "read" },
	Glob: { field: "path", kind: "read" },
	Grep: { field: "path", kind: "read" },
	Edit: { field: "file_path", kind: "edit" },
	MultiEdit: { field: "file_path", kind: "edit" },
	Write: { field: "file_path", kind: "edit" },
	NotebookEdit: { field: "notebook_path", kind: "edit" },
};

export function readCall(
	tool: string,
	input: Record<string, unknown>,
	context: CallContext,
): ReadCall {
	if (internalTools.has(tool)) return { type: "internal" };
	const file = fileTools[tool];
	if (file !== undefined) {
		const given = input[file.field];
		const path = typeof given === "string" && given !== "" ? given : ".";
		const action = { kind: file.kind, target: pathTarget(path, context) };
		return { type: "actions", action, parts: [action], opaque: false };
	}
	if (tool === "Bash") {
		const command = typeof input.command === "string" ? input.command : "";
		return readCommandCall(command.trim());
	}
	if (tool === "WebFetch" || tool === "WebSearch") {
		const target =
			typeof input.url === "string"
				? input.url.replace(/^https?:\/\//, "")
				: typeof input.query === "string"
					? `search: ${input.query}`
					: tool;
		const action = { kind: "network" as const, target };
		return { type: "actions", action, parts: [action], opaque: false };
	}
	const mcp = /^mcp__(.+?)__(.+)$/.exec(tool);
	if (mcp?.[1] !== undefined && mcp[2] !== undefined) {
		const action: AgentAction = {
			kind: `mcp:${mcp[1]}`,
			target: mcp[2],
			tool: mcp[2],
		};
		return { type: "actions", action, parts: [action], opaque: false };
	}
	const action = { kind: "other" as const, target: tool };
	return { type: "actions", action, parts: [action], opaque: false };
}

/** The path as a rule sees it: relative to the folder of the session that holds it, whichever way a symlink spells either. */
function pathTarget(path: string, context: CallContext): string {
	const absolute = real(resolve(context.cwd, path));
	for (const root of context.roots) {
		const inside = relative(real(resolve(root)), absolute);
		if (inside === "") return ".";
		if (
			!inside.startsWith(`..${sep}`) &&
			inside !== ".." &&
			!isAbsolute(inside)
		)
			return inside;
	}
	return absolute;
}
