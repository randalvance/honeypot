import type {
	AgentId,
	Chat,
	ChatAgent,
	ChatId,
	ChatMessage,
	ChatStatus,
	PermissionRequest,
	ProjectId,
	Question,
	RepoKey,
} from "@honeypot/server/api";
import {
	Badge,
	Button,
	Conversation,
	ConversationContent,
	ConversationEmptyState,
	ConversationScrollButton,
	Label,
	Message,
	MessageContent,
	NativeSelect,
	NativeSelectOption,
	PromptInput,
	PromptInputBody,
	PromptInputFooter,
	PromptInputProvider,
	PromptInputSubmit,
	PromptInputTextarea,
	PromptInputTools,
	Shimmer,
} from "@primepaw/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import {
	Link,
	Navigate,
	NavLink,
	Outlet,
	useNavigate,
	useParams,
} from "react-router";
import { TranscriptParts } from "@/components/transcript-parts";
import { ApiRequestError, client, unwrap } from "@/lib/api";
import {
	agentQueries,
	chatKeys,
	chatQueries,
	permissionQueries,
	projectQueries,
	questionQueries,
} from "@/lib/queries";
import { useConflictNotice } from "@/permissions/conflict-notice";
import { RequestCard } from "@/permissions/request-card";
import { decisionNotes } from "@/permissions/words";
import { FormError } from "@/projects/form-error";
import { repoKey } from "@/projects/repos";
import { QuestionCard } from "@/questions/question-card";

const chatStatusLabel: Record<ChatStatus, string> = {
	idle: "Idle",
	running: "Running",
	waiting: "Waiting for you",
	failed: "Failed",
};

const chatStatusVariant: Record<
	ChatStatus,
	"default" | "secondary" | "destructive"
> = {
	idle: "secondary",
	running: "default",
	waiting: "default",
	failed: "destructive",
};

function agentLabel(agent: ChatAgent): string {
	return agent.kind === "companion" ? "Companion" : agent.name;
}

function userMessageText(message: ChatMessage): string {
	return message.parts
		.filter((part) => part.kind === "text")
		.map((part) => part.text)
		.join("\n");
}

export function ChatPage() {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const activeChatId = useParams().chatId as ChatId | undefined;
	const chats = useQuery(chatQueries.list());
	const removeChat = useMutation({
		mutationFn: (id: ChatId) =>
			unwrap(client.api.chats[":chatId"].$delete({ param: { chatId: id } })),
		onSuccess: (_data, id) => {
			queryClient.removeQueries({ queryKey: chatKeys.detail(id) });
			void queryClient.invalidateQueries({ queryKey: chatKeys.list });
			if (activeChatId === id) {
				void navigate("/chat");
			}
		},
	});

	return (
		<div className="flex h-[calc(100svh-6rem)] gap-6">
			<aside className="flex w-72 shrink-0 flex-col gap-4 border-r pr-4">
				<div className="flex items-center justify-between gap-2">
					<h1 className="font-heading text-2xl font-semibold">Chat</h1>
					<Button asChild size="sm">
						<Link to="/chat">New chat</Link>
					</Button>
				</div>
				<FormError error={chats.error ?? removeChat.error} />
				<div className="min-h-0 flex-1 overflow-y-auto">
					{chats.data?.length === 0 && (
						<p className="text-sm text-muted-foreground">No chats yet.</p>
					)}
					<ul aria-label="Chats" className="flex flex-col gap-1">
						{chats.data?.map((chat) => (
							<ChatListItem
								key={chat.id}
								chat={chat}
								deleting={
									removeChat.isPending && removeChat.variables === chat.id
								}
								onDelete={() => removeChat.mutate(chat.id)}
							/>
						))}
					</ul>
				</div>
			</aside>
			<div className="flex min-w-0 flex-1 flex-col">
				<Outlet />
			</div>
		</div>
	);
}

function ChatListItem({
	chat,
	deleting,
	onDelete,
}: {
	chat: Chat;
	deleting: boolean;
	onDelete: () => void;
}) {
	return (
		<li className="group flex items-start gap-1">
			<NavLink
				to={`/chat/${chat.id}`}
				className="flex min-w-0 flex-1 flex-col gap-1 rounded-md px-2.5 py-2 text-sm transition-colors hover:bg-muted/60 aria-[current=page]:bg-muted"
			>
				<span className="truncate font-medium">{chat.title}</span>
				<span className="flex items-center gap-1.5 text-xs text-muted-foreground">
					<span className="truncate">{agentLabel(chat.agent)}</span>
					{chat.status !== "idle" && (
						<Badge
							variant={chatStatusVariant[chat.status]}
							className="h-4 px-1.5 text-[10px]"
						>
							{chatStatusLabel[chat.status]}
						</Badge>
					)}
				</span>
			</NavLink>
			<Button
				type="button"
				variant="ghost"
				size="icon-sm"
				aria-label={`Delete ${chat.title}`}
				disabled={deleting}
				onClick={onDelete}
				className="mt-1 shrink-0 text-muted-foreground hover:text-destructive"
			>
				<span aria-hidden="true">×</span>
			</Button>
		</li>
	);
}

