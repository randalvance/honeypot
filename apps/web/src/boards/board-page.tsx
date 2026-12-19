import type {
	AgentId,
	AgentSummary,
	Board,
	BoardId,
	BoardTask,
	ProjectSummary,
	SyncResult,
	TaskId,
} from "@honeypot/server/api";
import {
	AgentAvatar,
	Badge,
	Button,
	cn,
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
	Input,
	KanbanCard,
	KanbanColumn,
	PageHeader,
	Skeleton,
	TooltipProvider,
	toast,
} from "@primepaw/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
	AlertTriangleIcon,
	BotIcon,
	ChevronDownIcon,
	ChevronRightIcon,
	FolderIcon,
	InfoIcon,
	MoreHorizontalIcon,
	PencilIcon,
	RefreshCwIcon,
	SearchIcon,
	TagIcon,
	Trash2Icon,
	UserIcon,
	XIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { BoardDialog } from "@/boards/board-dialog";
import { BoardFrame, SyncStatus, useDeleteBoard } from "@/boards/boards-page";
import {
	ago,
	columnRule,
	failureBody,
	failureTitle,
	GithubMark,
	IssueLabels,
	localIssueRepos,
	nothingToSync,
	ProjectChip,
	statusIcon,
	statusLabel,
	taskStatuses,
	ticketRef,
	unsyncedFolders,
	useNow,
} from "@/boards/parts";
import { IssueStateBadge, TaskSheet, useAssign } from "@/boards/task-sheet";
import { client, unwrap } from "@/lib/api";
import { agentQueries, boardQueries, projectQueries } from "@/lib/queries";
import { FormError } from "@/projects/form-error";

export function BoardPage() {
	const params = useParams();
	const boardId = params.boardId as BoardId;
	const detail = useQuery(boardQueries.detail(boardId));
	const projects = useQuery(projectQueries.list());
	if (detail.error || projects.error) {
		return (
			<div className="flex flex-col gap-3">
				<FormError error={detail.error ?? projects.error} />
				<Link to="/boards" className="text-sm underline">
					Back to boards
				</Link>
			</div>
		);
	}
	if (!detail.data || !projects.data) {
		return <p className="text-muted-foreground">Loading…</p>;
	}
	return (
		<TooltipProvider>
			<BoardView
				key={boardId}
				board={detail.data.board}
				tasks={detail.data.tasks}
				projects={projects.data}
				taskId={params.taskId as TaskId | undefined}
			/>
		</TooltipProvider>
	);
}

function useSync(board: Board) {
	return useMutation({
		mutationFn: (): Promise<SyncResult> =>
			unwrap(
				client.api.boards[":boardId"].sync.$post({
					param: { boardId: board.id },
				}),
			),
		onSuccess: (result) => {
			if (result.board.sync.kind === "failed") {
				toast.error(`Could not sync all of ${board.name}`, {
					description: failureTitle[result.board.sync.failures[0].reason],
				});
				return;
			}
			const parts = [
				result.added > 0 && `${result.added} new`,
				result.updated > 0 && `${result.updated} changed`,
			].filter(Boolean);
			toast(
				parts.length > 0
					? `Synced ${board.name}: ${parts.join(", ")}`
					: `${board.name} is already up to date`,
			);
		},
		onError: (error) =>
			toast.error(`Could not sync ${board.name}`, {
				description: error.message,
			}),
	});
}

interface Filters {
	query: string;
	projectId: string;
	labels: string[];
	/** A GitHub login, `none` for no assignee, or `any`. */
	assignee: string;
	/** An agent id, `none` for unassigned, or `any`. */
	agent: string;
}
const noFilters: Filters = {
	query: "",
	projectId: "all",
	labels: [],
	assignee: "any",
	agent: "any",
};

