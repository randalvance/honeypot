import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import type { Change, Database, Reader, Tx } from "../../db.ts";
import type { ServerEvent } from "../../events.ts";
import { ApiError, notFound } from "../../http.ts";
import type { Agents } from "../agents/store.ts";
import type { ChatId } from "../chat/model.ts";
import type { ProjectId } from "../projects/model.ts";
import { askToolCall, type QuestionsStore } from "../questions/store.ts";
import { checkFileTool } from "../runs/access.ts";
import type { RunId } from "../runs/model.ts";
import type { GateCall, GateVerdict, PermissionGate } from "../runs/runtime.ts";
import { readCall } from "./calls.ts";
import {
	type ActionKind,
	type ActionScope,
	type AgentAction,
	type Answer,
	afterRestart,
	baseKinds,
	boardKind,
	type DecidedBy,
	denialMessage,
	evaluate,
	fixedLevels,
	isRisky,
	type LevelChange,
	type LevelRow,
	type LevelTable,
	levelOf,
	type NewRule,
	type PermissionDecision,
	type PermissionRequest,
	PermissionRequestId,
	type PermissionRule,
	PermissionRuleId,
	type PermissionSubject,
	type Permissions,
	type ReadCall,
	type RequestOwner,
	type RequestState,
	ruleChoices,
	startingLevel,
	subagentMessage,
} from "./model.ts";
import {
	permissionDecisions,
	permissionLevels,
	permissionRequests,
	permissionRules,
} from "./schema.ts";

/** What the store that runs a chat or a run tells the gate about it. */
export interface GateScope {
	readonly subject: PermissionSubject;
	readonly agentName: string;
	readonly owner: RequestOwner;
	/** The chat's title or the run's brief. */
	readonly ownerLabel: string;
	readonly projectId?: ProjectId;
}

/** What a chat or run that the server found on start still owes its request or question. */
export type Unsettled =
	/** Asked and not answered. The chat or run keeps waiting. */
	| { readonly kind: "waiting" }
	/** Answered, and the agent has not been told. Carrying on tells it with `prompt`, and applies a permission answer once. */
	/** `dropsCall` says the prompt stands in for the waiting call's result, so the call is dropped. */
	| {
			readonly kind: "answered";
			readonly prompt: string;
			readonly dropsCall: boolean;
	  }
	/** Allowed, and Honeypot stopped while the action ran. Nobody knows whether it finished. */
	| { readonly kind: "unknown"; readonly request: PermissionRequest };

export interface DecisionFilter {
	readonly subject?: PermissionSubject;
	readonly owner?: RequestOwner;
	readonly outcome?: PermissionDecision["outcome"];
	/** `asked`: a person decided or nobody did. `auto`: a rule, a level or a limit did. */
	readonly decider?: "asked" | "auto";
	readonly before?: number;
	readonly limit?: number;
}

export interface PermissionsStore {
	/** Throws `not_found` for an agent that does not exist. */
	get(subject: PermissionSubject): Permissions;
	/**
	 * Sets one level, or puts the starting level back. A move to Deny denies the subject's waiting
	 * requests that it covers. A move to Allow leaves them waiting. The network level is fixed, and
	 * setting it is `invalid_request`.
	 */
	setLevel(subject: PermissionSubject, change: LevelChange): Permissions;
	resetLevels(subject: PermissionSubject): Permissions;
	/** Saves a rule. It answers the subject's waiting requests that it covers. */
	addRule(subject: PermissionSubject, rule: NewRule): PermissionRule;
	/** Idempotent. */
	removeRule(subject: PermissionSubject, id: PermissionRuleId): void;
	/** Drops a deleted agent's levels and rules. Its requests and history stay. */
	forget(subject: PermissionSubject): void;

	/** Newest first. `waiting` lists only requests nobody answered yet, oldest first. */
	requests(filter: {
		readonly waiting?: boolean;
		readonly owner?: RequestOwner;
	}): PermissionRequest[];
	request(id: PermissionRequestId): PermissionRequest;
	/**
	 * The first answer wins. A request that is no longer waiting is a `conflict`, and the caller reads
	 * the answer that stands. `stop` stops the chat or cancels the run, which withdraws the request.
	 */
	answer(id: PermissionRequestId, answer: Answer): PermissionRequest;
	/** Newest first. */
	decisions(filter: DecisionFilter): PermissionDecision[];

