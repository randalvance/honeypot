import { z } from "zod";
import { AgentId } from "../agents/model.ts";
import { ChatId } from "../chat/model.ts";
import { ProjectId } from "../projects/model.ts";
import { RunId } from "../runs/model.ts";

export const PermissionRuleId = z.uuid().brand<"PermissionRuleId">();
export type PermissionRuleId = z.infer<typeof PermissionRuleId>;
export const PermissionRequestId = z.uuid().brand<"PermissionRequestId">();
export type PermissionRequestId = z.infer<typeof PermissionRequestId>;

/** Whose levels and rules apply: the companion or one agent. */
export const PermissionSubject = z.union([z.literal("companion"), AgentId]);
export type PermissionSubject = z.infer<typeof PermissionSubject>;

export const Level = z.enum(["allow", "ask", "deny"]);
export type Level = z.infer<typeof Level>;

export const baseKinds = [
	"read",
	"edit",
	"command",
	"commit",
	"network",
	"other",
] as const;
export type BaseKind = (typeof baseKinds)[number];

/** A kind of action: a built-in kind, or the tools of one MCP server. */
export const ActionKind = z.union([
	z.enum(baseKinds),
	z.templateLiteral(["mcp:", z.string().regex(/^[^/\s]+$/)]),
]);
export type ActionKind = z.infer<typeof ActionKind>;

/** A kind, or `mcp:<server>/<tool>` for one MCP tool's own level. */
export const LevelKey = z.union([
	ActionKind,
	z.templateLiteral([
		"mcp:",
		z.string().regex(/^[^/\s]+$/),
		"/",
		z.string().regex(/^\S+$/),
	]),
]);
export type LevelKey = z.infer<typeof LevelKey>;

/** The MCP server that carries Honeypot's own tools: the board tools, which only read, and report_outcome, which reports the step's outcome. */
export const boardKind = "mcp:honeypot" satisfies ActionKind;

/** Network access stays closed until ADR 0006 changes, so its level cannot be set. */
export const fixedLevels: Partial<Record<ActionKind, Level>> = {
	network: "deny",
};

export function startingLevel(kind: ActionKind): Level {
	if (kind === "read" || kind === "commit" || kind === boardKind)
		return "allow";
	if (kind === "network") return "deny";
	return "ask";
}

/** Where a rule applies. Narrower than its agent, never wider. */
export const RuleScope = z.discriminatedUnion("kind", [
	z.strictObject({ kind: z.literal("all") }),
	z.strictObject({ kind: z.literal("project"), projectId: ProjectId }),
	z.strictObject({ kind: z.literal("chat"), chatId: ChatId }),
	z.strictObject({ kind: z.literal("run"), runId: RunId }),
]);
export type RuleScope = z.infer<typeof RuleScope>;

export const RulePattern = z
	.string()
	.trim()
	.min(1)
	.max(2000)
	.refine((pattern) => !pattern.includes("\n"), "must be one line");

export interface PermissionRule {
	readonly id: PermissionRuleId;
	readonly subject: PermissionSubject;
	readonly effect: "allow" | "deny";
	readonly kind: ActionKind;
	/** Matched against the action's target. `*` stands for anything. */
	readonly pattern: string;
	readonly scope: RuleScope;
	readonly createdAt: string;
	/** The request "Always allow" was chosen on. */
	readonly requestId?: PermissionRequestId;
}

export const NewRule = z.strictObject({
	effect: z.enum(["allow", "deny"]),
	kind: ActionKind,
	pattern: RulePattern,
	scope: RuleScope.default({ kind: "all" }),
});
export type NewRule = z.infer<typeof NewRule>;

export const LevelChange = z.strictObject({
	key: LevelKey,
	/** Null puts the starting level back, or for one MCP tool its server's level. */
	level: Level.nullable(),
});
export type LevelChange = z.infer<typeof LevelChange>;

/** The chat or run an action belongs to. */
export type RequestOwner =
	| { readonly kind: "chat"; readonly chatId: ChatId }
	| { readonly kind: "run"; readonly runId: RunId };

