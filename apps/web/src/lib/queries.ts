import type {
	AgentId,
	BoardId,
	Chat,
	ChatId,
	ChatMessage,
	EventOf,
	FactoryId,
	PermissionSubject,
	ProjectId,
	RunId,
	ServerEventType,
	StoredEvent,
	StoredTranscriptPart,
	TaskId,
	WorkflowId,
} from "@honeypot/server/api";
import type { StreamStatus } from "@honeypot/server/events";
import {
	type QueryClient,
	type QueryKey,
	queryOptions,
} from "@tanstack/react-query";
import { ApiRequestError, client, unwrap } from "@/lib/api";
import { subscribeServerEvents } from "@/lib/server-events";

export interface ChatDetail {
	readonly chat: Chat;
	readonly messages: ChatMessage[];
}

function retryUnlessNotFound(failures: number, error: Error): boolean {
	return (
		!(error instanceof ApiRequestError && error.status === 404) && failures < 3
	);
}

export const projectKeys = {
	list: ["projects", "list"] as const,
	detail: (id: ProjectId) => ["projects", "detail", id] as const,
	repoSources: ["repo-sources"] as const,
};

export const agentKeys = {
	companion: ["companion"] as const,
	skills: ["skills"] as const,
	agents: {
		list: ["agents", "list"] as const,
		detail: (id: AgentId) => ["agents", "detail", id] as const,
	},
};

export const chatKeys = {
	list: ["chats", "list"] as const,
	detail: (id: ChatId) => ["chats", "detail", id] as const,
};

export const workflowKeys = {
	list: ["workflows", "list"] as const,
	detail: (id: WorkflowId) => ["workflows", "detail", id] as const,
};

export const workflowQueries = {
	list: () =>
		queryOptions({
			queryKey: workflowKeys.list,
			queryFn: async () =>
				(await unwrap(client.api.workflows.$get())).workflows,
		}),
	detail: (id: WorkflowId) =>
		queryOptions({
			queryKey: workflowKeys.detail(id),
			queryFn: async () =>
				(
					await unwrap(
						client.api.workflows[":workflowId"].$get({
							param: { workflowId: id },
						}),
					)
				).workflow,
			retry: retryUnlessNotFound,
		}),
};

export const runKeys = {
	list: ["runs", "list"] as const,
	detail: (id: RunId) => ["runs", "detail", id] as const,
	parts: (id: RunId) => ["runs", "parts", id] as const,
};

export const boardKeys = {
	all: ["boards"] as const,
	list: ["boards", "list"] as const,
	detail: (id: BoardId) => ["boards", "detail", id] as const,
	labels: (projectIds: readonly ProjectId[]) =>
		["boards", "labels", ...projectIds] as const,
};

export const taskKeys = {
	all: ["tasks"] as const,
	detail: (id: TaskId) => ["tasks", "detail", id] as const,
};

export const factoryKeys = {
	all: ["factories"] as const,
	list: ["factories", "list"] as const,
	detail: (id: FactoryId) => ["factories", "detail", id] as const,
	ledger: (id: FactoryId) => ["factories", "ledger", id] as const,
	inbox: ["factories", "inbox"] as const,
	reports: (id: FactoryId, taskId: TaskId) =>
		["factories", "reports", id, taskId] as const,
};

export const questionKeys = {
	all: ["questions"] as const,
	waiting: ["questions", "waiting"] as const,
	ofChat: (id: ChatId) => ["questions", "chat", id] as const,
	ofRun: (id: RunId) => ["questions", "run", id] as const,
};

export const permissionKeys = {
	all: ["permissions"] as const,
	subject: (subject: PermissionSubject) =>
		["permissions", "subject", subject] as const,
	requests: ["permissions", "requests"] as const,
	waiting: ["permissions", "requests", "waiting"] as const,
	ofChat: (id: ChatId) => ["permissions", "requests", "chat", id] as const,
	ofRun: (id: RunId) => ["permissions", "requests", "run", id] as const,
	decisions: ["permissions", "decisions"] as const,
	decisionsOf: (filter: DecisionFilter) =>
		["permissions", "decisions", filter] as const,
};

export interface DecisionFilter {
	readonly subject?: PermissionSubject;
	readonly chatId?: ChatId;
	readonly runId?: RunId;
	readonly outcome?: "allowed" | "denied" | "cancelled";
	readonly decider?: "asked" | "auto";
	readonly limit?: number;
}

