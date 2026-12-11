import { toast } from "@primepaw/ui";
import type { ChatStatus } from "ai";
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import { uid } from "@/lib/id";
import { navigate, useRoute } from "@/lib/router";

import {
	type Arrival,
	arrivals,
	finishedUpdate,
	goneReason,
	inboxHref,
	initialInbox,
	isLive,
	isRequest,
	mergedUpdate,
	needsYou,
	resumeParts,
	revisedPlan,
	touches,
	UNDO_MS,
} from "./inbox";
import {
	initialAgents,
	initialFactories,
	initialMcpServers,
	initialSkills,
	initialThreads,
	initialWorkspaces,
	mockTriageReply,
} from "./mock";
import {
	type Agent,
	type ChatMessage,
	type Decision,
	type Factory,
	type FactoryCard,
	factoryColumns,
	type InboxItem,
	type McpServer,
	type MessagePart,
	type RequestAnswers,
	type RequestItem,
	type Skill,
	type Thread,
	type ThreadStatus,
	type Workspace,
} from "./types";

/** Generic in-memory CRUD for a list of `{ id }` records. */
function useCollection<T extends { id: string }>(initial: T[]) {
	const [items, setItems] = useState<T[]>(initial);
	const update = useCallback(
		(id: string, patch: Partial<T> | ((item: T) => Partial<T>)) => {
			setItems((xs) =>
				xs.map((x) =>
					x.id === id
						? { ...x, ...(typeof patch === "function" ? patch(x) : patch) }
						: x,
				),
			);
		},
		[],
	);
	const add = useCallback((item: T) => setItems((xs) => [...xs, item]), []);
	const remove = useCallback(
		(id: string) => setItems((xs) => xs.filter((x) => x.id !== id)),
		[],
	);
	return { items, setItems, update, add, remove };
}

export type Collection<T extends { id: string }> = Omit<
	ReturnType<typeof useCollection<T>>,
	"setItems"
>;

interface StoreValue {
	/* Triage chat */
	threads: Thread[];
	activeThread: Thread | null;
	/** Chat status of the active thread (drives the composer submit button). */
	status: ChatStatus;
	sendMessage: (text: string) => void;
	stop: () => void;
	togglePin: (id: string) => void;
	deleteThread: (id: string) => void;

	/* Managed entities */
	workspaces: Collection<Workspace>;
	agents: Collection<Agent>;
	factories: Collection<Factory>;
	skills: Collection<Skill>;
	mcpServers: Collection<McpServer>;
	/** Deletes a skill and unlinks it from every workspace and agent. */
	deleteSkill: (id: string) => void;
	/** Deletes an MCP server and unlinks it from every workspace and agent. */
	deleteMcpServer: (id: string) => void;
	moveCard: (
		factoryId: string,
		cardId: string,
		column: FactoryCard["column"],
		beforeCardId?: string,
	) => void;

	/* Inbox */
	inbox: InboxItem[];
	/** Requests waiting on you: the sidebar count. */
	needsYouCount: number;
	/** Updates you haven't opened. */
	unreadCount: number;
	/** The latest item to arrive, for announcing it. */
	arrival: { id: string; title: string } | null;
	/** Answers in progress, by request id, so a draft survives moving between Inbox and the thread. */
	drafts: Record<string, RequestAnswers>;
	setDraft: (id: string, answers: RequestAnswers) => void;
	/**
	 * Decide a request. It is held for a few seconds so it can be undone, then sent
	 * to the agent. `immediate` skips the hold, for a reply typed into the composer.
	 */
	decide: (
		id: string,
		decision: Decision,
		opts?: { immediate?: boolean },
	) => void;
	/** Take a decision back before it is sent. */
	undo: (id: string) => void;
	/** Send a decision that failed to reach the agent again. */
	retrySend: (id: string) => void;
	/** Reopen a request whose decision failed to send, to change it. */
	reopen: (id: string) => void;
	/** Retry whatever a blocker failed on. */
	retryBlocker: (id: string) => void;
	markRead: (ids: string[]) => void;
	markAllRead: () => void;
}

const StoreContext = createContext<StoreValue | null>(null);

const titleFrom = (text: string) => {
	const t = text.trim().replace(/\s+/g, " ");
	return t.length > 42 ? `${t.slice(0, 40)}…` : t;
};

