import type {
	AgentId,
	BoardTask,
	ProjectSummary,
	TaskActivity,
	TaskId,
} from "@honeypot/server/api";
import {
	AgentAvatar,
	Badge,
	Button,
	FieldLabel,
	MessageResponse,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
	Sheet,
	SheetContent,
	SheetDescription,
	SheetHeader,
	SheetTitle,
	toast,
} from "@primepaw/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
	BotIcon,
	DownloadIcon,
	ExternalLinkIcon,
	RefreshCwIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import {
	ago,
	FromGithub,
	GithubMark,
	IssueLabels,
	ProjectChip,
	statusIcon,
	statusLabel,
	ticketRef,
	useNow,
} from "@/boards/parts";
import { client, unwrap } from "@/lib/api";
import { agentQueries, taskQueries } from "@/lib/queries";
import { FormError } from "@/projects/form-error";

const unassigned = "none";

export function useAssign() {
	return useMutation({
		mutationFn: ({
			taskId,
			agentId,
		}: {
			taskId: TaskId;
			agentId: AgentId | null;
		}) =>
			unwrap(
				client.api.tasks[":taskId"].agent.$put({
					param: { taskId },
					json: { agentId },
				}),
			),
		onSuccess: ({ task }) =>
			toast(
				task.agent
					? `Assigned ${ticketRef(task)} to ${task.agent.name}`
					: `${ticketRef(task)} is unassigned`,
				{
					description:
						"Recorded in Honeypot only, and the GitHub issue is unchanged. If the board's factory is on and the task is in ready, the factory starts a run for it.",
				},
			),
		onError: (error) => toast.error(error.message),
	});
}

/** Why the task is in its column on this board. */
export function columnReason(task: BoardTask): string {
	if (task.issue.state === "closed") return "The issue is closed on GitHub.";
	if (task.statusLabels.length > 0) {
		return `From the label ${task.statusLabels.map((label) => `"${label}"`).join(", ")}.`;
	}
	return "No label on the issue names a column on this board.";
}

export function TaskSheet({
	task,
	project,
	onClose,
}: {
	task?: BoardTask;
	project?: ProjectSummary;
	onClose: () => void;
}) {
	return (
		<Sheet open={!!task} onOpenChange={(open) => !open && onClose()}>
			<SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-lg">
				{task && <TaskBody task={task} project={project} />}
			</SheetContent>
		</Sheet>
	);
}

