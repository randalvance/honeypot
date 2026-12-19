import type { Board, BoardSummary, ProjectSummary } from "@honeypot/server/api";
import {
	Button,
	cn,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
	PageHeader,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
	Spinner,
	Toaster,
	toast,
} from "@primepaw/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
	AlertTriangleIcon,
	MoreHorizontalIcon,
	PencilIcon,
	PlusIcon,
	SquareKanbanIcon,
	Trash2Icon,
} from "lucide-react";
import { type ReactNode, useState } from "react";
import { Link, useNavigate } from "react-router";
import { BoardDialog } from "@/boards/board-dialog";
import {
	ago,
	failureTitle,
	GithubMark,
	nothingToSync,
	ProjectChip,
	statusLabel,
	taskStatuses,
	useNow,
} from "@/boards/parts";
import { client, unwrap } from "@/lib/api";
import { boardQueries, projectQueries } from "@/lib/queries";
import { FormError } from "@/projects/form-error";

/** Fills the shell's main area edge to edge, as the prototype's pages do. */
export function BoardFrame({ children }: { children: ReactNode }) {
	return (
		<div className="-m-6 flex h-[calc(100svh-3rem)] flex-col overflow-hidden">
			{children}
			<Toaster />
		</div>
	);
}

export function SyncStatus({
	board,
	projects,
	className,
}: {
	board: Board;
	projects: readonly ProjectSummary[];
	className?: string;
}) {
	useNow();
	const base = cn("inline-flex items-center gap-1.5 text-xs", className);
	if (board.sync.kind === "syncing") {
		return (
			<span className={cn(base, "text-muted-foreground")} role="status">
				<Spinner className="size-3" /> Syncing with GitHub…
			</span>
		);
	}
	if (board.sync.kind === "failed") {
		return (
			<span className={cn(base, "text-destructive-foreground")}>
				<AlertTriangleIcon aria-hidden="true" className="size-3.5" />
				Sync failed · {failureTitle[board.sync.failures[0].reason]}
			</span>
		);
	}
	if (
		nothingToSync(
			projects.filter((project) => board.projectIds.includes(project.id)),
		)
	) {
		return (
			<span className={cn(base, "text-muted-foreground")}>Nothing to sync</span>
		);
	}
	return (
		<span className={cn(base, "text-muted-foreground")}>
			<GithubMark className="size-3" />
			{board.lastSyncedAt ? (
				<time
					dateTime={board.lastSyncedAt}
					title={new Date(board.lastSyncedAt).toLocaleString()}
				>
					Synced {ago(board.lastSyncedAt)}
				</time>
			) : (
				"Not synced yet"
			)}
		</span>
	);
}

export function useDeleteBoard(onDeleted?: () => void) {
	return useMutation({
		mutationFn: async (board: Board) => {
			await unwrap(
				client.api.boards[":boardId"].$delete({ param: { boardId: board.id } }),
			);
			return board;
		},
		onSuccess: (board) => {
			toast(`Deleted ${board.name}`, {
				description: "Its tickets stay with their projects.",
			});
			onDeleted?.();
		},
		onError: (error) => toast.error(error.message),
	});
}