export const projectQueries = {
	list: () =>
		queryOptions({
			queryKey: projectKeys.list,
			queryFn: async () => (await unwrap(client.api.projects.$get())).projects,
		}),
	detail: (id: ProjectId) =>
		queryOptions({
			queryKey: projectKeys.detail(id),
			queryFn: async () =>
				(
					await unwrap(
						client.api.projects[":projectId"].$get({
							param: { projectId: id },
						}),
					)
				).project,
		}),
};

export const repoSourceQueries = {
	inspect: (source: string) =>
		queryOptions({
			queryKey: [...projectKeys.repoSources, source],
			queryFn: async () =>
				(await unwrap(client.api["repo-sources"].$get({ query: { source } })))
					.inspection,
			retry: false,
		}),
};

export const agentQueries = {
	companion: () =>
		queryOptions({
			queryKey: agentKeys.companion,
			queryFn: async () =>
				(await unwrap(client.api.companion.$get())).companion,
		}),
	skills: () =>
		queryOptions({
			queryKey: agentKeys.skills,
			queryFn: async () => (await unwrap(client.api.skills.$get())).skills,
		}),
	agents: {
		list: () =>
			queryOptions({
				queryKey: agentKeys.agents.list,
				queryFn: async () => (await unwrap(client.api.agents.$get())).agents,
			}),
		detail: (id: AgentId) =>
			queryOptions({
				queryKey: agentKeys.agents.detail(id),
				queryFn: async () =>
					(
						await unwrap(
							client.api.agents[":agentId"].$get({
								param: { agentId: id },
							}),
						)
					).agent,
				retry: retryUnlessNotFound,
			}),
	},
};

export const chatQueries = {
	list: () =>
		queryOptions({
			queryKey: chatKeys.list,
			queryFn: async () => (await unwrap(client.api.chats.$get())).chats,
		}),
	detail: (id: ChatId) =>
		queryOptions({
			queryKey: chatKeys.detail(id),
			queryFn: async (): Promise<ChatDetail> =>
				await unwrap(
					client.api.chats[":chatId"].$get({
						param: { chatId: id },
					}),
				),
			retry: retryUnlessNotFound,
		}),
};

export const runQueries = {
	list: () =>
		queryOptions({
			queryKey: runKeys.list,
			queryFn: async () => (await unwrap(client.api.runs.$get())).runs,
		}),
	detail: (id: RunId) =>
		queryOptions({
			queryKey: runKeys.detail(id),
			queryFn: async () =>
				(
					await unwrap(
						client.api.runs[":runId"].$get({
							param: { runId: id },
						}),
					)
				).run,
			retry: retryUnlessNotFound,
		}),
	parts: (id: RunId) =>
		queryOptions({
			queryKey: runKeys.parts(id),
			queryFn: async () =>
				(
					await unwrap(
						client.api.runs[":runId"].parts.$get({
							param: { runId: id },
						}),
					)
				).parts,
			retry: retryUnlessNotFound,
		}),
};

export const boardQueries = {
	list: () =>
		queryOptions({
			queryKey: boardKeys.list,
			queryFn: async () => (await unwrap(client.api.boards.$get())).boards,
		}),
	detail: (id: BoardId) =>
		queryOptions({
			queryKey: boardKeys.detail(id),
			queryFn: async () =>
				await unwrap(
					client.api.boards[":boardId"].$get({ param: { boardId: id } }),
				),
			retry: retryUnlessNotFound,
		}),
	/** The label names on the tasks of these projects. */
	labels: (projectIds: readonly ProjectId[]) =>
		queryOptions({
			queryKey: boardKeys.labels(projectIds),
			queryFn: async () =>
				(
					await unwrap(
						client.api.boards.labels.$get({
							query: { projectId: [...projectIds] },
						}),
					)
				).labels,
			enabled: projectIds.length > 0,
		}),
};

export const taskQueries = {
	detail: (id: TaskId) =>
		queryOptions({
			queryKey: taskKeys.detail(id),
			queryFn: async () =>
				await unwrap(
					client.api.tasks[":taskId"].$get({ param: { taskId: id } }),
				),
			retry: retryUnlessNotFound,
		}),
};