/** What one tool call does, as levels and rules see it. */
export interface AgentAction {
	readonly kind: ActionKind;
	/** What a rule's pattern is matched against: a path, a command, an address, or a tool name. */
	readonly target: string;
	/** One MCP tool's name, which can have its own level. */
	readonly tool?: string;
}

/** Who or what settled an action. */
export type DecidedBy =
	| { readonly type: "person"; readonly note?: string }
	| {
			readonly type: "rule";
			readonly ruleId: PermissionRuleId;
			readonly pattern: string;
			readonly effect: "allow" | "deny";
			/** The rule was saved while the request was already waiting. */
			readonly late?: boolean;
	  }
	| {
			readonly type: "level";
			readonly kind: ActionKind;
			readonly level: Level;
			readonly tool?: string;
			/** The level moved to Deny while the request was already waiting. */
			readonly late?: boolean;
	  }
	/** A fixed limit. It is not a permission, and nothing lifts it. */
	| { readonly type: "limit"; readonly reason: string }
	/** Nobody decided: the chat or run went away first. */
	| { readonly type: "nobody"; readonly reason: string };

export interface Verdict {
	readonly outcome: Level;
	readonly by: DecidedBy;
}

/**
 * A request's life. `allowed.run` follows the action itself: `pending` until Honeypot lets the call through,
 * `started` while it runs, `finished` once its result arrived, `unknown` when Honeypot stopped while it ran,
 * and `unused` when the agent never made the call again after a restart.
 */
export type RequestState =
	| { readonly kind: "waiting" }
	| {
			readonly kind: "allowed";
			readonly by: DecidedBy;
			readonly at: string;
			readonly run: "pending" | "started" | "finished" | "unknown" | "unused";
	  }
	| {
			readonly kind: "denied";
			readonly by: DecidedBy;
			readonly at: string;
			/** The agent has been told. */
			readonly delivered: boolean;
	  }
	| {
			readonly kind: "withdrawn";
			readonly reason: string;
			readonly at: string;
	  };

export interface PermissionRequest {
	readonly id: PermissionRequestId;
	readonly subject: PermissionSubject;
	/** The agent's name when it asked, or `Companion`. */
	readonly agentName: string;
	readonly owner: RequestOwner;
	/** The chat's title or the run's brief when it asked. */
	readonly ownerLabel: string;
	readonly projectId?: ProjectId;
	/** The tool call's id, as its transcript part has it. */
	readonly callId: string;
	readonly tool: string;
	readonly input: Record<string, unknown>;
	readonly action: AgentAction;
	/** Hard to undo. The card offers no "Always allow" and no shortcut. */
	readonly risky: boolean;
	/** The rules "Always allow" offers, narrowest first. Empty for a risky action. */
	readonly ruleChoices: readonly RuleChoice[];
	/** The rule "Always allow" saved, when that was the answer. */
	readonly ruleId?: PermissionRuleId;
	readonly state: RequestState;
	readonly createdAt: string;
}

/** One settled action in the history: what it was, the outcome, and who or what decided. */
export interface PermissionDecision {
	readonly id: number;
	readonly at: string;
	readonly subject: PermissionSubject;
	readonly agentName: string;
	readonly owner: RequestOwner;
	readonly ownerLabel: string;
	/** The tool call's id, as its transcript part has it. */
	readonly callId: string;
	readonly tool: string;
	readonly action: AgentAction;
	readonly outcome: "allowed" | "denied" | "cancelled";
	readonly by: DecidedBy;
	readonly requestId?: PermissionRequestId;
	/** For a request: how long it waited, in milliseconds. */
	readonly waitedMs?: number;
}

export const Answer = z.discriminatedUnion("decision", [
	z.strictObject({
		decision: z.literal("allow"),
		/** "Always allow": the rule to save with the answer. */
		rule: z.strictObject({ pattern: RulePattern, scope: RuleScope }).optional(),
	}),
	z.strictObject({
		decision: z.literal("deny"),
		note: z.string().trim().min(1).max(10_000).optional(),
	}),
	/** Stops the chat's turn or cancels the run, which withdraws the request. */
	z.strictObject({ decision: z.literal("stop") }),
]);
export type Answer = z.infer<typeof Answer>;

