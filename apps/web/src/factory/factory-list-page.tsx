import type {
	BoardId,
	BoardSummary,
	FactorySummary,
} from "@honeypot/server/api";
import {
	Button,
	cn,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuTrigger,
	Empty,
	EmptyContent,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
	PageHeader,
	Skeleton,
	Switch,
	toast,
} from "@primepaw/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
	ArrowRightIcon,
	CircleAlertIcon,
	FactoryIcon,
	KanbanSquareIcon,
	PlusIcon,
	ShieldQuestionIcon,
} from "lucide-react";
import { Link, useNavigate } from "react-router";
import { BoardFrame } from "@/boards/boards-page";
import { ticketRef } from "@/boards/parts";
import {
	FactoryStateBadge,
	slots,
	useSetFactory,
	useSetPaused,
} from "@/factory/parts";
import { client, unwrap } from "@/lib/api";
import { boardQueries, factoryQueries } from "@/lib/queries";
import { FormError } from "@/projects/form-error";

export function useNewFactory() {
	const navigate = useNavigate();
	return useMutation({
		mutationFn: (boardId: BoardId) =>
			unwrap(client.api.factories.$post({ json: { boardId } })),
		onSuccess: ({ factory }) => navigate(`/factory/${factory.id}/settings`),
		onError: (error) => toast.error(error.message),
	});
}

export function FactoryListPage() {
	const list = useQuery(factoryQueries.list());
	const boards = useQuery(boardQueries.list());
	const newFactory = useNewFactory();
	const factories = list.data?.factories ?? [];
	const free = (boards.data ?? []).filter(
		(board) => !factories.some((factory) => factory.board.id === board.id),
	);
	const limit = list.data?.limit;
	const running = factories.filter(
		(factory) => factory.state === "running" || factory.state === "at_limit",
	).length;
	const waiting = factories.reduce(
		(sum, factory) => sum + factory.counts.waiting,
		0,
	);
	const summary =
		factories.length === 0 || !limit
			? undefined
			: [
					`${factories.length} ${factories.length === 1 ? "factory" : "factories"}`,
					list.data?.paused ? "all paused" : `${running} running`,
					waiting > 0 && `${waiting} waiting on you`,
					`${limit.live} of ${limit.runLimit} runs across all factories`,
				]
					.filter(Boolean)
					.join(" · ");

	return (
		<BoardFrame>
			<PageHeader
				sidebarTrigger={false}
				className="h-auto min-h-12 flex-wrap gap-y-1 py-2"
			>
				<FactoryIcon
					aria-hidden="true"
					className="size-4 text-muted-foreground"
				/>
				<h1 className="text-sm font-medium">Factory</h1>
				{summary && <p className="text-xs text-muted-foreground">{summary}</p>}
				<div className="ml-auto flex items-center gap-2">
					<Button asChild variant="ghost" size="sm">
						<Link to="/runs">Runs started by hand</Link>
					</Button>
					<DropdownMenu>
						<DropdownMenuTrigger asChild>
							<Button size="sm" disabled={free.length === 0}>
								<PlusIcon /> New factory
							</Button>
						</DropdownMenuTrigger>
						<DropdownMenuContent align="end">
							<DropdownMenuLabel>A factory works one board</DropdownMenuLabel>
							{free.map((board) => (
								<DropdownMenuItem
									key={board.id}
									onSelect={() => newFactory.mutate(board.id)}
								>
									<KanbanSquareIcon /> {board.name}
								</DropdownMenuItem>
							))}
						</DropdownMenuContent>
					</DropdownMenu>
				</div>
			</PageHeader>

			<div className="min-h-0 flex-1 overflow-y-auto">
				<div className="px-4 pt-2">
					<FormError error={list.error ?? boards.error} />
				</div>
				{!list.data ? (
					<div className="mx-auto grid max-w-6xl gap-4 p-4 lg:grid-cols-2">
						<Skeleton className="h-48" />
						<Skeleton className="h-48" />
					</div>
				) : factories.length === 0 ? (
					<Empty className="mx-auto mt-[10vh] max-w-xl border border-dashed">
						<EmptyHeader>
							<EmptyMedia variant="icon">
								<FactoryIcon />
							</EmptyMedia>
							<EmptyTitle>No factories yet</EmptyTitle>
							<EmptyDescription>
								A factory starts a run by itself for each task on its board that
								you assigned to an agent and that sits in the ready column, a
								few at a time.
							</EmptyDescription>
						</EmptyHeader>
						<EmptyContent>
							{free.length === 0 ? (
								<p className="text-xs text-muted-foreground">
									Make a board first, on{" "}
									<Link to="/boards" className="text-link underline">
										Boards
									</Link>
									.
								</p>
							) : (
								<>
									<p className="text-xs text-muted-foreground">
										Start from a board:
									</p>
									<BoardChips
										boards={free}
										onPick={(id) => newFactory.mutate(id)}
										className="justify-center"
									/>
								</>
							)}
						</EmptyContent>
					</Empty>
				) : (
					<>
						<div className="mx-auto max-w-6xl px-4 pt-4">
							<PauseAll paused={list.data.paused} />
						</div>
						<ul
							aria-label="Factories"
							className="mx-auto grid max-w-6xl gap-4 p-4 lg:grid-cols-2"
						>
							{factories.map((factory) => (
								<li key={factory.id} className="min-w-0">
									<FactoryCard factory={factory} />
								</li>
							))}
							{free.length > 0 && (
								<li className="flex flex-col justify-center gap-3 rounded-xl border border-dashed p-5">
									<h2 className="flex items-center gap-2 text-sm font-medium">
										<PlusIcon className="size-4" /> New factory
									</h2>
									<p className="text-xs text-muted-foreground">
										A factory works one board. These boards have none yet:
									</p>
									<BoardChips
										boards={free}
										onPick={(id) => newFactory.mutate(id)}
									/>
								</li>
							)}
						</ul>
					</>
				)}
			</div>
		</BoardFrame>
	);
}