export const factoryQueries = {
	/** Every factory, and the limit across all of them. */
	list: () =>
		queryOptions({
			queryKey: factoryKeys.list,
			queryFn: async () => await unwrap(client.api.factories.$get()),
		}),
	detail: (id: FactoryId) =>
		queryOptions({
			queryKey: factoryKeys.detail(id),
			queryFn: async () =>
				(
					await unwrap(
						client.api.factories[":factoryId"].$get({
							param: { factoryId: id },
						}),
					)
				).factory,
			retry: retryUnlessNotFound,
		}),
	/** What happened in the factory, newest first. */
	ledger: (id: FactoryId) =>
		queryOptions({
			queryKey: factoryKeys.ledger(id),
			queryFn: async () =>
				(
					await unwrap(
						client.api.factories[":factoryId"].ledger.$get({
							param: { factoryId: id },
						}),
					)
				).ledger,
			retry: retryUnlessNotFound,
		}),
	/** A finish report for each of the task's factory runs that ended, newest first. */
	reports: (id: FactoryId, taskId: TaskId) =>
		queryOptions({
			queryKey: factoryKeys.reports(id, taskId),
			queryFn: async () =>
				(
					await unwrap(
						client.api.factories[":factoryId"].tasks[":taskId"].reports.$get({
							param: { factoryId: id, taskId },
						}),
					)
				).reports,
			retry: retryUnlessNotFound,
		}),
	/** Blocked and finished factory tasks, for the Inbox. */
	inbox: () =>
		queryOptions({
			queryKey: factoryKeys.inbox,
			queryFn: async () => await unwrap(client.api.factories.inbox.$get()),
		}),
};

export const permissionQueries = {
	subject: (subject: PermissionSubject) =>
		queryOptions({
			queryKey: permissionKeys.subject(subject),
			queryFn: async () =>
				await unwrap(
					client.api.permissions.subjects[":subject"].$get({
						param: { subject },
					}),
				),
			retry: retryUnlessNotFound,
		}),
	/** Every request nobody answered yet, oldest first. */
	waiting: () =>
		queryOptions({
			queryKey: permissionKeys.waiting,
			queryFn: async () =>
				(
					await unwrap(
						client.api.permissions.requests.$get({
							query: { waiting: "true" },
						}),
					)
				).requests,
		}),
	/** A chat's requests, newest first. */
	ofChat: (chatId: ChatId) =>
		queryOptions({
			queryKey: permissionKeys.ofChat(chatId),
			queryFn: async () =>
				(
					await unwrap(
						client.api.permissions.requests.$get({ query: { chatId } }),
					)
				).requests,
		}),
	/** A run's requests, newest first. */
	ofRun: (runId: RunId) =>
		queryOptions({
			queryKey: permissionKeys.ofRun(runId),
			queryFn: async () =>
				(
					await unwrap(
						client.api.permissions.requests.$get({ query: { runId } }),
					)
				).requests,
		}),
	decisions: (filter: DecisionFilter) =>
		queryOptions({
			queryKey: permissionKeys.decisionsOf(filter),
			queryFn: async () =>
				(
					await unwrap(
						client.api.permissions.decisions.$get({
							query: {
								...(filter.subject === undefined
									? {}
									: { subject: filter.subject }),
								...(filter.chatId === undefined
									? {}
									: { chatId: filter.chatId }),
								...(filter.runId === undefined ? {} : { runId: filter.runId }),
								...(filter.outcome === undefined
									? {}
									: { outcome: filter.outcome }),
								...(filter.decider === undefined
									? {}
									: { decider: filter.decider }),
								...(filter.limit === undefined
									? {}
									: { limit: String(filter.limit) }),
							},
						}),
					)
				).decisions,
		}),
};

export const questionQueries = {
	/** Every question nobody answered yet, oldest first. */
	waiting: () =>
		queryOptions({
			queryKey: questionKeys.waiting,
			queryFn: async () =>
				(
					await unwrap(
						client.api.questions.$get({ query: { waiting: "true" } }),
					)
				).questions,
		}),
	/** A chat's questions, newest first. */
	ofChat: (chatId: ChatId) =>
		queryOptions({
			queryKey: questionKeys.ofChat(chatId),
			queryFn: async () =>
				(await unwrap(client.api.questions.$get({ query: { chatId } })))
					.questions,
		}),
	/** A run's questions, newest first. */
	ofRun: (runId: RunId) =>
		queryOptions({
			queryKey: questionKeys.ofRun(runId),
			queryFn: async () =>
				(await unwrap(client.api.questions.$get({ query: { runId } })))
					.questions,
		}),
};

