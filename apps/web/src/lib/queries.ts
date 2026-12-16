import type {
	Chat,
	ChatId,
	ChatMessage,
	EventOf,
	MinionId,
	ProjectId,
	RunId,
	ServerEventType,
	StoredEvent,
	StoredTranscriptPart,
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
	minions: {
		list: ["minions", "list"] as const,
		detail: (id: MinionId) => ["minions", "detail", id] as const,
	},
};

export const chatKeys = {
	list: ["chats", "list"] as const,
	detail: (id: ChatId) => ["chats", "detail", id] as const,
};

export const runKeys = {
	list: ["runs", "list"] as const,
	detail: (id: RunId) => ["runs", "detail", id] as const,
	parts: (id: RunId) => ["runs", "parts", id] as const,
};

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
	minions: {
		list: () =>
			queryOptions({
				queryKey: agentKeys.minions.list,
				queryFn: async () => (await unwrap(client.api.minions.$get())).minions,
			}),
		detail: (id: MinionId) =>
			queryOptions({
				queryKey: agentKeys.minions.detail(id),
				queryFn: async () =>
					(
						await unwrap(
							client.api.minions[":minionId"].$get({
								param: { minionId: id },
							}),
						)
					).minion,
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

export const staleAfter: {
	[T in ServerEventType]: (event: EventOf<T>) => QueryKey[];
} = {
	"server.started": () => [],
	"project.changed": (event) => [
		projectKeys.list,
		projectKeys.detail(event.projectId),
		projectKeys.repoSources,
	],
	"companion.changed": () => [agentKeys.companion],
	"minion.changed": (event) => [
		agentKeys.minions.list,
		agentKeys.minions.detail(event.minionId),
	],
	"run.changed": (event) => [runKeys.list, runKeys.detail(event.runId)],
	"run.part": () => [],
	"chat.changed": (event) => [chatKeys.list, chatKeys.detail(event.chatId)],
	"chat.part": () => [],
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
						return [...current, { id, part: event.part, at: event.at }];
					},
				);
				if (!appended) {
					void queryClient.invalidateQueries({
						queryKey: runKeys.parts(event.runId),
					});
				}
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
				if (!appended) {
					void queryClient.invalidateQueries({
						queryKey: chatKeys.detail(event.chatId),
					});
				}
				return;
			}
			for (const queryKey of staleFor(event)) {
				void queryClient.invalidateQueries({ queryKey });
			}
		},
	});
}

function invalidateAllOnReconnect(queryClient: QueryClient) {
	return (status: StreamStatus) => {
		if (status === "live") void queryClient.invalidateQueries();
	};
}