export function ChatNew() {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const agents = useQuery(agentQueries.agents.list());
	const projects = useQuery(projectQueries.list());
	const [agentValue, setAgentValue] = useState("companion");
	const [projectId, setProjectId] = useState("");
	const [repo, setRepo] = useState("");

	const selectedProject = projects.data?.find((p) => p.id === projectId);
	const repos = selectedProject?.repos ?? [];
	const selectedRepo = repos.some((r) => repoKey(r) === repo) ? repo : "";

	const createChat = useMutation({
		mutationFn: async (message: string) => {
			const agent =
				agentValue === "companion"
					? ({ kind: "companion" } as const)
					: ({ kind: "agent", agentId: agentValue as AgentId } as const);
			return await unwrap(
				client.api.chats.$post({
					json: {
						agent,
						...(projectId ? { projectId: projectId as ProjectId } : {}),
						...(projectId && selectedRepo
							? { repo: selectedRepo as RepoKey }
							: {}),
						message,
					},
				}),
			);
		},
		onSuccess: (detail) => {
			queryClient.setQueryData(chatKeys.detail(detail.chat.id), detail);
			void queryClient.invalidateQueries({ queryKey: chatKeys.list });
			void navigate(`/chat/${detail.chat.id}`);
		},
	});

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4">
			<div className="flex flex-wrap items-end gap-4 border-b pb-4">
				<div className="flex flex-col gap-1.5">
					<Label htmlFor="chat-agent">Agent</Label>
					<NativeSelect
						id="chat-agent"
						value={agentValue}
						onChange={(event) => setAgentValue(event.target.value)}
					>
						<NativeSelectOption value="companion">Companion</NativeSelectOption>
						{agents.data?.map((agent) => (
							<NativeSelectOption key={agent.id} value={agent.id}>
								{agent.name}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</div>
				<div className="flex flex-col gap-1.5">
					<Label htmlFor="chat-project">Project</Label>
					<NativeSelect
						id="chat-project"
						value={projectId}
						onChange={(event) => {
							setProjectId(event.target.value);
							setRepo("");
						}}
					>
						<NativeSelectOption value="">None</NativeSelectOption>
						{projects.data?.map((project) => (
							<NativeSelectOption key={project.id} value={project.id}>
								{project.name}
							</NativeSelectOption>
						))}
					</NativeSelect>
				</div>
				{selectedProject && (
					<div className="flex flex-col gap-1.5">
						<Label htmlFor="chat-repo">Repo</Label>
						<NativeSelect
							id="chat-repo"
							value={selectedRepo}
							onChange={(event) => setRepo(event.target.value)}
						>
							<NativeSelectOption value="">None</NativeSelectOption>
							{repos.map((item) => {
								const key = repoKey(item);
								return (
									<NativeSelectOption key={key} value={key}>
										{key}
									</NativeSelectOption>
								);
							})}
						</NativeSelect>
					</div>
				)}
			</div>
			<div className="min-h-0 flex-1">
				<ConversationEmptyState
					title="Start a chat"
					description="Messages run through the Claude Agent SDK with multi-turn session resume."
				/>
			</div>
			<div className="mx-auto flex w-full max-w-3xl flex-col gap-2">
				<FormError error={createChat.error} />
				<PromptInputProvider>
					<PromptInput
						onSubmit={async ({ text }) => {
							const message = text.trim();
							if (!message) return;
							await createChat.mutateAsync(message);
						}}
					>
						<PromptInputBody>
							<PromptInputTextarea placeholder="Message Claude…" />
						</PromptInputBody>
						<PromptInputFooter>
							<PromptInputTools />
							<PromptInputSubmit
								status={createChat.isPending ? "submitted" : "ready"}
								disabled={createChat.isPending}
							/>
						</PromptInputFooter>
					</PromptInput>
				</PromptInputProvider>
			</div>
		</div>
	);
}

export function ChatThread() {
	const chatId = useParams().chatId as ChatId | undefined;
	if (!chatId) return <Navigate to="/chat" replace />;
	return <ChatThreadView key={chatId} chatId={chatId} />;
}

function ChatThreadView({ chatId }: { chatId: ChatId }) {
	const queryClient = useQueryClient();
	const detail = useQuery(chatQueries.detail(chatId));
	const requests = useQuery(permissionQueries.ofChat(chatId));
	const questions = useQuery(questionQueries.ofChat(chatId));
	const { notice, onConflict } = useConflictNotice();
	const decisions = useQuery(
		permissionQueries.decisions({ chatId, limit: 200 }),
	);
	const sendMessage = useMutation({
		mutationFn: async (message: string) =>
			await unwrap(
				client.api.chats[":chatId"].messages.$post({
					param: { chatId },
					json: { message },
				}),
			),
		onSuccess: (updated) => {
			queryClient.setQueryData(chatKeys.detail(chatId), updated);
			void queryClient.invalidateQueries({ queryKey: chatKeys.list });
		},
	});
	const stopTurn = useMutation({
		mutationFn: async () =>
			await unwrap(
				client.api.chats[":chatId"].stop.$post({
					param: { chatId },
				}),
			),
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: chatKeys.detail(chatId) });
			void queryClient.invalidateQueries({ queryKey: chatKeys.list });
		},
	});

	if (detail.error instanceof ApiRequestError && detail.error.status === 404) {
		return <Navigate to="/chat" replace />;
	}
	if (detail.error) return <FormError error={detail.error} />;
	if (!detail.data) return <p className="text-muted-foreground">Loading…</p>;

	const { chat, messages } = detail.data;
	const isWaiting = chat.status === "waiting";
	const isRunning = chat.status === "running" || isWaiting;
	const waiting = (requests.data as PermissionRequest[] | undefined)?.find(
		(request) => request.state.kind === "waiting",
	);
	const question = (questions.data as Question[] | undefined)?.find(
		(entry) => entry.state.kind === "waiting",
	);
	const notes = decisionNotes(decisions.data ?? []);

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4">
			<header className="flex flex-col gap-2 border-b pb-3">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<h2 className="font-heading text-lg font-semibold">{chat.title}</h2>
					<div className="flex flex-wrap items-center gap-2">
						<Badge variant="outline">{agentLabel(chat.agent)}</Badge>
						{chat.repo && (
							<Badge variant="outline" className="font-mono">
								{repoKey(chat.repo)}
							</Badge>
						)}
						<Badge variant={chatStatusVariant[chat.status]}>
							{chatStatusLabel[chat.status]}
						</Badge>
					</div>
				</div>
				{chat.error && (
					<p role="alert" className="text-sm text-destructive">
						{chat.error}
					</p>
				)}
			</header>
			<Conversation className="min-h-0 flex-1">
				<ConversationContent className="mx-auto w-full max-w-3xl gap-6 px-2 py-4">
					{messages.map((message) => (
						<ChatMessageRow
							key={message.id}
							message={message}
							notes={notes}
							paused={isWaiting}
						/>
					))}
					{waiting && (
						<RequestCard
							key={waiting.id}
							request={waiting}
							shortcut
							onConflict={onConflict}
						/>
					)}
					{question && (
						<QuestionCard
							key={question.id}
							question={question}
							onConflict={onConflict}
						/>
					)}
				</ConversationContent>
				<ConversationScrollButton />
			</Conversation>
			<div className="mx-auto flex w-full max-w-3xl flex-col gap-2">
				{notice}
				<FormError error={sendMessage.error ?? stopTurn.error} />
				<PromptInputProvider>
					<PromptInput
						onSubmit={async ({ text }) => {
							if (isRunning || sendMessage.isPending) return;
							const message = text.trim();
							if (!message) return;
							await sendMessage.mutateAsync(message);
						}}
					>
						<PromptInputBody>
							<PromptInputTextarea
								placeholder={
									isWaiting
										? "Answer the request above to carry on…"
										: "Message Claude…"
								}
								disabled={isWaiting}
								onKeyDown={(event) => {
									if (
										(isRunning || sendMessage.isPending) &&
										event.key === "Enter" &&
										!event.shiftKey &&
										!event.nativeEvent.isComposing
									) {
										event.preventDefault();
									}
								}}
							/>
						</PromptInputBody>
						<PromptInputFooter>
							<PromptInputTools />
							<PromptInputSubmit
								status={
									isRunning
										? "streaming"
										: sendMessage.isPending
											? "submitted"
											: "ready"
								}
								onStop={isRunning ? () => stopTurn.mutate() : undefined}
								disabled={
									isRunning ? stopTurn.isPending : sendMessage.isPending
								}
							/>
						</PromptInputFooter>
					</PromptInput>
				</PromptInputProvider>
			</div>
		</div>
	);
}

function ChatMessageRow({
	message,
	notes,
	paused,
}: {
	message: ChatMessage;
	notes: ReadonlyMap<string, string>;
	/** The chat waits for an answer, so nothing is streaming. */
	paused: boolean;
}) {
	if (message.role === "user") {
		return (
			<Message from="user">
				<MessageContent className="whitespace-pre-wrap">
					{userMessageText(message)}
				</MessageContent>
			</Message>
		);
	}
	return (
		<Message from="assistant">
			<MessageContent className="w-full">
				{message.status === "streaming" && message.parts.length === 0 ? (
					<Shimmer className="text-sm">Thinking…</Shimmer>
				) : (
					<TranscriptParts
						parts={message.parts}
						streaming={message.status === "streaming" && !paused}
						notes={notes}
					/>
				)}
				{message.status === "stopped" && (
					<p className="text-xs text-muted-foreground">Stopped</p>
				)}
				{message.status === "error" && (
					<p className="text-xs text-destructive">Failed</p>
				)}
			</MessageContent>
		</Message>
	);
}