export const staleAfter: {
	[T in ServerEventType]: (event: EventOf<T>) => QueryKey[];
} = {
	"server.started": () => [],
	"project.changed": (event) => [
		projectKeys.list,
		projectKeys.detail(event.projectId),
		projectKeys.repoSources,
		// A board shows a project's name and the tasks of the repos it has now.
		boardKeys.all,
		factoryKeys.all,
	],
	"companion.changed": () => [agentKeys.companion],
	"agent.changed": (event) => [
		agentKeys.agents.list,
		agentKeys.agents.detail(event.agentId),
		// A task shows its agent's name, and deleting the agent leaves the task unassigned.
		boardKeys.all,
		taskKeys.all,
		factoryKeys.all,
	],
	// A turn that ends or stops to ask has new decisions to show.
	"run.changed": (event) => [
		runKeys.list,
		runKeys.detail(event.runId),
		permissionKeys.decisions,
		// A factory shows each task by its newest run.
		factoryKeys.all,
	],
	"run.part": () => [],
	// The handoff's commit also changed the run, which `run.changed` covers. A factory's ledger lists each handoff.
	"run.handoff": () => [factoryKeys.all],
	"chat.changed": (event) => [
		chatKeys.list,
		chatKeys.detail(event.chatId),
		permissionKeys.decisions,
	],
	"chat.part": () => [],
	"board.changed": (event) => [
		boardKeys.list,
		boardKeys.detail(event.boardId),
		factoryKeys.all,
	],
	// A task shows on every board that links its project, and on its factory.
	"tasks.synced": () => [boardKeys.all, taskKeys.all, factoryKeys.all],
	"task.assigned": (event) => [
		boardKeys.all,
		taskKeys.detail(event.taskId),
		factoryKeys.all,
	],
	"factory.changed": () => [factoryKeys.all],
	"pull_request.changed": () => [factoryKeys.all],
	// A level or a rule also changes what a waiting request's card says, and which agents a factory warns about.
	"permissions.changed": (event) => [
		permissionKeys.subject(event.subject),
		permissionKeys.decisions,
		factoryKeys.all,
	],
	"permission.request.changed": () => [
		permissionKeys.requests,
		permissionKeys.decisions,
	],
	"question.changed": () => [questionKeys.all],
};

function staleFor(event: StoredEvent): QueryKey[] {
	const stale = staleAfter[event.type] as (event: StoredEvent) => QueryKey[];
	return stale(event);
}

export function syncQueryCache(queryClient: QueryClient): () => void {
	return subscribeServerEvents({
		onStatus: invalidateAllOnReconnect(queryClient),
		onEvent: (event) => {
			if (event.type === "run.part") {
				let appended = false;
				queryClient.setQueryData<StoredTranscriptPart[]>(
					runKeys.parts(event.runId),
					(current) => {
						if (!current) return current;
						const id = event.partId ?? -event.seq;
						appended = true;
						if (current.some((entry) => entry.id === id)) return current;
						return [
							...current,
							{
								id,
								part: event.part,
								at: event.at,
								...(event.visit === undefined ? {} : { visit: event.visit }),
							},
						];
					},
				);
				if (!appended) rereadAfter(queryClient, runKeys.parts(event.runId));
				return;
			}
			if (event.type === "chat.part") {
				let appended = false;
				queryClient.setQueryData<ChatDetail>(
					chatKeys.detail(event.chatId),
					(current) => {
						if (!current) return current;
						const index = current.messages.findIndex(
							(message) => message.id === event.messageId,
						);
						if (index === -1) return current;
						appended = true;
						return {
							...current,
							messages: current.messages.map((message, i) =>
								i === index
									? { ...message, parts: [...message.parts, event.part] }
									: message,
							),
						};
					},
				);
				if (!appended) rereadAfter(queryClient, chatKeys.detail(event.chatId));
				return;
			}
			for (const queryKey of staleFor(event)) {
				void queryClient.invalidateQueries({ queryKey });
			}
		},
	});
}

/**
 * Reads the query again for a part that arrived before the query had data. A fetch in flight may have read before
 * the part was stored, and while a query has no data, an invalidate or a refetch only joins that fetch, so the
 * part would be lost. Cancelling it first makes the next read start after the part.
 */
function rereadAfter(queryClient: QueryClient, queryKey: QueryKey) {
	void queryClient
		.cancelQueries({ queryKey })
		.then(() => queryClient.refetchQueries({ queryKey }));
}

function invalidateAllOnReconnect(queryClient: QueryClient) {
	return (status: StreamStatus) => {
		if (status === "live") void queryClient.invalidateQueries();
	};
}