function BoardView({
	board,
	tasks,
	projects,
	taskId,
}: {
	board: Board;
	tasks: BoardTask[];
	projects: ProjectSummary[];
	taskId?: TaskId;
}) {
	const navigate = useNavigate();
	const sync = useSync(board);
	const remove = useDeleteBoard(() => navigate("/boards", { replace: true }));
	const [filters, setFilters] = useState(noFilters);
	const [editing, setEditing] = useState(false);
	const [noteOpen, setNoteOpen] = useState(true);

	const linked = projects.filter((project) =>
		board.projectIds.includes(project.id),
	);
	const unsynced = unsyncedFolders(linked);
	const canSync = !nothingToSync(linked);
	const syncing = board.sync.kind === "syncing" || sync.isPending;
	const open = tasks.find((task) => task.id === taskId);
	const unmapped =
		tasks.some((task) => task.issue.state !== "closed") &&
		tasks.every((task) => task.statusLabels.length === 0);

	const shown = useMemo(() => {
		const query = filters.query.trim().toLowerCase();
		return tasks.filter(
			(task) =>
				(filters.projectId === "all" || task.projectId === filters.projectId) &&
				(filters.assignee === "any" ||
					(filters.assignee === "none"
						? task.assignees.length === 0
						: task.assignees.includes(filters.assignee))) &&
				(filters.agent === "any" ||
					(filters.agent === "none"
						? !task.agent
						: task.agent?.id === filters.agent)) &&
				filters.labels.every((label) => task.labels.includes(label)) &&
				(!query ||
					`${task.title} ${task.body} ${ticketRef(task)} ${task.issue.repo.owner}/${task.issue.repo.name}`
						.toLowerCase()
						.includes(query)),
		);
	}, [tasks, filters]);
	const filtered =
		filters.query.trim() !== "" ||
		filters.projectId !== "all" ||
		filters.labels.length > 0 ||
		filters.assignee !== "any" ||
		filters.agent !== "any";

	return (
		<BoardFrame>
			<PageHeader
				sidebarTrigger={false}
				className="h-auto min-h-12 flex-wrap gap-y-2 py-2"
			>
				<nav
					aria-label="Breadcrumb"
					className="flex min-w-0 items-center gap-1.5 text-sm"
				>
					<Link
						to="/boards"
						className="text-muted-foreground hover:text-foreground"
					>
						Boards
					</Link>
					<ChevronRightIcon
						aria-hidden="true"
						className="size-3.5 shrink-0 text-muted-foreground"
					/>
					<h1 className="truncate font-medium">{board.name}</h1>
				</nav>
				<ul aria-label="Linked projects" className="flex flex-wrap gap-1.5">
					{linked.map((project) => (
						<li key={project.id}>
							<ProjectChip
								name={project.name}
								syncsFrom={localIssueRepos(project)}
							/>
						</li>
					))}
				</ul>

				<div className="ml-auto flex flex-wrap items-center gap-2">
					<SyncStatus board={board} projects={projects} />
					<Button
						size="sm"
						variant="outline"
						disabled={syncing}
						onClick={() => sync.mutate()}
					>
						<RefreshCwIcon className={cn(syncing && "animate-spin")} />
						Sync now
					</Button>
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<Button variant="ghost" size="icon-sm" aria-label="Board actions">
								<MoreHorizontalIcon />
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							<DropdownMenuItem onClick={() => setEditing(true)}>
								<PencilIcon /> Edit board
							</DropdownMenuItem>
							<DropdownMenuSeparator />
							<DropdownMenuItem
								variant="destructive"
								onClick={() => remove.mutate(board)}
							>
								<Trash2Icon /> Delete board
							</DropdownMenuItem>
						</DropdownMenuContent>
					</DropdownMenu>
				</div>
			</PageHeader>

			{board.sync.kind === "failed" && (
				<div
					role="alert"
					className="flex flex-wrap items-start gap-x-3 gap-y-2 border-b bg-destructive/10 px-4 py-2 text-xs"
				>
					<AlertTriangleIcon
						aria-hidden="true"
						className="size-4 shrink-0 text-destructive-foreground"
					/>
					<div className="min-w-0 flex-1 space-y-1">
						{summarize(board.sync.failures).map((failure) => (
							<p key={`${failure.reason}-${failure.repo}`}>
								<span className="font-medium">
									{failureTitle[failure.reason]}.
								</span>{" "}
								{failureBody(failure)}
							</p>
						))}
						<p className="text-muted-foreground">
							{board.lastSyncedAt
								? `The repos that failed show their tickets as of the sync ${ago(board.lastSyncedAt)} or earlier.`
								: "The repos that failed have no tickets yet."}
						</p>
					</div>
					<Button
						size="xs"
						variant="outline"
						disabled={syncing}
						onClick={() => sync.mutate()}
					>
						Sync again
					</Button>
				</div>
			)}
			{unsynced.length > 0 && (
				<div
					role="note"
					aria-label="Local repos with no issues to sync"
					className="flex items-start gap-2 border-b bg-warning/10 px-4 py-2 text-xs"
				>
					<FolderIcon
						aria-hidden="true"
						className="size-4 shrink-0 text-warning-foreground"
					/>
					<div className="min-w-0 space-y-1">
						{unsynced.map(({ project, repo, problem }) => (
							<p key={`${project.id}-${repo.path}`}>
								<span className="font-medium">{project.name}</span> has no
								issues to sync from its local repo{" "}
								<code className="break-all">{repo.path}</code>. {problem}
							</p>
						))}
					</div>
				</div>
			)}
			{unmapped && (
				<div
					role="note"
					aria-label="No status label matches"
					className="flex flex-wrap items-center gap-2 border-b bg-warning/10 px-4 py-2 text-xs"
				>
					<TagIcon
						aria-hidden="true"
						className="size-4 shrink-0 text-warning-foreground"
					/>
					<p className="min-w-0 flex-1">
						Every open ticket is in Backlog, because no issue has a label that
						names a column on this board. Pick the labels your repos use, or add
						those labels to issues on GitHub and sync.
					</p>
					<Button size="xs" variant="outline" onClick={() => setEditing(true)}>
						Set status labels
					</Button>
				</div>
			)}
			{noteOpen && tasks.length > 0 && (
				<div
					role="note"
					aria-label="Where columns come from"
					className="flex items-center gap-2 border-b bg-muted/40 px-4 py-2 text-xs text-muted-foreground"
				>
					<InfoIcon aria-hidden="true" className="size-4 shrink-0" />
					<p className="min-w-0 flex-1">
						Columns come from GitHub. A closed issue is in Done, and an open
						issue is in the column its labels name. To move a ticket, change its
						labels or close it on GitHub, then sync. Assigning an agent stays in
						Honeypot.
					</p>
					<Button
						variant="ghost"
						size="icon-xs"
						onClick={() => setNoteOpen(false)}
						aria-label="Dismiss note"
					>
						<XIcon />
					</Button>
				</div>
			)}

			{tasks.length > 0 && (
				<FilterBar
					filters={filters}
					onChange={setFilters}
					linked={linked}
					tasks={tasks}
					shown={shown.length}
					filtered={filtered}
				/>
			)}

			<div className="flex min-h-0 flex-1 flex-col">
				{tasks.length === 0 ? (
					<BoardEmpty
						board={board}
						syncing={syncing}
						canSync={canSync}
						onSync={() => sync.mutate()}
						onEdit={() => setEditing(true)}
					/>
				) : (
					<Columns
						board={board}
						tasks={shown}
						filtered={filtered}
						onOpen={(task) => navigate(`/boards/${board.id}/tasks/${task.id}`)}
					/>
				)}
			</div>

			<TaskSheet
				task={open}
				project={projects.find((project) => project.id === open?.projectId)}
				onClose={() => navigate(`/boards/${board.id}`)}
			/>
			{editing && (
				<BoardDialog board={board} onClose={() => setEditing(false)} />
			)}
		</BoardFrame>
	);
}

