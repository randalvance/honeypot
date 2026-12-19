import { sql } from "drizzle-orm";
import {
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
} from "drizzle-orm/sqlite-core";
import type { ProjectId } from "../projects/model.ts";
import type {
	ActionKind,
	AgentAction,
	DecidedBy,
	Level,
	PermissionDecision,
	PermissionRequestId,
	PermissionRuleId,
	PermissionSubject,
	RequestOwner,
	RequestState,
	RuleScope,
} from "./model.ts";

/** A row exists only for a level that differs from the starting level. No foreign key to agents: the subject is an agent's id or `companion`. */
export const permissionLevels = sqliteTable(
	"permission_levels",
	{
		subject: text("subject").$type<PermissionSubject>().notNull(),
		key: text("key").notNull(),
		level: text("level").$type<Level>().notNull(),
	},
	(t) => [primaryKey({ columns: [t.subject, t.key] })],
);

export const permissionRules = sqliteTable(
	"permission_rules",
	{
		id: text("id").$type<PermissionRuleId>().primaryKey(),
		subject: text("subject").$type<PermissionSubject>().notNull(),
		effect: text("effect").$type<"allow" | "deny">().notNull(),
		kind: text("kind").$type<ActionKind>().notNull(),
		pattern: text("pattern").notNull(),
		scope: text("scope", { mode: "json" }).$type<RuleScope>().notNull(),
		createdAt: text("created_at").notNull(),
		requestId: text("request_id").$type<PermissionRequestId>(),
	},
	(t) => [index("permission_rules_subject").on(t.subject)],
);

/** No foreign key to chats or runs, because a request and its answer stay in the history after the chat is deleted. */
export const permissionRequests = sqliteTable(
	"permission_requests",
	{
		id: text("id").$type<PermissionRequestId>().primaryKey(),
		subject: text("subject").$type<PermissionSubject>().notNull(),
		agentName: text("agent_name").notNull(),
		ownerKind: text("owner_kind").$type<RequestOwner["kind"]>().notNull(),
		ownerId: text("owner_id").notNull(),
		ownerLabel: text("owner_label").notNull(),
		projectId: text("project_id").$type<ProjectId>(),
		/** The tool call's id in the agent's session. A call made again after a restart replaces it. */
		callId: text("call_id").notNull(),
		tool: text("tool").notNull(),
		input: text("input", { mode: "json" })
			.$type<Record<string, unknown>>()
			.notNull(),
		action: text("action", { mode: "json" }).$type<AgentAction>().notNull(),
		risky: integer("risky", { mode: "boolean" }).notNull(),
		ruleId: text("rule_id").$type<PermissionRuleId>(),
		state: text("state", { mode: "json" }).$type<RequestState>().notNull(),
		/** `state.kind`, so the waiting requests have an index. */
		stateKind: text("state_kind").$type<RequestState["kind"]>().notNull(),
		createdAt: text("created_at").notNull(),
	},
	(t) => [
		index("permission_requests_owner").on(t.ownerKind, t.ownerId),
		index("permission_requests_waiting")
			.on(t.stateKind)
			.where(sql`state_kind = 'waiting'`),
	],
);

export const permissionDecisions = sqliteTable(
	"permission_decisions",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		at: text("at").notNull(),
		subject: text("subject").$type<PermissionSubject>().notNull(),
		agentName: text("agent_name").notNull(),
		ownerKind: text("owner_kind").$type<RequestOwner["kind"]>().notNull(),
		ownerId: text("owner_id").notNull(),
		ownerLabel: text("owner_label").notNull(),
		callId: text("call_id").notNull(),
		tool: text("tool").notNull(),
		action: text("action", { mode: "json" }).$type<AgentAction>().notNull(),
		outcome: text("outcome").$type<PermissionDecision["outcome"]>().notNull(),
		by: text("by", { mode: "json" }).$type<DecidedBy>().notNull(),
		/** `by.type`, so the history can filter on who decided. */
		byType: text("by_type").$type<DecidedBy["type"]>().notNull(),
		requestId: text("request_id").$type<PermissionRequestId>(),
		waitedMs: integer("waited_ms"),
	},
	(t) => [
		index("permission_decisions_subject").on(t.subject),
		index("permission_decisions_owner").on(t.ownerKind, t.ownerId),
	],
);