	/** The check every tool call of one chat turn or run passes through. */
	gate(scope: GateScope): PermissionGate;
	/** Stores the request, or the question for an `ask_owner` call, that the session stopped on. */
	ask(scope: GateScope, call: Omit<GateCall, "subagent">): void;
	/** The tool call's result arrived. */
	finished(owner: RequestOwner, callId: string): void;
	/** Withdraws the owner's waiting request or question, and voids an answer the agent never got. */
	withdraw(owner: RequestOwner, reason: string): void;
	/** A turn ended: an approval the agent did not use is void. */
	endTurn(owner: RequestOwner): void;
	/** What the owner's newest request or question still needs, if anything. */
	unsettled(owner: RequestOwner): Unsettled | undefined;
	/** Marks an action that was running when Honeypot stopped as unknown. */
	lostTrack(id: PermissionRequestId): void;
	/** Who carries a chat or run on after an answer to a request or a question, and who stops it. Set once, by the server. */
	attach(owners: OwnerHooks): void;
}

export interface OwnerHooks {
	/** The owner's request was answered. Idempotent. */
	carryOn(owner: RequestOwner): void;
	stop(owner: RequestOwner): void;
}

type RequestRow = typeof permissionRequests.$inferSelect;

export function createPermissions(deps: {
	readonly db: Database;
	readonly agents: Agents;
	readonly questions: QuestionsStore;
}): PermissionsStore {
	const { db, agents, questions } = deps;
	let hooks: OwnerHooks | undefined;

	const levelTable = (read: Reader, subject: PermissionSubject): LevelTable =>
		Object.fromEntries(
			read
				.select()
				.from(permissionLevels)
				.where(eq(permissionLevels.subject, subject))
				.all()
				.map((row) => [row.key, row.level]),
		);

	const rulesOf = (read: Reader, subject: PermissionSubject) =>
		read
			.select()
			.from(permissionRules)
			.where(eq(permissionRules.subject, subject))
			.orderBy(desc(permissionRules.createdAt), desc(sql`rowid`))
			.all()
			.map(toRule);

	const requireSubject = (subject: PermissionSubject) =>
		subject === "companion"
			? agents.companion().profile
			: agents.getAgent(subject).profile;

	const get = (subject: PermissionSubject): Permissions => {
		const profile = requireSubject(subject);
		const table = levelTable(db.read, subject);
		const kinds = new Set<ActionKind>([
			...baseKinds,
			boardKind,
			...Object.keys(profile.mcpServers).map(
				(name): ActionKind => `mcp:${name}`,
			),
		]);
		const levels: LevelRow[] = [...kinds].map((kind) => ({
			kind,
			level: levelOf(table, kind),
			start: startingLevel(kind),
			fixed: fixedLevels[kind] !== undefined,
			tools: Object.fromEntries(
				Object.entries(table)
					.filter(([key]) => key.startsWith(`${kind}/`))
					.map(([key, level]) => [key.slice(kind.length + 1), level]),
			),
		}));
		return { subject, levels, rules: rulesOf(db.read, subject) };
	};

	const requestChanged = (row: {
		id: PermissionRequestId;
		ownerKind: RequestOwner["kind"];
		ownerId: string;
	}): ServerEvent => ({
		type: "permission.request.changed",
		requestId: row.id,
		...(row.ownerKind === "chat"
			? { chatId: row.ownerId as ChatId }
			: { runId: row.ownerId as RunId }),
	});

	const scopeOf = (row: RequestRow): ActionScope => ({
		subject: row.subject,
		owner: ownerOf(row),
		...(row.projectId === null ? {} : { projectId: row.projectId }),
	});

	const record = (
		tx: Tx,
		scope: GateScope,
		call: { callId: string; tool: string },
		action: AgentAction,
		outcome: PermissionDecision["outcome"],
		by: DecidedBy,
		request?: { id: PermissionRequestId; createdAt: string },
	) => {
		const at = new Date();
		tx.insert(permissionDecisions)
			.values({
				at: at.toISOString(),
				subject: scope.subject,
				agentName: scope.agentName,
				ownerKind: scope.owner.kind,
				ownerId: ownerId(scope.owner),
				ownerLabel: scope.ownerLabel,
				callId: call.callId,
				tool: call.tool,
				action,
				outcome,
				by,
				byType: by.type,
				...(request === undefined
					? {}
					: {
							requestId: request.id,
							waitedMs: at.getTime() - Date.parse(request.createdAt),
						}),
			})
			.run();
	};

	/** Moves a waiting request to `state`. Returns false when another answer got there first. */
	const settle = (
		tx: Tx,
		row: RequestRow,
		state: Exclude<RequestState, { kind: "waiting" }>,
		ruleId?: PermissionRuleId,
	): boolean => {
		const { changes } = tx
			.update(permissionRequests)
			.set({
				state,
				stateKind: state.kind,
				...(ruleId === undefined ? {} : { ruleId }),
			})
			.where(
				and(
					eq(permissionRequests.id, row.id),
					eq(permissionRequests.stateKind, "waiting"),
				),
			)
			.run();
		if (changes === 0) return false;
		record(
			tx,
			{
				subject: row.subject,
				agentName: row.agentName,
				owner: ownerOf(row),
				ownerLabel: row.ownerLabel,
			},
			row,
			row.action,
			state.kind === "allowed"
				? "allowed"
				: state.kind === "denied"
					? "denied"
					: "cancelled",
			state.kind === "withdrawn"
				? { type: "nobody", reason: state.reason }
				: state.by,
			row,
		);
		return true;
	};

	/** Answers every waiting request of the subject that the levels and rules now settle as `effect`. */
	const settleWaiting = (
		tx: Tx,
		subject: PermissionSubject,
		effect: "allow" | "deny",
		except?: PermissionRequestId,
	): RequestRow[] => {
		const table = levelTable(tx, subject);
		const rules = rulesOf(tx, subject);
		const at = new Date().toISOString();
		return tx
			.select()
			.from(permissionRequests)
			.where(
				and(
					eq(permissionRequests.subject, subject),
					eq(permissionRequests.stateKind, "waiting"),
				),
			)
			.all()
			.filter((row) => {
				if (row.id === except) return false;
				const call = readCall(row.tool, row.input, requestContext);
				if (call.type !== "actions") return false;
				// The stored action holds the target as it was read with the session's folders.
				const verdict = evaluate(
					withTarget(call, row.action),
					scopeOf(row),
					table,
					rules,
				);
				if (verdict.outcome !== effect) return false;
				if (verdict.by.type !== "rule" && verdict.by.type !== "level")
					return false;
				const by = { ...verdict.by, late: true };
				return settle(
					tx,
					row,
					effect === "allow"
						? { kind: "allowed", by, at, run: "pending" }
						: { kind: "denied", by, at, delivered: false },
				);
			});
	};

	const carryOn = (rows: readonly RequestRow[]) => {
		for (const row of rows) hooks?.carryOn(ownerOf(row));
	};

	const requireRequest = (read: Reader, id: PermissionRequestId) => {
		const row = read
			.select()
			.from(permissionRequests)
			.where(eq(permissionRequests.id, id))
			.get();
		if (!row) throw new ApiError(notFound("permission request").error);
		return row;
	};

	const ownerRows = (read: Reader, owner: RequestOwner) =>
		read
			.select()
			.from(permissionRequests)
			.where(
				and(
					eq(permissionRequests.ownerKind, owner.kind),
					eq(permissionRequests.ownerId, ownerId(owner)),
				),
			)
			.orderBy(desc(permissionRequests.createdAt), desc(sql`rowid`))
			.all();

	const setState = (tx: Tx, row: RequestRow, state: RequestState) => {
		tx.update(permissionRequests)
			.set({ state, stateKind: state.kind })
			.where(eq(permissionRequests.id, row.id))
			.run();
	};

	const decide = (scope: GateScope, call: GateCall): GateVerdict =>
		db.commit((tx): Change<GateVerdict> => {
			const events: ServerEvent[] = [];
			const mine = ownerRows(tx, scope.owner);
			const asked =
				mine.find((row) => row.callId === call.callId) ??
				// After a restart the agent makes the call again under a new id. An answer the agent
				// never got applies to that call once, and only when the tool and its input are the same.
				mine.find(
					(row) =>
						sameCall(row, call) &&
						((row.state.kind === "allowed" && row.state.run === "pending") ||
							(row.state.kind === "denied" && !row.state.delivered)),
				);
			if (asked !== undefined) {
				const { state } = asked;
				events.push(requestChanged(asked));
				if (state.kind === "waiting")
					return { value: { kind: "ask" }, events: [] };
				if (state.kind === "denied") {
					setState(tx, asked, { ...state, delivered: true });
					return {
						value: { kind: "deny", message: denialMessage(state.by) },
						events,
					};
				}
				if (
					state.kind === "allowed" &&
					state.run === "pending" &&
					sameCall(asked, call)
				) {
					tx.update(permissionRequests)
						.set({ state: { ...state, run: "started" }, callId: call.callId })
						.where(eq(permissionRequests.id, asked.id))
						.run();
					return { value: { kind: "allow" }, events };
				}
				return {
					value: {
						kind: "deny",
						message:
							state.kind === "withdrawn"
								? `Cancelled: ${state.reason}`
								: "Honeypot already handled this call once and does not run it again. If you still need it, make the call again.",
					},
					events: [],
				};
			}

			const limit = checkFileTool(call.access, call.cwd, call.tool, call.input);
			const context = {
				cwd: call.cwd,
				roots: [...call.access.write, ...call.access.read],
			};
			const read = readCall(call.tool, call.input, context);
			if (read.type === "internal") return { value: { kind: "allow" }, events };
			const refusal =
				limit.kind === "deny"
					? limit.reason
					: read.type === "refused"
						? read.reason
						: undefined;
			if (refusal !== undefined) {
				const by: DecidedBy = { type: "limit", reason: refusal };
				record(tx, scope, call, read.action, "denied", by);
				return {
					value: {
						kind: "deny",
						message: limit.kind === "deny" ? refusal : denialMessage(by),
					},
					events,
				};
			}
			if (read.type !== "actions") throw new Error("unreachable");
			const verdict = evaluate(
				read,
				scope,
				levelTable(tx, scope.subject),
				rulesOf(tx, scope.subject),
			);
			if (verdict.outcome === "allow") {
				record(tx, scope, call, read.action, "allowed", verdict.by);
				return { value: { kind: "allow" }, events };
			}
			if (verdict.outcome === "deny") {
				record(tx, scope, call, read.action, "denied", verdict.by);
				return {
					value: { kind: "deny", message: denialMessage(verdict.by) },
					events,
				};
			}
			if (call.subagent) {
				record(tx, scope, call, read.action, "denied", {
					type: "nobody",
					reason: "A subagent cannot ask. The main agent can make the call.",
				});
				return { value: { kind: "deny", message: subagentMessage }, events };
			}
			return { value: { kind: "ask" }, events };
		});

	return {
		get,

		setLevel(subject, change) {
			requireSubject(subject);
			const kind = change.key.split("/")[0] as ActionKind;
			if (fixedLevels[kind] !== undefined) {
				throw new ApiError({
					code: "invalid_request",
					message: "the network level is fixed",
					issues: [
						{
							path: "key",
							message:
								"Network access stays denied. Commands have no network inside the sandbox.",
						},
					],
				});
			}
			const isTool = change.key.includes("/");
			const settled = db.commit((tx) => {
				const stored =
					change.level === null ||
					(!isTool && change.level === startingLevel(kind))
						? null
						: change.level;
				tx.delete(permissionLevels)
					.where(
						and(
							eq(permissionLevels.subject, subject),
							eq(permissionLevels.key, change.key),
						),
					)
					.run();
				if (stored !== null) {
					tx.insert(permissionLevels)
						.values({ subject, key: change.key, level: stored })
						.run();
				}
				const denied =
					change.level === "deny" ? settleWaiting(tx, subject, "deny") : [];
				return {
					value: denied,
					events: [
						{ type: "permissions.changed", subject },
						...denied.map(requestChanged),
					],
				};
			});
			carryOn(settled);
			return get(subject);
		},

		resetLevels(subject) {
			requireSubject(subject);
			db.commit((tx) => {
				tx.delete(permissionLevels)
					.where(eq(permissionLevels.subject, subject))
					.run();
				return {
					value: undefined,
					events: [{ type: "permissions.changed", subject }],
				};
			});
			return get(subject);
		},

		addRule(subject, input) {
			requireSubject(subject);
			const id = PermissionRuleId.parse(randomUUID());
			const settled = db.commit((tx) => {
				tx.insert(permissionRules)
					.values({
						id,
						subject,
						effect: input.effect,
						kind: input.kind,
						pattern: input.pattern,
						scope: input.scope,
						createdAt: new Date().toISOString(),
					})
					.run();
				const answered = settleWaiting(tx, subject, input.effect);
				return {
					value: answered,
					events: [
						{ type: "permissions.changed", subject },
						...answered.map(requestChanged),
					],
				};
			});
			carryOn(settled);
			const rule = rulesOf(db.read, subject).find((r) => r.id === id);
			if (!rule) throw new Error(`rule ${id} was not saved`);
			return rule;
		},

		removeRule(subject, id) {
			db.commit((tx) => {
				const { changes } = tx
					.delete(permissionRules)
					.where(
						and(
							eq(permissionRules.id, id),
							eq(permissionRules.subject, subject),
						),
					)
					.run();
				return {
					value: undefined,
					events: changes > 0 ? [{ type: "permissions.changed", subject }] : [],
				};
			});
		},

		forget(subject) {
			db.commit((tx) => {
				tx.delete(permissionLevels)
					.where(eq(permissionLevels.subject, subject))
					.run();
				tx.delete(permissionRules)
					.where(eq(permissionRules.subject, subject))
					.run();
				return { value: undefined, events: [] };
			});
		},

		requests(filter) {
			const rows = db.read
				.select()
				.from(permissionRequests)
				.where(
					and(
						filter.waiting
							? eq(permissionRequests.stateKind, "waiting")
							: undefined,
						filter.owner === undefined
							? undefined
							: and(
									eq(permissionRequests.ownerKind, filter.owner.kind),
									eq(permissionRequests.ownerId, ownerId(filter.owner)),
								),
					),
				)
				.orderBy(desc(permissionRequests.createdAt), desc(sql`rowid`))
				.limit(500)
				.all()
				.map(toRequest);
			return filter.waiting ? rows.reverse() : rows;
		},

		request(id) {
			return toRequest(requireRequest(db.read, id));
		},

		answer(id, answer) {
			if (answer.decision === "stop") {
				const row = requireRequest(db.read, id);
				if (row.stateKind !== "waiting") throw alreadyAnswered();
				if (!hooks) throw new Error("no chat or run store is attached");
				hooks.stop(ownerOf(row));
				return toRequest(requireRequest(db.read, id));
			}
			const settled = db.commit((tx) => {
				const row = requireRequest(tx, id);
				if (row.stateKind !== "waiting") throw alreadyAnswered();
				const at = new Date().toISOString();
				if (answer.decision === "deny") {
					const by: DecidedBy = {
						type: "person",
						...(answer.note === undefined ? {} : { note: answer.note }),
					};
					settle(tx, row, { kind: "denied", by, at, delivered: false });
					return { value: [row], events: [requestChanged(row)] };
				}
				const by: DecidedBy = { type: "person" };
				if (answer.rule === undefined) {
					settle(tx, row, { kind: "allowed", by, at, run: "pending" });
					return { value: [row], events: [requestChanged(row)] };
				}
				if (row.risky) {
					throw new ApiError({
						code: "invalid_request",
						message: "a risky action cannot be always allowed",
						issues: [
							{
								path: "rule",
								message:
									"This action is hard to undo, so it asks every time. Allow it once instead.",
							},
						],
					});
				}
				const ruleId = PermissionRuleId.parse(randomUUID());
				const rule: PermissionRule = {
					id: ruleId,
					subject: row.subject,
					effect: "allow",
					kind: row.action.kind,
					pattern: answer.rule.pattern,
					scope: answer.rule.scope,
					createdAt: at,
					requestId: row.id,
				};
				const call = readCall(row.tool, row.input, requestContext);
				const covers =
					call.type === "actions" &&
					evaluate(withTarget(call, row.action), scopeOf(row), {}, [rule]).by
						.type === "rule";
				if (!covers) {
					throw new ApiError({
						code: "invalid_request",
						message: "the rule does not cover this request",
						issues: [
							{
								path: "rule.pattern",
								message:
									"This pattern doesn't cover the action you are being asked about, so saving it would not allow it.",
							},
						],
					});
				}
				tx.insert(permissionRules)
					.values({ ...rule, requestId: row.id })
					.run();
				settle(tx, row, { kind: "allowed", by, at, run: "pending" }, ruleId);
				const others = settleWaiting(tx, row.subject, "allow", row.id);
				return {
					value: [row, ...others],
					events: [
						{ type: "permissions.changed", subject: row.subject },
						requestChanged(row),
						...others.map(requestChanged),
					],
				};
			});
			carryOn(settled);
			return toRequest(requireRequest(db.read, id));
		},

		decisions(filter) {
			return db.read
				.select()
				.from(permissionDecisions)
				.where(
					and(
						filter.subject === undefined
							? undefined
							: eq(permissionDecisions.subject, filter.subject),
						filter.owner === undefined
							? undefined
							: and(
									eq(permissionDecisions.ownerKind, filter.owner.kind),
									eq(permissionDecisions.ownerId, ownerId(filter.owner)),
								),
						filter.outcome === undefined
							? undefined
							: eq(permissionDecisions.outcome, filter.outcome),
						filter.decider === undefined
							? undefined
							: filter.decider === "asked"
								? inArray(permissionDecisions.byType, ["person", "nobody"])
								: inArray(permissionDecisions.byType, [
										"rule",
										"level",
										"limit",
									]),
						filter.before === undefined
							? undefined
							: lt(permissionDecisions.id, filter.before),
					),
				)
				.orderBy(desc(permissionDecisions.id))
				.limit(filter.limit ?? 200)
				.all()
				.map(toDecision);
		},

		gate(scope) {
			return {
				check: (call) =>
					call.tool === askToolCall
						? questions.check(scope, call)
						: decide(scope, call),
			};
		},

		ask(scope, call) {
			// The session got this far, so it read the prompt that carried an answer.
			questions.endTurn(scope.owner);
			if (call.tool === askToolCall) {
				questions.ask(scope, call);
				return;
			}
			const id = PermissionRequestId.parse(randomUUID());
			const read = readCall(call.tool, call.input, {
				cwd: call.cwd,
				roots: [...call.access.write, ...call.access.read],
			});
			db.commit((tx) => {
				// A call asks once. The session can end on the same call again after a restart.
				const existing = ownerRows(tx, scope.owner).find(
					(row) => row.callId === call.callId,
				);
				if (existing) return { value: undefined, events: [] };
				const row = {
					id,
					subject: scope.subject,
					agentName: scope.agentName,
					ownerKind: scope.owner.kind,
					ownerId: ownerId(scope.owner),
					ownerLabel: scope.ownerLabel,
					projectId: scope.projectId ?? null,
					callId: call.callId,
					tool: call.tool,
					input: call.input,
					action:
						read.type === "internal"
							? { kind: "other" as const, target: call.tool }
							: read.action,
					risky: isRisky(read),
					state: { kind: "waiting" as const },
					stateKind: "waiting" as const,
					createdAt: new Date().toISOString(),
				};
				tx.insert(permissionRequests).values(row).run();
				return { value: undefined, events: [requestChanged(row)] };
			});
		},

		finished(owner, callId) {
			const started = ownerRows(db.read, owner).find(
				(row) =>
					row.callId === callId &&
					row.state.kind === "allowed" &&
					row.state.run === "started",
			);
			if (started?.state.kind !== "allowed") return;
			const state = { ...started.state, run: "finished" as const };
			db.commit((tx) => {
				setState(tx, started, state);
				return { value: undefined, events: [requestChanged(started)] };
			});
		},

		withdraw(owner, reason) {
			questions.withdraw(owner, reason);
			db.commit((tx) => {
				const at = new Date().toISOString();
				const events: ServerEvent[] = [];
				for (const row of ownerRows(tx, owner)) {
					const { state } = row;
					if (state.kind === "waiting") {
						settle(tx, row, { kind: "withdrawn", reason, at });
					} else if (state.kind === "allowed" && state.run === "pending") {
						setState(tx, row, { ...state, run: "unused" });
					} else if (state.kind === "denied" && !state.delivered) {
						setState(tx, row, { ...state, delivered: true });
					} else continue;
					events.push(requestChanged(row));
				}
				return { value: undefined, events };
			});
		},

		endTurn(owner) {
			questions.endTurn(owner);
			db.commit((tx) => {
				const events: ServerEvent[] = [];
				for (const row of ownerRows(tx, owner)) {
					const { state } = row;
					if (state.kind === "allowed" && state.run === "pending") {
						setState(tx, row, { ...state, run: "unused" });
					} else if (state.kind === "allowed" && state.run === "started") {
						setState(tx, row, { ...state, run: "finished" });
					} else if (state.kind === "denied" && !state.delivered) {
						setState(tx, row, { ...state, delivered: true });
					} else continue;
					events.push(requestChanged(row));
				}
				return { value: undefined, events };
			});
		},

		unsettled(owner) {
			const question = questions.unsettled(owner);
			if (question?.kind === "waiting") return question;
			for (const row of ownerRows(db.read, owner)) {
				const { state } = row;
				if (state.kind === "waiting") return { kind: "waiting" };
				if (state.kind === "allowed" && state.run === "started")
					return { kind: "unknown", request: toRequest(row) };
				if (
					question === undefined &&
					((state.kind === "allowed" && state.run === "pending") ||
						(state.kind === "denied" && !state.delivered))
				)
					return {
						kind: "answered",
						prompt: afterRestart(toRequest(row)),
						dropsCall: false,
					};
			}
			return question;
		},

		lostTrack(id) {
			db.commit((tx) => {
				const row = requireRequest(tx, id);
				if (row.state.kind !== "allowed" || row.state.run !== "started")
					return { value: undefined, events: [] };
				setState(tx, row, { ...row.state, run: "unknown" });
				return { value: undefined, events: [requestChanged(row)] };
			});
		},

		attach(owners) {
			hooks = owners;
			questions.attach(owners.carryOn);
		},
	};
}