/** An expired sign-in or a spent rate limit fails every repo for one reason, so it is said once. */
function summarize(
	failures: Extract<Board["sync"], { kind: "failed" }>["failures"],
) {
	const [first] = failures;
	return first.reason === "auth_expired" || first.reason === "rate_limited"
		? [first]
		: failures;
}

function BoardEmpty({
	board,
	syncing,
	canSync,
	onSync,
	onEdit,
}: {
	board: Board;
	syncing: boolean;
	/** Whether a sync may find a GitHub repo to read. */
	canSync: boolean;
	onSync: () => void;
	onEdit: () => void;
}) {
	if (syncing) {
		return (
			<div
				className="flex min-h-0 flex-1 gap-3 overflow-hidden p-3"
				role="status"
				aria-busy="true"
				aria-label="Syncing with GitHub"
			>
				{taskStatuses.map((status, i) => (
					<div
						key={status}
						className="flex w-72 shrink-0 flex-col gap-2 rounded-xl border bg-muted/40 p-3"
					>
						<Skeleton className="h-5 w-24" />
						{Array.from({ length: 3 - (i % 3) }, (_, n) => (
							<Skeleton key={n} className="h-20 w-full rounded-lg" />
						))}
					</div>
				))}
			</div>
		);
	}
	const failed = board.sync.kind === "failed";
	const title = !canSync
		? "Nothing to sync"
		: failed
			? "Nothing synced yet"
			: board.lastSyncedAt
				? "No open issues"
				: "No tickets yet";
	const description = !canSync
		? "No linked project has a GitHub repo, or a local repo whose origin remote is one. The note above says what to do. Sync reads each local repo's origin remote again."
		: failed
			? "The first sync failed. Fix the problem above and sync again."
			: board.lastSyncedAt
				? "The linked projects' GitHub repos have no open issues."
				: "Sync to bring in the open GitHub issues of the linked projects. An issue lands in the column its labels name, or in Backlog.";
	return (
		<Empty className="min-h-0 flex-1">
			<EmptyHeader>
				<EmptyMedia variant="icon">
					{canSync ? <GithubMark className="size-5" /> : <FolderIcon />}
				</EmptyMedia>
				<EmptyTitle>{title}</EmptyTitle>
				<EmptyDescription>{description}</EmptyDescription>
			</EmptyHeader>
			<EmptyContent>
				{!failed ? (
					<Button onClick={onSync}>
						<RefreshCwIcon /> Sync now
					</Button>
				) : (
					<Button variant="outline" onClick={onEdit}>
						<PencilIcon /> Edit board
					</Button>
				)}
			</EmptyContent>
		</Empty>
	);
}