export function StoreProvider({ children }: { children: React.ReactNode }) {
	const route = useRoute();
	const activeId = route.name === "thread" ? route.id : null;

	const [threads, setThreads] = useState<Thread[]>(initialThreads);
	const [statusById, setStatusById] = useState<Record<string, ChatStatus>>({});
	const timers = useRef<Record<string, number[]>>({});

	const workspaces = useCollection(initialWorkspaces);
	const agents = useCollection(initialAgents);
	const factories = useCollection(initialFactories);
	const skills = useCollection(initialSkills);
	const mcpServers = useCollection(initialMcpServers);

	const { setItems: setWorkspaces } = workspaces;
	const { setItems: setAgents } = agents;
	const { remove: removeSkill } = skills;
	const { remove: removeMcp } = mcpServers;
	const deleteSkill = useCallback(
		(id: string) => {
			removeSkill(id);
			const unlink = <T extends { skillIds: string[] }>(xs: T[]) =>
				xs.map((x) => ({ ...x, skillIds: x.skillIds.filter((s) => s !== id) }));
			setWorkspaces(unlink);
			setAgents(unlink);
		},
		[removeSkill, setAgents, setWorkspaces],
	);
	const deleteMcpServer = useCallback(
		(id: string) => {
			removeMcp(id);
			const unlink = <T extends { mcpServerIds: string[] }>(xs: T[]) =>
				xs.map((x) => ({
					...x,
					mcpServerIds: x.mcpServerIds.filter((s) => s !== id),
				}));
			setWorkspaces(unlink);
			setAgents(unlink);
		},
		[removeMcp, setAgents, setWorkspaces],
	);

	const updateThread = useCallback((id: string, fn: (t: Thread) => Thread) => {
		setThreads((ts) => ts.map((t) => (t.id === id ? fn(t) : t)));
	}, []);

	const setStatus = useCallback((id: string, s: ChatStatus) => {
		setStatusById((m) => ({ ...m, [id]: s }));
	}, []);

	/** Fake a streamed assistant message: parts appear one by one, text streams in chunks. */
	const workspacesRef = useRef(workspaces.items);
	useEffect(() => {
		workspacesRef.current = workspaces.items;
	});

	const streamParts = useCallback(
		(
			threadId: string,
			parts: MessagePart[],
			onDone?: () => void,
			onTool?: (name: string) => void,
		) => {
			const messageId = uid();
			const queue: number[] = [];
			timers.current[threadId] = queue;
			let t = 700;

			const schedule = (delay: number, fn: () => void) => {
				t += delay;
				queue.push(window.setTimeout(fn, t));
			};
			const patchMessage = (fn: (parts: MessagePart[]) => MessagePart[]) =>
				updateThread(threadId, (th) => ({
					...th,
					updatedAt: Date.now(),
					messages: th.messages.map((m) =>
						m.id === messageId ? { ...m, parts: fn(m.parts) } : m,
					),
				}));

			schedule(0, () => {
				setStatus(threadId, "streaming");
				updateThread(threadId, (th) => ({
					...th,
					status: "running",
					messages: [
						...th.messages,
						{
							id: messageId,
							role: "assistant",
							parts: [],
							createdAt: Date.now(),
						},
					],
				}));
			});

			parts.forEach((part) => {
				if (part.type === "text") {
					const words = part.text.split(/(?<=\s)/);
					schedule(250, () =>
						patchMessage((ps) => [...ps, { type: "text", text: "" }]),
					);
					for (let i = 0; i < words.length; i += 3) {
						const chunk = words.slice(i, i + 3).join("");
						schedule(45, () =>
							patchMessage((ps) => {
								const last = ps[ps.length - 1];
								return last?.type === "text"
									? [...ps.slice(0, -1), { ...last, text: last.text + chunk }]
									: ps;
							}),
						);
					}
				} else if (part.type === "tool") {
					schedule(500, () =>
						patchMessage((ps) => [
							...ps,
							{ ...part, state: "input-available", output: undefined },
						]),
					);
					if (part.state !== "input-available") {
						schedule(900, () =>
							patchMessage((ps) =>
								ps.map((p) =>
									p.type === "tool" &&
									p.name === part.name &&
									p.state === "input-available"
										? part
										: p,
								),
							),
						);
					}
					// Work routed into a worktree gives the thread that worktree: its files and its Git view follow.
					const branch =
						part.state === "output-available" &&
						typeof part.input.worktree === "string"
							? part.input.worktree
							: null;
					if (branch) {
						schedule(0, () =>
							updateThread(threadId, (th) => {
								const folder = workspacesRef.current.find(
									(w) => w.id === th.workspaceId,
								)?.folders[0];
								return th.worktree || !folder
									? th
									: { ...th, worktree: { branch, folder, state: "active" } };
							}),
						);
					}
					if (onTool) schedule(0, () => onTool(part.name));
				} else {
					schedule(300, () => patchMessage((ps) => [...ps, part]));
				}
			});

			schedule(200, () => {
				setStatus(threadId, "ready");
				onDone?.();
			});
		},
		[setStatus, updateThread],
	);

	/** A new prompt: Triage picks the workspace and agent, then routes it. */
	const simulateReply = useCallback(
		(threadId: string, prompt: string) => {
			const { parts, workspaceId, agentId } = mockTriageReply(
				prompt,
				workspaces.items,
				agents.items,
			);
			streamParts(
				threadId,
				parts,
				() =>
					updateThread(threadId, (th) => ({
						...th,
						routedTo: [...new Set([...th.routedTo, agentId])],
					})),
				// The workspace shows up when Triage's `select_workspace` call returns.
				(tool) =>
					tool === "select_workspace" &&
					updateThread(threadId, (th) => ({ ...th, workspaceId })),
			);
		},
		[agents.items, streamParts, updateThread, workspaces.items],
	);

	/* ── Inbox ──────────────────────────────────────────────────────────── */

	const [inbox, setInbox] = useState<InboxItem[]>(initialInbox);
	const [drafts, setDrafts] = useState<Record<string, RequestAnswers>>({});
	const [arrival, setArrival] = useState<{ id: string; title: string } | null>(
		null,
	);

	// Timers act on the latest state, not the state they were scheduled in.
	const inboxRef = useRef(inbox);
	const threadsRef = useRef(threads);
	const factoriesRef = useRef(factories.items);
	const agentsRef = useRef(agents.items);
	const routeRef = useRef(route);
	useEffect(() => {
		inboxRef.current = inbox;
		threadsRef.current = threads;
		factoriesRef.current = factories.items;
		agentsRef.current = agents.items;
		routeRef.current = route;
	});

	const undoTimers = useRef<Record<string, number>>({});
	const pending = useRef(new Set<number>());
	/** `setTimeout` that is cleared if the app unmounts. */
	const later = useCallback((ms: number, fn: () => void) => {
		const id = window.setTimeout(() => {
			pending.current.delete(id);
			fn();
		}, ms);
		pending.current.add(id);
		return id;
	}, []);
	useEffect(() => {
		const ids = pending.current;
		const undos = undoTimers.current;
		return () => {
			for (const id of ids) clearTimeout(id);
			ids.clear();
			for (const id of Object.values(undos)) clearTimeout(id);
		};
	}, []);

	const findRequest = (id: string) =>
		inboxRef.current.find((i): i is RequestItem => i.id === id && isRequest(i));

	const patchRequest = useCallback(
		(
			id: string,
			patch:
				| Partial<RequestItem>
				| ((item: RequestItem) => Partial<RequestItem>),
		) => {
			setInbox((xs) =>
				xs.map((x) =>
					x.id === id && isRequest(x)
						? ({
								...x,
								...(typeof patch === "function" ? patch(x) : patch),
							} as RequestItem)
						: x,
				),
			);
		},
		[],
	);

	const addItem = useCallback(
		(item: InboxItem) =>
			setInbox((xs) => (xs.some((x) => x.id === item.id) ? xs : [...xs, item])),
		[],
	);

	const setDraft = useCallback(
		(id: string, answers: RequestAnswers) =>
			setDrafts((d) => ({ ...d, [id]: answers })),
		[],
	);

	const { update: updateFactory } = factories;
	const { update: updateMcp } = mcpServers;

	/** Tell someone who is elsewhere in the app that a request needs them. Inbox itself shows it in the list. */
	const notify = useCallback((item: RequestItem) => {
		setArrival({ id: item.id, title: item.title });
		if (routeRef.current.name === "inbox") return;
		const agent =
			agentsRef.current.find((a) => a.id === item.agentId)?.name ?? "An agent";
		const lead =
			item.kind === "question"
				? `${agent} has a question`
				: item.kind === "approval"
					? `${agent} needs your approval`
					: `${agent} is blocked`;
		toast(lead, {
			id: `arrival-${item.id}`,
			description: item.title,
			duration: 8000,
			action: {
				label: "View",
				onClick: () => (location.hash = inboxHref(item)),
			},
		});
	}, []);

	/** Carry on from a decision: the thread streams a reply, or the card moves on. */
	const resume = useCallback(
		(item: RequestItem, decision: Decision) => {
			const src = item.source;

			if (decision.type === "stop") {
				if (src.type === "thread")
					updateThread(src.threadId, (th) => ({
						...th,
						stopped: true,
						status: "idle",
						updatedAt: Date.now(),
					}));
				if (src.type === "card") {
					updateFactory(src.factoryId, (f) => ({
						cards: f.cards.map((c) =>
							c.id === src.cardId
								? { ...c, stopped: true, active: false, updatedAt: Date.now() }
								: c,
						),
					}));
				}
				return;
			}

			// The thread this lands in: its own, or the one a system blocker was holding up.
			const blocked = item.kind === "blocker" ? (item.blocking ?? []) : [];
			const threadIds = [src, ...blocked].flatMap((s) =>
				s.type === "thread" ? [s.threadId] : [],
			);
			for (const threadId of threadIds) {
				const th = threadsRef.current.find((t) => t.id === threadId);
				if (!th) continue;
				setStatus(threadId, "submitted");
				updateThread(threadId, (t) => ({
					...t,
					status: "running",
					stopped: false,
					updatedAt: Date.now(),
				}));
				// An allowed tool call runs first; its result shows on the card.
				if (
					item.kind === "approval" &&
					item.subject.type === "tool" &&
					decision.type === "allow"
				) {
					const output =
						item.id === "in-preview-stacks"
							? { deleted: 12, failed: 0, freedMonthlyUsd: 418 }
							: { runs: 20, passed: 20, failed: 0 };
					later(1500, () =>
						patchRequest(item.id, (i) =>
							i.kind === "approval" && i.subject.type === "tool"
								? { subject: { ...i.subject, output } }
								: {},
						),
					);
				}
				streamParts(threadId, resumeParts(item, decision), () => {
					updateThread(threadId, (t) => ({ ...t, status: "done" }));
					if (decision.type !== "deny")
						later(6000, () => addItem(finishedUpdate(item, th.title)));
				});
			}

			// Cards the decision frees up: its own, and any a system blocker was holding.
			const cards = [src, ...blocked].flatMap((s) =>
				s.type === "card" ? [s] : [],
			);
			for (const c of cards) {
				updateFactory(c.factoryId, (f) => ({
					cards: f.cards.map((x) =>
						x.id === c.cardId
							? { ...x, active: true, stopped: false, updatedAt: Date.now() }
							: x,
					),
				}));
			}

			if (src.type !== "card" || item.kind !== "approval") return;
			if (decision.type === "request-changes" && item.subject.type === "plan") {
				// The agent revises and asks again, as a new request.
				later(12_000, () => {
					const still = factoriesRef.current
						.find((f) => f.id === src.factoryId)
						?.cards.some((c) => c.id === src.cardId);
					if (!still) return;
					const next = revisedPlan(item);
					addItem(next);
					notify(next);
				});
			}
			if (decision.type !== "approve") return;
			if (item.subject.type === "plan") {
				// An approved plan moves on to the next column, where Coder picks it up.
				updateFactory(src.factoryId, (f) => ({
					cards: f.cards.map((c) => {
						if (c.id !== src.cardId) return c;
						const next =
							factoryColumns[
								Math.min(
									factoryColumns.indexOf(c.column) + 1,
									factoryColumns.length - 1,
								)
							];
						if (!next) throw new Error(`No factory column after ${c.column}`);
						return {
							...c,
							column: next,
							agentId: "coder",
							active: true,
							updatedAt: Date.now(),
						};
					}),
				}));
			}
			if (item.subject.type === "merge") {
				later(2500, () => {
					const card = factoriesRef.current
						.find((f) => f.id === src.factoryId)
						?.cards.find((c) => c.id === src.cardId);
					if (!card) return;
					updateFactory(src.factoryId, (f) => ({
						cards: f.cards.filter((c) => c.id !== src.cardId),
					}));
					addItem(
						mergedUpdate(
							item,
							[card.ticket, card.title].filter(Boolean).join(" · "),
						),
					);
				});
			}
		},
		[
			addItem,
			later,
			notify,
			patchRequest,
			setStatus,
			streamParts,
			updateFactory,
			updateThread,
		],
	);

	/** Send a decision to the agent. One scripted request fails its first send, to show that state. */
	const deliver = useCallback(
		(id: string) => {
			later(700, () => {
				const item = findRequest(id);
				if (item?.status !== "sending" || !item.decision) return;
				if (item.script?.failFirstSend) {
					patchRequest(id, {
						status: "failed",
						sendError: "The agent's session timed out.",
						script: { ...item.script, failFirstSend: false },
					});
					toast.error("Your answer wasn't sent", {
						id: `send-${id}`,
						description: `“${item.title}” is still open, with your answer kept.`,
						duration: 8000,
						action: {
							label: "View",
							onClick: () =>
								(location.hash = inboxHref({ ...item, status: "failed" })),
						},
					});
					return;
				}
				patchRequest(id, { status: "answered", sendError: undefined });
				resume(item, item.decision);
			});
		},
		[later, patchRequest, resume],
	);

	const decide = useCallback(
		(id: string, decision: Decision, opts?: { immediate?: boolean }) => {
			const item = findRequest(id);
			if (!item || !needsYou(item)) return;
			const at = Date.now();
			if (opts?.immediate) {
				patchRequest(id, {
					status: "sending",
					decision,
					decidedAt: at,
					undoUntil: undefined,
					sendError: undefined,
				});
				deliver(id);
				return;
			}
			patchRequest(id, {
				status: "undo",
				decision,
				decidedAt: at,
				undoUntil: at + UNDO_MS,
				sendError: undefined,
			});
			clearTimeout(undoTimers.current[id]);
			undoTimers.current[id] = window.setTimeout(() => {
				if (findRequest(id)?.status !== "undo") return;
				patchRequest(id, { status: "sending", undoUntil: undefined });
				deliver(id);
			}, UNDO_MS);
		},
		[deliver, patchRequest],
	);

	const undo = useCallback(
		(id: string) => {
			clearTimeout(undoTimers.current[id]);
			toast.dismiss(`undo-${id}`);
			patchRequest(id, (i) =>
				i.status === "undo"
					? {
							status: "open",
							decision: undefined,
							decidedAt: undefined,
							undoUntil: undefined,
						}
					: {},
			);
		},
		[patchRequest],
	);

	const retrySend = useCallback(
		(id: string) => {
			if (findRequest(id)?.status !== "failed") return;
			toast.dismiss(`send-${id}`);
			patchRequest(id, { status: "sending", sendError: undefined });
			deliver(id);
		},
		[deliver, patchRequest],
	);

	const reopen = useCallback(
		(id: string) => {
			toast.dismiss(`send-${id}`);
			patchRequest(id, (i) =>
				i.status === "failed"
					? {
							status: "open",
							decision: undefined,
							decidedAt: undefined,
							sendError: undefined,
						}
					: {},
			);
		},
		[patchRequest],
	);

	/** Retry what a blocker failed on. One scripted blocker fails once more first, to show the attempt count. */
	const retryBlocker = useCallback(
		(id: string) => {
			const item = findRequest(id);
			if (item?.kind !== "blocker" || item.retrying || !needsYou(item)) return;
			patchRequest(id, { retrying: true });
			later(1800, () => {
				const now = findRequest(id);
				if (now?.kind !== "blocker" || !needsYou(now)) return;
				const attempts = now.attempts + 1;
				if (now.script?.failNextRetry) {
					patchRequest(id, {
						retrying: false,
						attempts,
						lastAttemptAt: Date.now(),
						error: now.script.retryError ?? now.error,
						script: { ...now.script, failNextRetry: false },
					});
					return;
				}
				const decision: Decision = { type: "retried", attempts };
				patchRequest(id, {
					retrying: false,
					attempts,
					status: "answered",
					decision,
					decidedAt: Date.now(),
				});
				if (now.source.type === "mcp")
					updateMcp(now.source.mcpServerId, {
						status: "connected",
						lastError: undefined,
					});
				resume(now, decision);
			});
		},
		[later, patchRequest, resume, updateMcp],
	);

	const markRead = useCallback((ids: string[]) => {
		setInbox((xs) =>
			xs.some((x) => x.kind === "update" && !x.read && ids.includes(x.id))
				? xs.map((x) =>
						x.kind === "update" && ids.includes(x.id)
							? { ...x, read: true }
							: x,
					)
				: xs,
		);
	}, []);
	const markAllRead = useCallback(
		() =>
			setInbox((xs) =>
				xs.map((x) =>
					x.kind === "update" && !x.read ? { ...x, read: true } : x,
				),
			),
		[],
	);

	// Requests arrive while you use the app, so the count, the toast and the list can be seen changing.
	const arrive = useCallback(
		({ item, message }: Arrival) => {
			if (inboxRef.current.some((i) => i.id === item.id)) return;
			const src = item.source;
			// Nothing to ask about if the thread or card has gone in the meantime.
			if (
				src.type !== "mcp" &&
				goneReason(src, threadsRef.current, factoriesRef.current, [])
			)
				return;
			const arrived = { ...item, createdAt: Date.now() };
			addItem(arrived);
			if (message && src.type === "thread") {
				updateThread(src.threadId, (th) => ({
					...th,
					updatedAt: Date.now(),
					messages: [
						...th.messages,
						{ ...message, id: uid(), createdAt: Date.now() },
					],
				}));
			}
			notify(arrived);
		},
		[addItem, notify, updateThread],
	);
	const arriveRef = useRef(arrive);
	useEffect(() => {
		arriveRef.current = arrive;
	});
	useEffect(() => {
		const ids = arrivals.map((a) =>
			window.setTimeout(() => arriveRef.current(a), a.after),
		);
		return () => {
			for (const id of ids) clearTimeout(id);
		};
	}, []);

	// Keep requests in step with what they are about: withdraw one whose source
	// went away, and close a server blocker once the server is connected again.
	useEffect(() => {
		const fixed: RequestItem[] = [];
		const withdrawn = new Map<string, string>();
		for (const item of inbox) {
			if (!isLive(item)) continue;
			const reason = goneReason(
				item.source,
				threads,
				factories.items,
				mcpServers.items,
			);
			if (reason) {
				withdrawn.set(item.id, reason);
			} else if (
				item.kind === "blocker" &&
				item.source.type === "mcp" &&
				needsYou(item) &&
				!item.retrying
			) {
				const source = item.source;
				if (
					mcpServers.items.find((m) => m.id === source.mcpServerId)?.status ===
					"connected"
				)
					fixed.push(item);
			}
		}
		if (!fixed.length && !withdrawn.size) return;
		const at = Date.now();
		for (const id of withdrawn.keys()) clearTimeout(undoTimers.current[id]);
		setInbox((xs) =>
			xs.map((x) => {
				if (!isRequest(x)) return x;
				const reason = withdrawn.get(x.id);
				if (reason)
					return {
						...x,
						status: "withdrawn",
						withdrawnReason: reason,
						decision: undefined,
						decidedAt: at,
						undoUntil: undefined,
						retrying: false,
					} as RequestItem;
				if (fixed.some((f) => f.id === x.id))
					return {
						...x,
						status: "answered",
						decision: { type: "fixed" },
						decidedAt: at,
					} as RequestItem;
				return x;
			}),
		);
		for (const item of fixed) resume(item, { type: "fixed" });
	}, [inbox, threads, factories.items, mcpServers.items, resume]);

	const sendMessage = useCallback(
		(text: string) => {
			const body = text.trim();
			if (!body) return;
			const userMsg: ChatMessage = {
				id: uid(),
				role: "user",
				parts: [{ type: "text", text: body }],
				createdAt: Date.now(),
			};
			let threadId = activeId;
			if (!threadId) {
				threadId = `t-${uid()}`;
				const thread: Thread = {
					id: threadId,
					title: titleFrom(body),
					status: "running",
					routedTo: [],
					updatedAt: Date.now(),
					messages: [userMsg],
				};
				setThreads((ts) => [thread, ...ts]);
				navigate({ name: "thread", id: threadId });
			} else {
				updateThread(threadId, (th) => ({
					...th,
					status: "running",
					stopped: false,
					updatedAt: Date.now(),
					messages: [...th.messages, userMsg],
				}));
			}
			setStatus(threadId, "submitted");

			// A reply typed while a question is open in this thread answers it, in your own words.
			const tid = threadId;
			const question = inboxRef.current.find(
				(i): i is RequestItem =>
					needsYou(i) &&
					i.kind === "question" &&
					i.source.type === "thread" &&
					i.source.threadId === tid,
			);
			if (question) {
				decide(question.id, { type: "reply", text: body }, { immediate: true });
				return;
			}
			simulateReply(threadId, body);
		},
		[activeId, decide, setStatus, simulateReply, updateThread],
	);

	const stop = useCallback(() => {
		if (!activeId) return;
		for (const h of timers.current[activeId] ?? []) clearTimeout(h);
		timers.current[activeId] = [];
		setStatus(activeId, "ready");
		updateThread(activeId, (th) => ({ ...th, status: "idle" }));
	}, [activeId, setStatus, updateThread]);

	const togglePin = useCallback(
		(id: string) => updateThread(id, (th) => ({ ...th, pinned: !th.pinned })),
		[updateThread],
	);

	const deleteThread = useCallback(
		(id: string) => {
			setThreads((ts) => ts.filter((t) => t.id !== id));
			if (activeId === id) navigate({ name: "home" });
		},
		[activeId],
	);

	const moveCard = useCallback(
		(
			factoryId: string,
			cardId: string,
			column: FactoryCard["column"],
			beforeCardId?: string,
		) => {
			updateFactory(factoryId, (f) => {
				const moving = f.cards.find((c) => c.id === cardId);
				if (!moving) return {};
				const rest = f.cards.filter((c) => c.id !== cardId);
				// Moving a stopped card puts it back in play.
				const moved = {
					...moving,
					column,
					stopped: false,
					updatedAt: Date.now(),
				};
				const idx = beforeCardId
					? rest.findIndex((c) => c.id === beforeCardId)
					: -1;
				if (idx === -1) {
					// Append after the last card of the target column (keeps column order stable).
					const lastIdx = rest.map((c) => c.column).lastIndexOf(column);
					rest.splice(lastIdx + 1, 0, moved);
				} else {
					rest.splice(idx, 0, moved);
				}
				return { cards: rest };
			});
		},
		[updateFactory],
	);

	// A thread's status follows its requests: a thread can't say "needs your input"
	// with nothing open in Inbox, or the other way round.
	const liveThreads = useMemo(() => {
		const requests = inbox.filter(isLive);
		if (!requests.length) return threads;
		return threads.map((t) => {
			const mine = requests.filter((r) =>
				touches(r, { type: "thread", threadId: t.id }),
			);
			if (!mine.length) return t;
			const waiting = mine.filter(needsYou);
			const status: ThreadStatus = waiting.some((r) => r.kind === "blocker")
				? "error"
				: waiting.length
					? "needs-input"
					: "running";
			return status === t.status ? t : { ...t, status };
		});
	}, [inbox, threads]);

	const value = useMemo<StoreValue>(() => {
		const activeThread = liveThreads.find((t) => t.id === activeId) ?? null;
		return {
			threads: liveThreads,
			activeThread,
			status: (activeId && statusById[activeId]) || "ready",
			sendMessage,
			stop,
			togglePin,
			deleteThread,
			workspaces,
			agents,
			factories,
			skills,
			mcpServers,
			deleteSkill,
			deleteMcpServer,
			moveCard,
			inbox,
			needsYouCount: inbox.filter(needsYou).length,
			unreadCount: inbox.filter((i) => i.kind === "update" && !i.read).length,
			arrival,
			drafts,
			setDraft,
			decide,
			undo,
			retrySend,
			reopen,
			retryBlocker,
			markRead,
			markAllRead,
		};
	}, [
		liveThreads,
		activeId,
		statusById,
		sendMessage,
		stop,
		togglePin,
		deleteThread,
		workspaces,
		agents,
		factories,
		skills,
		mcpServers,
		deleteSkill,
		deleteMcpServer,
		moveCard,
		inbox,
		arrival,
		drafts,
		setDraft,
		decide,
		undo,
		retrySend,
		reopen,
		retryBlocker,
		markRead,
		markAllRead,
	]);

	return (
		<StoreContext.Provider value={value}>{children}</StoreContext.Provider>
	);
}

// eslint-disable-next-line react-refresh/only-export-components
export function useStore() {
	const ctx = useContext(StoreContext);
	if (!ctx) throw new Error("useStore must be used within StoreProvider");
	return ctx;
}