/** A stored request's target was already read against the session's folders, so no folder is needed again. */
const requestContext = { cwd: "/", roots: [] };

function withTarget(
	call: Extract<ReadCall, { type: "actions" }>,
	action: AgentAction,
): Extract<ReadCall, { type: "actions" }> {
	return call.parts.length === 1 && !call.opaque
		? { ...call, action, parts: [action] }
		: call;
}

function alreadyAnswered(): ApiError {
	return new ApiError({
		code: "conflict",
		message: "this request was already answered. The first answer stands.",
	});
}

export function ownerId(owner: RequestOwner): string {
	return owner.kind === "chat" ? owner.chatId : owner.runId;
}

export function ownerOf(row: {
	ownerKind: RequestOwner["kind"];
	ownerId: string;
}): RequestOwner {
	return row.ownerKind === "chat"
		? { kind: "chat", chatId: row.ownerId as ChatId }
		: { kind: "run", runId: row.ownerId as RunId };
}

function sameCall(
	row: Pick<RequestRow, "tool" | "input">,
	call: Pick<GateCall, "tool" | "input">,
): boolean {
	return (
		row.tool === call.tool && canonical(row.input) === canonical(call.input)
	);
}

/** JSON with every object's keys in order, so two inputs compare by value. */
export function canonical(value: unknown): string {
	return JSON.stringify(value, (_key, item: unknown) =>
		typeof item === "object" && item !== null && !Array.isArray(item)
			? Object.fromEntries(
					Object.entries(item).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
				)
			: item,
	);
}