function FilterBar({
	filters,
	onChange,
	linked,
	tasks,
	shown,
	filtered,
}: {
	filters: Filters;
	onChange: (filters: Filters) => void;
	linked: ProjectSummary[];
	tasks: BoardTask[];
	shown: number;
	filtered: boolean;
}) {
	const labels = [...new Set(tasks.flatMap((task) => task.labels))].sort();
	const assignees = [
		...new Set(tasks.flatMap((task) => task.assignees)),
	].sort();
	const agents = [
		...new Map(
			tasks.flatMap((task) =>
				task.agent ? [[task.agent.id, task.agent]] : [],
			),
		).values(),
	].sort((a, b) => a.name.localeCompare(b.name));
	const patch = (change: Partial<Filters>) =>
		onChange({ ...filters, ...change });
	const agentName = agents.find((agent) => agent.id === filters.agent)?.name;

	return (
		<div className="flex flex-wrap items-center gap-2 border-b px-3 py-2">
			<div className="relative w-full sm:w-56">
				<SearchIcon
					aria-hidden="true"
					className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
				/>
				<Input
					type="search"
					value={filters.query}
					onChange={(event) => patch({ query: event.target.value })}
					placeholder="Search tickets"
					aria-label="Search tickets"
					className="h-7 pl-7 text-xs"
				/>
			</div>

			{linked.length > 1 && (
				<fieldset className="flex items-center gap-1">
					<legend className="sr-only">Filter by project</legend>
					{[{ id: "all", name: "All projects" }, ...linked].map((project) => (
						<Button
							key={project.id}
							size="xs"
							variant={filters.projectId === project.id ? "secondary" : "ghost"}
							aria-pressed={filters.projectId === project.id}
							onClick={() => patch({ projectId: project.id })}
						>
							{project.name}
						</Button>
					))}
				</fieldset>
			)}

			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button size="xs" variant="outline">
						Label
						{filters.labels.length > 0 && (
							<Badge
								variant="secondary"
								className="h-4 px-1 text-[10px] tabular-nums"
							>
								{filters.labels.length}
							</Badge>
						)}
						<ChevronDownIcon />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="max-h-72">
					<DropdownMenuLabel>Has every label</DropdownMenuLabel>
					{labels.map((label) => (
						<DropdownMenuCheckboxItem
							key={label}
							checked={filters.labels.includes(label)}
							onSelect={(event) => event.preventDefault()}
							onCheckedChange={(on) =>
								patch({
									labels: on
										? [...filters.labels, label]
										: filters.labels.filter((x) => x !== label),
								})
							}
						>
							{label}
						</DropdownMenuCheckboxItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>

			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button size="xs" variant="outline">
						<UserIcon />
						{filters.assignee === "any"
							? "GitHub assignee"
							: filters.assignee === "none"
								? "No GitHub assignee"
								: filters.assignee}
						<ChevronDownIcon />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start">
					<DropdownMenuRadioGroup
						value={filters.assignee}
						onValueChange={(assignee) => patch({ assignee })}
					>
						<DropdownMenuRadioItem value="any">Anyone</DropdownMenuRadioItem>
						<DropdownMenuRadioItem value="none">
							No GitHub assignee
						</DropdownMenuRadioItem>
						<DropdownMenuSeparator />
						{assignees.map((login) => (
							<DropdownMenuRadioItem key={login} value={login}>
								{login}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuContent>
			</DropdownMenu>

			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button size="xs" variant="outline">
						<BotIcon />
						{filters.agent === "any"
							? "Agent"
							: filters.agent === "none"
								? "No agent"
								: (agentName ?? "Agent")}
						<ChevronDownIcon />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start">
					<DropdownMenuRadioGroup
						value={filters.agent}
						onValueChange={(agent) => patch({ agent })}
					>
						<DropdownMenuRadioItem value="any">Any agent</DropdownMenuRadioItem>
						<DropdownMenuRadioItem value="none">No agent</DropdownMenuRadioItem>
						<DropdownMenuSeparator />
						{agents.map((agent) => (
							<DropdownMenuRadioItem key={agent.id} value={agent.id}>
								{agent.name}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</DropdownMenuContent>
			</DropdownMenu>

			{filtered && (
				<Button size="xs" variant="ghost" onClick={() => onChange(noFilters)}>
					<XIcon /> Clear
				</Button>
			)}
			<span
				className="ml-auto text-xs text-muted-foreground tabular-nums"
				role="status"
			>
				{filtered
					? `${shown} of ${tasks.length} tickets`
					: `${tasks.length} tickets`}
			</span>
		</div>
	);
}

function Columns({
	board,
	tasks,
	filtered,
	onOpen,
}: {
	board: Board;
	tasks: BoardTask[];
	filtered: boolean;
	onOpen: (task: BoardTask) => void;
}) {
	const agents = useQuery(agentQueries.agents.list());
	return (
		<div className="min-h-0 min-w-0 flex-1 overflow-x-auto">
			<div className="flex h-full min-w-max gap-3 p-3">
				{taskStatuses.map((status) => {
					const cards = tasks.filter((task) => task.status === status);
					return (
						<KanbanColumn
							key={status}
							title={statusLabel[status]}
							icon={statusIcon[status]}
							hint={columnRule(status, board.statusLabels)}
							count={cards.length}
							emptyText={filtered ? "No matching tickets" : "No tickets"}
						>
							{cards.map((task) => (
								<div key={task.id} className="relative">
									<TicketCard
										task={task}
										agents={agents.data ?? []}
										onOpen={() => onOpen(task)}
									/>
								</div>
							))}
						</KanbanColumn>
					);
				})}
			</div>
		</div>
	);
}

const unassigned = "none";

function TicketCard({
	task,
	agents,
	onOpen,
}: {
	task: BoardTask;
	agents: readonly AgentSummary[];
	onOpen: () => void;
}) {
	useNow();
	const assign = useAssign();
	return (
		<>
			<KanbanCard
				draggable={false}
				className="cursor-default active:cursor-default"
				title={
					<>
						<button
							type="button"
							onClick={onOpen}
							className="block rounded-sm pr-6 text-left outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
						>
							{task.title}
						</button>
						{(task.synced || task.issue.state !== "open") && (
							<span className="mt-1.5 flex flex-wrap gap-1">
								{task.synced && (
									<Badge className="h-5 px-1.5 text-[11px]">
										{task.synced === "new" ? "New" : "Updated"}
									</Badge>
								)}
								<IssueStateBadge state={task.issue.state} />
							</span>
						)}
						{task.labels.length > 0 && (
							<span className="mt-2 block">
								<IssueLabels
									labels={task.labels}
									statusLabels={task.statusLabels}
								/>
							</span>
						)}
						{task.agent && (
							<span className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
								<AgentAvatar name={task.agent.name} size="sm" />
								<span className="sr-only">Assigned to agent</span>
								{task.agent.name}
							</span>
						)}
					</>
				}
				ticket={ticketRef(task)}
				updated={ago(task.updatedAt).replace(" ago", "")}
				ready={task.status === "done"}
			/>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="ghost"
						size="icon-xs"
						className="absolute top-2 right-2 text-muted-foreground"
						aria-label={`Actions for ${ticketRef(task)}`}
					>
						<MoreHorizontalIcon />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end" className="w-56">
					<DropdownMenuLabel>Assign to agent</DropdownMenuLabel>
					<DropdownMenuRadioGroup
						value={task.agent?.id ?? unassigned}
						onValueChange={(value) =>
							assign.mutate({
								taskId: task.id,
								agentId: value === unassigned ? null : (value as AgentId),
							})
						}
					>
						<DropdownMenuRadioItem value={unassigned}>
							Unassigned
						</DropdownMenuRadioItem>
						{agents.map((agent) => (
							<DropdownMenuRadioItem key={agent.id} value={agent.id}>
								{agent.name}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
					{agents.length === 0 && (
						<p className="px-2 py-1 text-xs text-muted-foreground">
							There are no agents yet. Create one under Agents.
						</p>
					)}
					<DropdownMenuSeparator />
					<DropdownMenuItem onClick={onOpen}>Open ticket</DropdownMenuItem>
					<DropdownMenuItem asChild>
						<a href={task.issue.url} target="_blank" rel="noreferrer">
							Open issue on GitHub
						</a>
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</>
	);
}