function TaskBody({
	task,
	project,
}: {
	task: BoardTask;
	project?: ProjectSummary;
}) {
	const detail = useQuery(taskQueries.detail(task.id));
	const agents = useQuery(agentQueries.agents.list());
	const assign = useAssign();
	const StatusIcon = statusIcon[task.status];
	return (
		<>
			<SheetHeader className="gap-2 border-b pr-12">
				<div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
					<code className="text-[11px]">{ticketRef(task)}</code>
					{task.synced && (
						<Badge variant="secondary" className="h-5 px-1.5 text-[11px]">
							{task.synced === "new"
								? "New in last sync"
								: "Changed in last sync"}
						</Badge>
					)}
					<IssueStateBadge state={task.issue.state} />
				</div>
				<SheetTitle className="text-base leading-snug">{task.title}</SheetTitle>
				<SheetDescription className="sr-only">
					Ticket {ticketRef(task)}, synced from a GitHub issue.
				</SheetDescription>
			</SheetHeader>

			<div className="space-y-6 p-4">
				<section aria-label="In Honeypot" className="space-y-3">
					<div className="flex items-center justify-between gap-2">
						<h3 className="text-sm font-semibold">In Honeypot</h3>
						<span className="text-xs text-muted-foreground">
							Not written back to GitHub
						</span>
					</div>
					<div className="grid grid-cols-[6rem_1fr] items-start gap-x-3 gap-y-3">
						<FieldLabel>Column</FieldLabel>
						<div className="space-y-1 text-sm">
							<span className="flex items-center gap-1.5 font-medium">
								<StatusIcon
									aria-hidden="true"
									className="size-4 text-muted-foreground"
								/>
								{statusLabel[task.status]}
							</span>
							<p className="text-xs text-muted-foreground">
								{columnReason(task)} To move it, change the issue's labels or
								close it on GitHub, then sync.
							</p>
						</div>
						<FieldLabel htmlFor="ticket-agent">Agent</FieldLabel>
						<div className="space-y-1">
							<Select
								value={task.agent?.id ?? unassigned}
								onValueChange={(value) =>
									assign.mutate({
										taskId: task.id,
										agentId: value === unassigned ? null : (value as AgentId),
									})
								}
							>
								<SelectTrigger
									id="ticket-agent"
									size="sm"
									className="w-56"
									aria-label="Honeypot agent"
								>
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									<SelectItem value={unassigned}>Unassigned</SelectItem>
									{agents.data?.map((agent) => (
										<SelectItem key={agent.id} value={agent.id}>
											{agent.name}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
							<p className="text-xs text-muted-foreground">
								A Honeypot agent, not the GitHub assignee. When the board's
								factory is on, it starts a run for an assigned task in ready.
							</p>
						</div>
					</div>
				</section>

				<section aria-label="From GitHub" className="space-y-3">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<h3 className="text-sm font-semibold">Issue</h3>
						<FromGithub />
					</div>
					<div className="grid grid-cols-[6rem_1fr] items-start gap-x-3 gap-y-3 text-sm">
						<FieldLabel>Repo</FieldLabel>
						<span className="flex flex-wrap items-center gap-2">
							<code className="text-xs">
								{task.issue.repo.owner}/{task.issue.repo.name}
							</code>
							<span className="text-muted-foreground">
								#{task.issue.number}
							</span>
						</span>
						<FieldLabel>Project</FieldLabel>
						<span>{project && <ProjectChip name={project.name} />}</span>
						<FieldLabel>GitHub assignees</FieldLabel>
						<span className="text-xs">
							{task.assignees.length > 0 ? (
								task.assignees.join(", ")
							) : (
								<span className="text-muted-foreground">None</span>
							)}
						</span>
						<FieldLabel>Labels</FieldLabel>
						{task.labels.length > 0 ? (
							<IssueLabels
								labels={task.labels}
								statusLabels={task.statusLabels}
							/>
						) : (
							<span className="text-xs text-muted-foreground">None</span>
						)}
					</div>
					<div className="rounded-lg border bg-muted/30 p-3 text-sm">
						{task.body.trim() === "" ? (
							<p className="text-xs text-muted-foreground">No description.</p>
						) : (
							<MessageResponse>{task.body}</MessageResponse>
						)}
					</div>
					<Button asChild variant="outline" size="sm">
						<a href={task.issue.url} target="_blank" rel="noreferrer">
							<GithubMark />
							Open issue on GitHub
							<ExternalLinkIcon />
						</a>
					</Button>
					<p className="text-xs text-muted-foreground">
						To change the title, description, labels or assignees, edit the
						issue on GitHub and sync.
					</p>
				</section>

				<section aria-label="Activity" className="space-y-3">
					<h3 className="text-sm font-semibold">Activity</h3>
					<FormError error={detail.error} />
					<ol className="space-y-2.5">
						{[...(detail.data?.activity ?? [])].reverse().map((entry) => (
							<ActivityRow key={entry.id} entry={entry} />
						))}
					</ol>
				</section>
			</div>
		</>
	);
}

export function IssueStateBadge({
	state,
}: {
	state: BoardTask["issue"]["state"];
}) {
	if (state === "open") return null;
	return (
		<Badge variant="outline" className="h-5 px-1.5 text-[11px] font-normal">
			{state === "closed" ? "Closed on GitHub" : "Not found on GitHub"}
		</Badge>
	);
}

const fieldName = {
	title: "title",
	body: "description",
	labels: "labels",
	assignees: "assignees",
} as const;

function ActivityRow({ entry }: { entry: TaskActivity }) {
	useNow();
	let icon: ReactNode = <RefreshCwIcon aria-hidden="true" className="size-3" />;
	let text: ReactNode;
	switch (entry.kind) {
		case "imported":
			icon = <DownloadIcon aria-hidden="true" className="size-3" />;
			text = "A sync brought this issue in from GitHub";
			break;
		case "updated":
			text = `A sync copied the new ${entry.fields.map((field) => fieldName[field]).join(", ")} from GitHub`;
			break;
		case "issue_state":
			text =
				entry.state === "closed"
					? "A sync saw the issue closed on GitHub"
					: entry.state === "open"
						? "A sync saw the issue open again on GitHub"
						: "A sync could no longer find the issue on GitHub";
			break;
		case "assigned":
			icon = <AgentAvatar name={entry.agent.name} size="sm" />;
			text = (
				<>
					You assigned this to <strong>{entry.agent.name}</strong>
				</>
			);
			break;
		case "unassigned":
			icon = <BotIcon aria-hidden="true" className="size-3" />;
			text = (
				<>
					You unassigned <strong>{entry.agent.name}</strong>
				</>
			);
			break;
	}
	return (
		<li className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
			<span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
				{icon}
			</span>
			<span className="min-w-0 flex-1">{text}</span>
			<time
				dateTime={entry.at}
				title={new Date(entry.at).toLocaleString()}
				className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums"
			>
				{ago(entry.at)}
			</time>
		</li>
	);
}