function toRule(row: typeof permissionRules.$inferSelect): PermissionRule {
	return {
		id: row.id,
		subject: row.subject,
		effect: row.effect,
		kind: row.kind,
		pattern: row.pattern,
		scope: row.scope,
		createdAt: row.createdAt,
		...(row.requestId === null ? {} : { requestId: row.requestId }),
	};
}

function toRequest(row: RequestRow): PermissionRequest {
	return {
		id: row.id,
		subject: row.subject,
		agentName: row.agentName,
		owner: ownerOf(row),
		ownerLabel: row.ownerLabel,
		...(row.projectId === null ? {} : { projectId: row.projectId }),
		callId: row.callId,
		tool: row.tool,
		input: row.input,
		action: row.action,
		risky: row.risky,
		ruleChoices: row.risky
			? []
			: ruleChoices(readCall(row.tool, row.input, requestContext), row.action),
		...(row.ruleId === null ? {} : { ruleId: row.ruleId }),
		state: row.state,
		createdAt: row.createdAt,
	};
}

function toDecision(
	row: typeof permissionDecisions.$inferSelect,
): PermissionDecision {
	return {
		id: row.id,
		at: row.at,
		subject: row.subject,
		agentName: row.agentName,
		owner: ownerOf(row),
		ownerLabel: row.ownerLabel,
		callId: row.callId,
		tool: row.tool,
		action: row.action,
		outcome: row.outcome,
		by: row.by,
		...(row.requestId === null ? {} : { requestId: row.requestId }),
		...(row.waitedMs === null ? {} : { waitedMs: row.waitedMs }),
	};
}