export interface LevelRow {
	readonly kind: ActionKind;
	readonly level: Level;
	readonly start: Level;
	/** The level cannot be changed. */
	readonly fixed: boolean;
	/** MCP tools of this server that have their own level. */
	readonly tools: Readonly<Record<string, Level>>;
}

export interface Permissions {
	readonly subject: PermissionSubject;
	readonly levels: LevelRow[];
	readonly rules: PermissionRule[];
}

/* ── Reading a tool call ──────────────────────────────────────────────── */

export type ReadCall =
	/** Nothing to decide. */
	| { readonly type: "internal" }
	/** Refused whatever the levels say. */
	| {
			readonly type: "refused";
			readonly action: AgentAction;
			readonly reason: string;
	  }
	/** One action, or for a chained command one per part. Every part must be allowed. */
	| {
			readonly type: "actions";
			readonly action: AgentAction;
			readonly parts: readonly AgentAction[];
			/** A command that substitutes, redirects, or cannot be read. Only a rule that spells it out exactly allows it. */
			readonly opaque: boolean;
	  };

export function readCommandCall(command: string): ReadCall {
	const action: AgentAction = { kind: "command", target: command };
	const read = splitCommand(command);
	const parts = read.segments.map(commandAction);
	const refused = parts.find((part) => part.refused !== undefined);
	if (refused?.refused !== undefined) {
		return { type: "refused", action, reason: refused.refused };
	}
	if (!read.plain) {
		return { type: "actions", action, parts: [action], opaque: true };
	}
	const [only] = parts;
	return {
		type: "actions",
		action: parts.length === 1 && only ? only.action : action,
		parts: parts.map((part) => part.action),
		opaque: false,
	};
}

