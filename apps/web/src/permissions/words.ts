import type {
	ActionKind,
	DecidedBy,
	Level,
	PermissionDecision,
	PermissionRequest,
	PermissionRule,
	PermissionSubject,
	RuleScope,
} from "@honeypot/server/api";

export const levelWords: Record<Level, string> = {
	allow: "Allow",
	ask: "Ask",
	deny: "Deny",
};

interface KindWords {
	readonly label: string;
	readonly description: string;
	/** As in "Scout wants to run a command". */
	readonly verb: string;
	/** As in "Scout may run commands matching". */
	readonly rule: string;
}

const baseWords: Record<string, KindWords> = {
	read: {
		label: "Read project files",
		description: "Open, list and search files inside its folders.",
		verb: "read a file",
		rule: "read files matching",
	},
	edit: {
		label: "Edit files",
		description: "Create, change or delete files inside its folders.",
		verb: "edit a file",
		rule: "edit files matching",
	},
	command: {
		label: "Run commands",
		description: "Run a shell command: tests, builds, scripts.",
		verb: "run a command",
		rule: "run commands matching",
	},
	commit: {
		label: "Git commit",
		description: "Commit to its own branch. It never pushes or merges.",
		verb: "commit",
		rule: "run git commands matching",
	},
	network: {
		label: "Use the network",
		description:
			"Fetch a web page or call an address outside this machine. Always denied.",
		verb: "use the network",
		rule: "reach addresses matching",
	},
	other: {
		label: "Other tools",
		description: "A tool Honeypot does not know.",
		verb: "use a tool",
		rule: "use tools matching",
	},
	"mcp:honeypot": {
		label: "Board tools",
		description: "List and read the project's tasks. They only read.",
		verb: "use a board tool",
		rule: "use board tools matching",
	},
};

export function kindWords(kind: ActionKind): KindWords {
	const known = baseWords[kind];
	if (known) return known;
	const server = kind.slice("mcp:".length);
	return {
		label: `${server} tools`,
		description: `Tools of the MCP server ${server}. They run with the server's own access.`,
		verb: `use a ${server} tool`,
		rule: `use ${server} tools matching`,
	};
}

export function isMcp(kind: ActionKind): boolean {
	return kind.startsWith("mcp:");
}

/** `*` matches anything. A pattern that ends in ` *` also matches without the space. The server decides; this only previews. */
export function matches(pattern: string, target: string): boolean {
	const source = pattern
		.split(/\*+/)
		.map((literal) => literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
		.join("[\\s\\S]*");
	if (new RegExp(`^${source}$`).test(target)) return true;
	return pattern.endsWith(" *") && pattern.slice(0, -2) === target;
}

export function scopePhrase(scope: RuleScope): string {
	switch (scope.kind) {
		case "all":
			return "everywhere";
		case "project":
			return "in one project";
		case "chat":
			return "in one chat only";
		case "run":
			return "in one run only";
	}
}

/** The rule in a sentence: "Scout may run commands matching make * everywhere without asking." */
export function ruleSentence(
	rule: Pick<PermissionRule, "effect" | "kind" | "pattern">,
	agentName: string,
	where: string,
): string {
	const words = kindWords(rule.kind);
	const every = isMcp(rule.kind) && rule.pattern === "*";
	const what = every
		? `use every tool in ${words.label}`
		: `${words.rule} ${rule.pattern}`;
	return rule.effect === "allow"
		? `${agentName} may ${what} ${where} without asking.`
		: `${agentName} may never ${what} ${where}.`;
}

/** Who or what decided, as the history and the transcript say it. */
export function decidedBy(by: DecidedBy): string {
	switch (by.type) {
		case "person":
			return "You";
		case "rule":
			return `${by.effect === "allow" ? "Your rule" : "Your deny rule"} ${by.pattern}`;
		case "level":
			return `${by.tool === undefined ? kindWords(by.kind).label : `The tool ${by.tool}`} is set to ${levelWords[by.level]}`;
		case "limit":
			return "A fixed limit";
		case "nobody":
			return `Nobody. ${by.reason}`;
	}
}

/** The line under a tool call in a transcript: what was decided about it, and by whom. */
export function decisionNotes(
	decisions: readonly Pick<PermissionDecision, "callId" | "outcome" | "by">[],
): Map<string, string> {
	const words = {
		allowed: "Allowed",
		denied: "Denied",
		cancelled: "Cancelled",
	};
	return new Map(
		decisions.map((decision) => [
			decision.callId,
			wasAsked(decision.by)
				? `${words[decision.outcome]} · ${decidedBy(decision.by)}`
				: `${words[decision.outcome]} without asking · ${decidedBy(decision.by)}`,
		]),
	);
}

export function wasAsked(by: DecidedBy): boolean {
	return by.type === "person" || by.type === "nobody";
}

export function subjectName(
	subject: PermissionSubject,
	agentName: string,
): string {
	return subject === "companion" ? "The companion" : agentName;
}

export function ownerHref(owner: PermissionRequest["owner"]): string {
	return owner.kind === "chat"
		? `/chat/${owner.chatId}`
		: `/factory/${owner.runId}`;
}

export function permissionsHref(subject: PermissionSubject): string {
	return subject === "companion" ? "/agents/companion" : `/agents/${subject}`;
}

export function ago(iso: string, now = Date.now()): string {
	const seconds = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
	if (seconds < 60) return "less than a minute";
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
	const hours = Math.round(minutes / 60);
	if (hours < 48) return `${hours} ${hours === 1 ? "hour" : "hours"}`;
	const days = Math.round(hours / 24);
	return `${days} days`;
}

export const orderSteps = [
	{
		title: "Fixed limits",
		body: "An action outside the agent's folders is refused, and so is the network. Nothing below changes that.",
	},
	{
		title: "A deny rule",
		body: "If a saved deny rule matches, the action is denied.",
	},
	{
		title: "A kind set to Deny",
		body: "If the kind of action, or that one MCP tool, is set to Deny, it is denied. An allow rule does not get past it.",
	},
	{
		title: "An allow rule",
		body: "If a saved allow rule matches, the action runs without asking.",
	},
	{
		title: "The kind's level",
		body: "Otherwise the level decides: Allow runs it, Ask stops and waits for you.",
	},
] as const;