export function BoardsPage() {
	const navigate = useNavigate();
	const boards = useQuery(boardQueries.list());
	const projects = useQuery(projectQueries.list());
	const [projectId, setProjectId] = useState("all");
	const [creating, setCreating] = useState(false);
	const [editing, setEditing] = useState<Board>();
	const remove = useDeleteBoard();
	const all = boards.data ?? [];
	const shown = all.filter(
		(board) =>
			projectId === "all" ||
			board.projectIds.some((linked) => linked === projectId),
	);

	return (
		<BoardFrame>
			<PageHeader sidebarTrigger={false}>
				<SquareKanbanIcon
					aria-hidden="true"
					className="size-4 text-muted-foreground"
				/>
				<h1 className="text-sm font-medium">Boards</h1>
				{boards.data && (
					<span className="text-xs text-muted-foreground tabular-nums">
						{all.length}
					</span>
				)}
				<div className="ml-auto flex items-center gap-2">
					<Select value={projectId} onValueChange={setProjectId}>
						<SelectTrigger size="sm" aria-label="Filter boards by project">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="all">All projects</SelectItem>
							{projects.data?.map((project) => (
								<SelectItem key={project.id} value={project.id}>
									{project.name}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<Button size="sm" onClick={() => setCreating(true)}>
						<PlusIcon /> New board
					</Button>
				</div>
			</PageHeader>

			<div className="min-h-0 flex-1 overflow-y-auto">
				<div className="px-4 pt-2">
					<FormError error={boards.error ?? projects.error} />
				</div>
				{boards.data && shown.length === 0 ? (
					<Empty className="h-full">
						<EmptyHeader>
							<EmptyMedia variant="icon">
								<SquareKanbanIcon />
							</EmptyMedia>
							<EmptyTitle>
								{all.length === 0
									? "No boards yet"
									: "No board is linked to this project"}
							</EmptyTitle>
							<EmptyDescription>
								A board shows the GitHub issues of one or more projects as
								tickets, one column per status.
							</EmptyDescription>
						</EmptyHeader>
						<EmptyContent>
							<Button onClick={() => setCreating(true)}>
								<PlusIcon /> New board
							</Button>
						</EmptyContent>
					</Empty>
				) : (
					<ul
						aria-label="Boards"
						className="mx-auto grid w-full max-w-5xl gap-3 p-4 sm:grid-cols-2"
					>
						{shown.map((board) => (
							<BoardListItem
								key={board.id}
								board={board}
								projects={projects.data ?? []}
								onEdit={() => setEditing(board)}
								onDelete={() => remove.mutate(board)}
							/>
						))}
					</ul>
				)}
			</div>

			{creating && (
				<BoardDialog
					onClose={() => setCreating(false)}
					onSaved={(board) => navigate(board.id)}
				/>
			)}
			{editing && (
				<BoardDialog board={editing} onClose={() => setEditing(undefined)} />
			)}
		</BoardFrame>
	);
}

function BoardListItem({
	board,
	projects,
	onEdit,
	onDelete,
}: {
	board: BoardSummary;
	projects: readonly ProjectSummary[];
	onEdit: () => void;
	onDelete: () => void;
}) {
	const linked = projects.filter((project) =>
		board.projectIds.includes(project.id),
	);
	return (
		<li className="relative flex flex-col gap-3 rounded-xl border bg-card p-4 transition hover:border-ring/50">
			<div className="flex items-start gap-3">
				<div className="min-w-0 flex-1">
					<h2 className="truncate text-sm font-semibold">
						<Link
							to={board.id}
							className="outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
						>
							{board.name}
						</Link>
					</h2>
					<SyncStatus board={board} projects={projects} />
				</div>
				<DropdownMenu>
					<DropdownMenuTrigger asChild>
						<Button
							variant="ghost"
							size="icon-sm"
							className="relative z-10"
							aria-label={`Actions for ${board.name}`}
						>
							<MoreHorizontalIcon />
						</Button>
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end">
						<DropdownMenuItem onClick={onEdit}>
							<PencilIcon /> Edit board
						</DropdownMenuItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem variant="destructive" onClick={onDelete}>
							<Trash2Icon /> Delete
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
			<ul aria-label="Linked projects" className="flex flex-wrap gap-1.5">
				{linked.map((project) => (
					<li key={project.id}>
						<ProjectChip name={project.name} />
					</li>
				))}
			</ul>
			<dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
				{taskStatuses.map((status) => (
					<div key={status} className="flex gap-1">
						<dt>{statusLabel[status]}</dt>
						<dd className="font-medium text-foreground">
							{board.counts[status]}
						</dd>
					</div>
				))}
			</dl>
		</li>
	);
}