function PauseAll({ paused }: { paused: boolean }) {
	const setPaused = useSetPaused();
	return (
		<div className="flex items-center gap-3 rounded-xl border bg-card px-4 py-3">
			<Switch
				id="pause-all"
				checked={paused}
				disabled={setPaused.isPending}
				onCheckedChange={(next) => setPaused.mutate(next)}
			/>
			<div className="min-w-0 flex-1">
				<label htmlFor="pause-all" className="text-sm font-medium">
					Pause all factories
				</label>
				<p className="text-xs text-muted-foreground">
					Runs at work finish, nothing new starts, and every queue keeps its
					order.
				</p>
			</div>
			{paused && <FactoryStateBadge state="paused" />}
		</div>
	);
}

function BoardChips({
	boards,
	onPick,
	className,
}: {
	boards: readonly BoardSummary[];
	onPick: (id: BoardId) => void;
	className?: string;
}) {
	return (
		<div className={cn("flex flex-wrap gap-2", className)}>
			{boards.map((board) => (
				<Button
					key={board.id}
					variant="outline"
					size="sm"
					onClick={() => onPick(board.id)}
				>
					<KanbanSquareIcon /> {board.name}
				</Button>
			))}
		</div>
	);
}

function FactoryCard({ factory }: { factory: FactorySummary }) {
	const setFactory = useSetFactory(factory.id);
	const { counts, attention, state } = factory;
	const name = factory.board.name;
	const stats: [number, string, string?][] = [
		[counts.in_flight, "in flight"],
		[counts.waiting, "waiting on you", "text-warning-foreground"],
		[counts.blocked, "blocked", "text-destructive-foreground"],
		[counts.queued, "queued"],
		[counts.finished, "finished"],
	];
	const to = `/factory/${factory.id}`;

	return (
		<article
			aria-labelledby={`${factory.id}-name`}
			className={cn(
				"flex h-full flex-col rounded-xl border bg-card",
				state === "off" && "bg-card/50",
				counts.waiting > 0 && "border-l-2 border-l-warning",
				counts.waiting === 0 &&
					counts.blocked > 0 &&
					"border-l-2 border-l-destructive",
			)}
		>
			<header className="flex flex-wrap items-start gap-3 p-4 pb-3">
				<span
					className={cn(
						"flex size-8 shrink-0 items-center justify-center rounded-md bg-muted",
						state === "off" && "opacity-60",
					)}
				>
					<FactoryIcon className="size-4" />
				</span>
				<div className="min-w-0 flex-1">
					<h2 id={`${factory.id}-name`} className="text-sm font-medium">
						<Link to={to} className="hover:underline">
							{name}
						</Link>
					</h2>
					<p className="text-xs text-muted-foreground">
						Works the {name} board
					</p>
				</div>
				<span className="flex items-center gap-3">
					<FactoryStateBadge state={state} />
					<Switch
						checked={factory.on}
						disabled={setFactory.isPending}
						onCheckedChange={(on) => setFactory.mutate({ on })}
						aria-label={`${name} factory on`}
					/>
				</span>
			</header>

			<dl className="grid grid-cols-3 gap-2 px-4 sm:grid-cols-5">
				{stats.map(([value, label, tone]) => (
					<div key={label} className="flex flex-col-reverse">
						<dt className="text-xs text-muted-foreground">{label}</dt>
						<dd
							className={cn(
								"text-base font-medium tabular-nums",
								value > 0 && tone,
							)}
						>
							{value}
						</dd>
					</div>
				))}
			</dl>

			<div className="flex flex-1 flex-col justify-end gap-2 px-4 pt-3 pb-4">
				{attention?.state === "waiting" ? (
					<Link
						to={`${to}/tasks/${attention.task.id}`}
						className="flex items-center gap-2 rounded-md bg-warning/10 px-3 py-2 text-sm hover:bg-warning/15"
					>
						<ShieldQuestionIcon className="size-4 shrink-0 text-warning" />
						<span className="font-mono text-xs">
							{ticketRef(attention.task)}
						</span>
						<span className="min-w-0 flex-1 truncate">
							{attention.task.title} is waiting on you
						</span>
						<span className="flex items-center gap-1 text-xs font-medium">
							Open <ArrowRightIcon className="size-3" />
						</span>
					</Link>
				) : attention?.state === "blocked" &&
					attention.run.state.kind === "failed" ? (
					<Link
						to={`${to}/tasks/${attention.task.id}`}
						className="flex items-start gap-2 rounded-md bg-destructive/10 px-3 py-2 text-sm hover:bg-destructive/15"
					>
						<CircleAlertIcon className="mt-0.5 size-4 shrink-0 text-destructive-foreground" />
						<span className="min-w-0 flex-1">
							<span className="font-mono text-xs">
								{ticketRef(attention.task)}
							</span>{" "}
							{attention.task.title} is blocked
							<span className="block text-xs">
								{attention.run.state.message}
							</span>
						</span>
						<span className="flex items-center gap-1 text-xs font-medium">
							Open <ArrowRightIcon className="size-3" />
						</span>
					</Link>
				) : null}
				{state === "at_limit" && (
					<p className="text-xs text-muted-foreground">
						{counts.queued} queued{" "}
						{factory.live >= factory.runLimit
							? `wait for this factory's ${slots(factory.runLimit)}.`
							: "wait: all factories together are at their limit."}
					</p>
				)}
			</div>

			<footer className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t bg-muted/30 px-4 py-2 text-xs text-muted-foreground">
				<span>
					{factory.live} of {slots(factory.runLimit)} at work
				</span>
				<Link
					to={to}
					className="ml-auto flex items-center gap-1 text-link hover:underline"
				>
					Tasks <ArrowRightIcon className="size-3" />
				</Link>
			</footer>
		</article>
	);
}