const gitRead = /^git(?: -C (?:"[^"]+"|\S+))? (status|diff|log)(?: |$)/;
const gitCommit = /^git (add|commit)(?: |$)/;
const gitNever = /^git(?: -C (?:"[^"]+"|\S+))? (push|checkout|switch)(?: |$)/;

const changesFolder = /^cd(\s+("[^"$`\\]*"|'[^']*'|[^\s"'$`]+))?$/;

function commandAction(segment: string): {
	readonly action: AgentAction;
	readonly refused?: string;
} {
	if (gitNever.test(segment)) {
		return {
			action: { kind: "command", target: segment },
			refused: "Honeypot never lets an agent push or switch branches.",
		};
	}
	// `--output` makes a reading git command write a file.
	if (gitRead.test(segment) && !/ --output(=| |$)/.test(segment)) {
		return { action: { kind: "read", target: segment } };
	}
	if (gitCommit.test(segment)) {
		return { action: { kind: "commit", target: segment } };
	}
	// Changing folder changes nothing by itself. The parts after it are each judged, and the sandbox holds wherever they run.
	if (changesFolder.test(segment)) {
		return { action: { kind: "read", target: segment } };
	}
	return { action: { kind: "command", target: segment } };
}

/** `$(cat <<'EOF' … EOF)` with a quoted delimiter expands nothing, so it reads as one literal word. Commit messages use it. */
const literalHeredoc =
	/^\$\(cat <<-?\s*(['"])(\w+)\1\n[\s\S]*?\n[ \t]*\2[ \t]*\n?[ \t]*\)/;

/**
 * Splits a command where the shell would start another command: `;`, `&&`, `||`, `|`, `&`, and a new line.
 * `plain` is false when the command also substitutes, redirects, groups, or ends inside a quote, because
 * then its text does not say what runs.
 */
export function splitCommand(command: string): {
	readonly segments: string[];
	readonly plain: boolean;
} {
	const segments: string[] = [];
	let plain = true;
	let current = "";
	let quote: "'" | '"' | undefined;
	const push = () => {
		const segment = current.trim();
		if (segment !== "") segments.push(segment);
		else plain = false;
		current = "";
	};
	for (let i = 0; i < command.length; i++) {
		const char = command[i] as string;
		if (quote === "'") {
			if (char === "'") quote = undefined;
			current += char;
			continue;
		}
		if (char === "$" && command[i + 1] === "(") {
			const heredoc = literalHeredoc.exec(command.slice(i));
			if (heredoc) {
				current += heredoc[0];
				i += heredoc[0].length - 1;
				continue;
			}
			plain = false;
		}
		if (char === "`") plain = false;
		if (char === "\\") {
			if (command[i + 1] === "\n" || i + 1 >= command.length) plain = false;
			current += char + (command[i + 1] ?? "");
			i++;
			continue;
		}
		if (quote === '"') {
			if (char === '"') quote = undefined;
			current += char;
			continue;
		}
		if (char === "'" || char === '"') {
			quote = char;
			current += char;
			continue;
		}
		if (char === ";" || char === "\n" || char === "|" || char === "&") {
			if ((char === "|" || char === "&") && command[i + 1] === char) i++;
			push();
			continue;
		}
		if (char === "<" || char === ">" || char === "(" || char === ")") {
			plain = false;
		}
		current += char;
	}
	if (quote !== undefined) plain = false;
	const last = current.trim();
	if (last !== "") segments.push(last);
	// Only a trailing `;` leaves a whole command behind it.
	else if (segments.length === 0 || !/;\s*$/.test(command)) plain = false;
	return { segments, plain };
}

/* ── Rules ────────────────────────────────────────────────────────────── */

/** `*` matches anything, slashes and spaces included. A pattern that ends in ` *` also matches without the space. */
export function matches(pattern: string, target: string): boolean {
	const source = pattern
		.split(/\*+/)
		.map((literal) => literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
		.join("[\\s\\S]*");
	if (new RegExp(`^${source}$`).test(target)) return true;
	return pattern.endsWith(" *") && pattern.slice(0, -2) === target;
}

export interface ActionScope {
	readonly subject: PermissionSubject;
	readonly owner: RequestOwner;
	readonly projectId?: ProjectId;
}

function inScope(scope: RuleScope, at: ActionScope): boolean {
	switch (scope.kind) {
		case "all":
			return true;
		case "project":
			return scope.projectId === at.projectId;
		case "chat":
			return at.owner.kind === "chat" && at.owner.chatId === scope.chatId;
		case "run":
			return at.owner.kind === "run" && at.owner.runId === scope.runId;
	}
}

const applies = (rule: PermissionRule, action: AgentAction, at: ActionScope) =>
	rule.subject === at.subject &&
	rule.kind === action.kind &&
	inScope(rule.scope, at);

/** Levels by key. A missing key means the starting level, or for one MCP tool its server's level. */
export type LevelTable = Readonly<Record<string, Level>>;

export function levelOf(table: LevelTable, kind: ActionKind): Level {
	return fixedLevels[kind] ?? table[kind] ?? startingLevel(kind);
}

const byRule = (rule: PermissionRule): DecidedBy => ({
	type: "rule",
	ruleId: rule.id,
	pattern: rule.pattern,
	effect: rule.effect,
});

/**
 * The order, top down, first match wins: a deny rule, a kind or tool set to Deny, an allow rule,
 * then the kind's level. The folder limits come before all of it and are not checked here.
 */
function evaluateOne(
	action: AgentAction,
	at: ActionScope,
	table: LevelTable,
	rules: readonly PermissionRule[],
	wildcards: boolean,
): Verdict {
	const mine = rules.filter(
		(rule) => applies(rule, action, at) && matches(rule.pattern, action.target),
	);
	const deny = mine.find((rule) => rule.effect === "deny");
	if (deny) return { outcome: "deny", by: byRule(deny) };

	const own =
		action.tool === undefined
			? undefined
			: table[`${action.kind}/${action.tool}`];
	const level = own ?? levelOf(table, action.kind);
	const byLevel: DecidedBy = {
		type: "level",
		kind: action.kind,
		level,
		...(own === undefined || action.tool === undefined
			? {}
			: { tool: action.tool }),
	};
	if (level === "deny") return { outcome: "deny", by: byLevel };

	const allow = mine.find(
		(rule) =>
			rule.effect === "allow" && (wildcards || !rule.pattern.includes("*")),
	);
	if (allow) return { outcome: "allow", by: byRule(allow) };
	return { outcome: level, by: byLevel };
}

const strictness: Record<Level, number> = { allow: 0, ask: 1, deny: 2 };

/**
 * Decides a call. A chained command is allowed only when every part is, and denied when any part is.
 * A rule that spells the whole command out, with no `*`, covers it as written. A command that
 * substitutes or redirects gets no other allow rule, because a pattern cannot see what it runs.
 */
export function evaluate(
	call: Extract<ReadCall, { type: "actions" }>,
	at: ActionScope,
	table: LevelTable,
	rules: readonly PermissionRule[],
): Verdict {
	if (call.parts.length === 1 && !call.opaque) {
		return evaluateOne(call.action, at, table, rules, true);
	}
	const whole = evaluateOne(call.action, at, table, rules, false);
	if (whole.outcome === "deny") return whole;
	const parts = call.opaque
		? splitCommand(call.action.target).segments.map((target) =>
				evaluateOne({ kind: "command", target }, at, table, rules, false),
			)
		: call.parts.map((part) => evaluateOne(part, at, table, rules, true));
	const denied = parts.find((verdict) => verdict.outcome === "deny");
	if (denied) return denied;
	if (whole.by.type === "rule" || call.opaque) return whole;
	const worst = parts.reduce(
		(worst, verdict) =>
			strictness[verdict.outcome] > strictness[worst.outcome] ? verdict : worst,
		parts[0] ?? whole,
	);
	if (worst.outcome !== "allow") return worst;
	// The history names the rule a part needed, not the level another part passed on.
	return parts.find((verdict) => verdict.by.type === "rule") ?? worst;
}

/* ── Choosing a rule to save ──────────────────────────────────────────── */

export interface RuleChoice {
	readonly id: "exact" | "narrow" | "broad";
	readonly pattern: string;
	/** "Only this exact command". */
	readonly label: string;
	/** Covers much more than the action asked about, so saving it needs a tick. */
	readonly broad: boolean;
}

/** The rules "Always allow" offers for an action, narrowest first. A chained or opaque command gets only the exact one. */
export function ruleChoices(call: ReadCall, action: AgentAction): RuleChoice[] {
	const exact = action.target;
	const choices: RuleChoice[] = [];
	const add = (choice: RuleChoice) => {
		if (!choices.some((other) => other.pattern === choice.pattern))
			choices.push(choice);
	};
	if (call.type !== "actions") return choices;
	if (action.kind.startsWith("mcp:")) {
		add({
			id: "exact",
			pattern: exact,
			label: `Only the tool ${exact}`,
			broad: false,
		});
		add({
			id: "broad",
			pattern: "*",
			label: "Every tool of this server",
			broad: true,
		});
		return choices;
	}
	if (
		(action.kind === "read" && !/^git /.test(exact)) ||
		action.kind === "edit"
	) {
		const dir = exact.split("/").slice(0, -1).join("/");
		add({ id: "exact", pattern: exact, label: "Only this file", broad: false });
		if (dir !== "") {
			add({
				id: "narrow",
				pattern: `${dir}/*`,
				label: `Any file under ${dir}/`,
				broad: false,
			});
		}
		add({
			id: "broad",
			pattern: "*",
			label: "Any file in its folders",
			broad: true,
		});
		return choices;
	}
	if (action.kind === "other") {
		add({
			id: "exact",
			pattern: exact,
			label: `Only the tool ${exact}`,
			broad: false,
		});
		return choices;
	}
	add({
		id: "exact",
		pattern: exact,
		label: "Only this exact command",
		broad: false,
	});
	if (call.opaque || call.parts.length !== 1) return choices;
	const words = exact.split(/\s+/);
	const [first = "", second] = words;
	// A word with a pattern character or a quote does not make a readable prefix.
	const usable = (word: string | undefined): word is string =>
		word !== undefined && /^[\w./:@=+-]+$/.test(word);
	if (!usable(first)) return choices;
	if (words.length > 2 && usable(second)) {
		add({
			id: "narrow",
			pattern: `${first} ${second} *`,
			label: `Any command that starts with ${first} ${second}`,
			broad: false,
		});
	}
	add({
		id: "broad",
		pattern: `${first} *`,
		label: `Any ${first} command`,
		broad: true,
	});
	return choices;
}

/* ── Risk ─────────────────────────────────────────────────────────────── */

const riskyPrograms =
	/^(sudo|rm|rmdir|dd|mkfs\S*|shred|truncate|kill|killall|pkill|chmod|chown)$/;
const riskyGit =
	/^git (reset --hard|clean|branch -D|stash (drop|clear)|restore|rebase|filter-branch)/;
const riskyTool =
	/(^|[_-])(delete|remove|destroy|drop|purge|wipe|terminate|kill|reset|truncate|erase|force)/i;

/**
 * Whether an action is hard to undo, as far as its text shows. It is a guess from the command's
 * programs and the tool's name, so it only takes shortcuts away and never allows anything.
 */
export function isRisky(call: ReadCall): boolean {
	if (call.type !== "actions") return false;
	if (call.action.kind === "command" || call.action.kind === "commit") {
		return splitCommand(call.action.target).segments.some((segment) => {
			const [program = ""] = segment.split(/\s+/);
			return (
				riskyPrograms.test(program) ||
				riskyGit.test(segment) ||
				/(^| )(--force|-f|-rf|-fr)( |$)/.test(segment)
			);
		});
	}
	if (call.action.kind === "other" || call.action.kind.startsWith("mcp:")) {
		return riskyTool.test(call.action.target);
	}
	return false;
}

/* ── What the agent is told ───────────────────────────────────────────── */

export function kindLabel(kind: ActionKind): string {
	switch (kind) {
		case "read":
			return "Read project files";
		case "edit":
			return "Edit files";
		case "command":
			return "Run commands";
		case "commit":
			return "Git commit";
		case "network":
			return "Use the network";
		case "other":
			return "Other tools";
		default:
			return kind === boardKind
				? "Board tools"
				: `${kind.slice("mcp:".length)} tools`;
	}
}

/** What the agent reads as the call's result when it is denied. It is data the agent can act on. */
export function denialMessage(by: DecidedBy): string {
	switch (by.type) {
		case "limit":
			return `Refused: ${by.reason} This is a fixed limit, not a permission, and nobody can approve it.`;
		case "rule":
			return `Denied by a saved rule (${by.pattern}). Nobody was asked. Do not retry it. Do the work another way or say what you need.`;
		case "level":
			return `Denied: ${by.tool === undefined ? kindLabel(by.kind) : `the tool ${by.tool}`} is set to Deny for you. Nobody was asked. Do the work another way or say what you need.`;
		case "person":
			return by.note === undefined
				? "Denied by the owner, with no note. Do not retry it. Continue without it or say what you need."
				: `Denied by the owner. Their note: "${by.note}"`;
		case "nobody":
			return `Cancelled: ${by.reason}`;
	}
}

export const subagentMessage =
	"This needs the owner's approval, and a subagent cannot ask for it. Do not retry it here. Report back to the main agent, which can make the call itself and ask.";

/**
 * What the agent is told when Honeypot restarted after a request was answered and before the agent got the
 * answer. The agent makes the call again, and the stored answer applies to that same call once.
 */
export function afterRestart(request: PermissionRequest): string {
	const { state } = request;
	const what = `your last tool call (${request.tool}: ${request.action.target})`;
	if (state.kind === "denied") {
		return `Honeypot restarted before you were told about ${what}. ${denialMessage(state.by)} Do not make that call. Carry on from that.`;
	}
	return `Honeypot restarted before ${what} ran. It did not run. The owner allowed it once. If you still need it, make exactly the same call again, with the same tool and the same input. Any other call is checked again.`;
}
