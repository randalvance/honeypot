import {
	Button,
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
	cn,
	Spinner,
} from "@primepaw/ui";
import {
	BellIcon,
	CheckCircle2Icon,
	ChevronRightIcon,
	CircleAlertIcon,
	CircleSlashIcon,
	CircleStopIcon,
	ClockIcon,
	type LucideIcon,
	MessageCircleQuestionMarkIcon,
	OctagonAlertIcon,
	ShieldCheckIcon,
	Undo2Icon,
} from "lucide-react";
import * as React from "react";

import type { InboxKind, RequestKind, RequestState } from "@/data/types";

export const inboxKinds: Record<
	InboxKind,
	{ label: string; icon: LucideIcon; className: string }
> = {
	question: {
		label: "Question",
		icon: MessageCircleQuestionMarkIcon,
		className: "text-info",
	},
	approval: {
		label: "Approval",
		icon: ShieldCheckIcon,
		className: "text-warning",
	},
	blocker: {
		label: "Blocker",
		icon: OctagonAlertIcon,
		className: "text-destructive",
	},
	update: {
		label: "Update",
		icon: BellIcon,
		className: "text-muted-foreground",
	},
};

/** The icon for a kind of Inbox item, in its status color. Decorative unless you pass `aria-label`. */
export function InboxKindIcon({
	kind,
	className,
	...props
}: { kind: InboxKind } & React.ComponentProps<"svg">) {
	const { icon: KindIcon, className: color } = inboxKinds[kind];
	const labelled = !!props["aria-label"];
	return (
		<KindIcon
			role={labelled ? "img" : undefined}
			aria-hidden={labelled ? undefined : true}
			className={cn("size-4 shrink-0", color, className)}
			{...props}
		/>
	);
}

/** Props every request card shares: where it is in its life, and how to move it on. */
export interface RequestLifecycleProps {
	/** Where the request is in its life. Defaults to `open`. */
	state?: RequestState;
	/** When you decided, already formatted: "2m ago". */
	decidedAt?: string;
	/** `undo`: milliseconds left before the decision is sent. Drives the countdown bar. */
	undoMs?: number;
	onUndo?: () => void;
	/** `failed`: why the decision didn't reach the agent. */
	sendError?: string;
	/** `failed`: send the same decision again. */
	onRetrySend?: () => void;
	/** `failed`: go back to the open card with the decision kept, to change it. */
	onEdit?: () => void;
	/** `withdrawn`: why the request no longer matters. */
	withdrawnReason?: string;
}

const stateLabels: Record<RequestState, string | null> = {
	open: null,
	undo: "Not sent yet",
	sending: "Sending",
	failed: "Not sent",
	answered: "Done",
	withdrawn: "Withdrawn",
};

export interface RequestCardProps
	extends Omit<React.ComponentProps<"section">, "title"> {
	kind: RequestKind;
	/** The ask in one line: "Restore the dropped index on orders?" */
	title: React.ReactNode;
	state?: RequestState;
	/** Render the title as a heading of this level. Without it the title is a paragraph, which suits a card inside a message. */
	headingLevel?: 2 | 3 | 4;
}

/**
 * The shell every request shares: kind, the ask, then whatever the kind needs.
 * `QuestionCard`, `ApprovalCard` and `BlockerCard` are built on it. Use it directly
 * to wrap something else an agent is waiting on, such as a `Tool` with `ToolApproval`.
 */
export function RequestCard({
	kind,
	title,
	state = "open",
	headingLevel,
	className,
	children,
	onKeyDown,
	...props
}: RequestCardProps) {
	const titleId = React.useId();
	const Title = headingLevel ? (`h${headingLevel}` as const) : "p";
	const stateLabel = stateLabels[state];
	return (
		<section
			data-slot="request-card"
			data-kind={kind}
			data-state={state}
			aria-labelledby={titleId}
			className={cn(
				"not-prose w-full rounded-xl border bg-card text-card-foreground shadow-xs",
				className,
			)}
			onKeyDown={(e) => {
				onKeyDown?.(e);
				// ⌘↵ sends, approves or retries from anywhere inside the card.
				if (
					!e.defaultPrevented &&
					(e.metaKey || e.ctrlKey) &&
					e.key === "Enter"
				) {
					const primary = e.currentTarget.querySelector<HTMLButtonElement>(
						'[data-slot="request-primary"]:not(:disabled)',
					);
					if (primary) {
						e.preventDefault();
						primary.click();
					}
				}
			}}
			{...props}
		>
			<header className="flex items-start gap-2.5 px-4 pt-3.5 pb-3">
				<InboxKindIcon kind={kind} className="mt-0.5" />
				<div className="min-w-0 flex-1 space-y-0.5">
					<p className="text-xs font-medium text-muted-foreground">
						{inboxKinds[kind].label}
						{stateLabel && <span> · {stateLabel}</span>}
					</p>
					<Title
						id={titleId}
						className="text-sm leading-snug font-medium text-pretty"
					>
						{title}
					</Title>
				</div>
			</header>
			{children}
		</section>
	);
}

/** The padded body of a request card. */
export function RequestBody({
	className,
	...props
}: React.ComponentProps<"div">) {
	return (
		<div
			data-slot="request-body"
			className={cn("space-y-3 px-4 pb-4 text-sm", className)}
			{...props}
		/>
	);
}

/** The action row at the foot of an open request. Put `RequestStop` first and the primary action last. */
export function RequestActions({
	className,
	...props
}: React.ComponentProps<"footer">) {
	return (
		<footer
			data-slot="request-actions"
			className={cn(
				"flex flex-wrap items-center gap-2 border-t px-4 py-3",
				className,
			)}
			{...props}
		/>
	);
}

/** The button that ends the task. It sits apart from the actions that move the task on. */
export function RequestStop({
	className,
	children = "Stop task",
	...props
}: React.ComponentProps<typeof Button>) {
	return (
		<Button
			type="button"
			variant="ghost"
			size="sm"
			className={cn("mr-auto text-muted-foreground", className)}
			{...props}
		>
			<CircleStopIcon />
			{children}
		</Button>
	);
}

/** A thin bar that empties over the undo window. Decorative: the text next to it says the same. */
function UndoBar({ ms }: { ms: number }) {
	const [started, setStarted] = React.useState(false);
	React.useEffect(() => {
		const id = requestAnimationFrame(() => setStarted(true));
		return () => cancelAnimationFrame(id);
	}, []);
	return (
		<span
			aria-hidden
			className="block h-0.5 w-full overflow-hidden rounded-full bg-muted"
		>
			<span
				className="block h-full bg-primary transition-[width] ease-linear motion-reduce:transition-none"
				style={{
					width: started ? "0%" : "100%",
					transitionDuration: `${ms}ms`,
				}}
			/>
		</span>
	);
}

export interface RequestOutcomeProps extends RequestLifecycleProps {
	/** What you decided, in a few words: "You approved this". */
	summary: React.ReactNode;
	/** More about the decision: the answers you gave, the note you sent. */
	children?: React.ReactNode;
	className?: string;
}

/**
 * What a request shows once you have decided: the decision, and where it has got to.
 * Renders nothing while the request is `open`.
 */
export function RequestOutcome({
	state = "open",
	summary,
	children,
	decidedAt,
	undoMs = 5000,
	onUndo,
	sendError,
	onRetrySend,
	onEdit,
	withdrawnReason,
	className,
}: RequestOutcomeProps) {
	if (state === "open") return null;

	const withdrawn = state === "withdrawn";
	const failed = state === "failed";
	return (
		<div
			data-slot="request-outcome"
			data-state={state}
			className={cn("space-y-2.5 text-sm", className)}
		>
			<div className="flex items-start gap-2">
				{state === "undo" && (
					<ClockIcon
						aria-hidden
						className="mt-0.5 size-4 shrink-0 text-muted-foreground"
					/>
				)}
				{state === "sending" && (
					<Spinner
						aria-label="Sending"
						className="mt-0.5 shrink-0 text-muted-foreground"
					/>
				)}
				{failed && (
					<CircleAlertIcon
						aria-hidden
						className="mt-0.5 size-4 shrink-0 text-destructive"
					/>
				)}
				{state === "answered" && (
					<CheckCircle2Icon
						aria-hidden
						className="mt-0.5 size-4 shrink-0 text-success"
					/>
				)}
				{withdrawn && (
					<CircleSlashIcon
						aria-hidden
						className="mt-0.5 size-4 shrink-0 text-muted-foreground"
					/>
				)}
				<div className="min-w-0 flex-1 space-y-1">
					<p className="leading-snug">
						<span className="font-medium">
							{withdrawn ? "Withdrawn" : summary}
						</span>
						{state === "answered" && decidedAt && (
							<span className="text-muted-foreground"> · {decidedAt}</span>
						)}
						{state === "undo" && (
							<span className="text-muted-foreground"> · not sent yet</span>
						)}
						{state === "sending" && (
							<span className="text-muted-foreground"> · sending</span>
						)}
					</p>
					{withdrawn && withdrawnReason && (
						<p className="text-muted-foreground">{withdrawnReason}</p>
					)}
					{failed && (
						<p role="alert" className="text-destructive-foreground">
							{sendError ?? "This didn't reach the agent."} Your decision is
							kept.
						</p>
					)}
					{!withdrawn && children}
				</div>
				{state === "undo" && onUndo && (
					<Button type="button" variant="outline" size="sm" onClick={onUndo}>
						<Undo2Icon />
						Undo
					</Button>
				)}
			</div>
			{state === "undo" && <UndoBar ms={undoMs} />}
			{failed && (onRetrySend || onEdit) && (
				<div className="flex flex-wrap gap-2 pl-6">
					{onRetrySend && (
						<Button
							type="button"
							size="sm"
							data-slot="request-primary"
							onClick={onRetrySend}
						>
							Try again
						</Button>
					)}
					{onEdit && (
						<Button type="button" size="sm" variant="outline" onClick={onEdit}>
							Change it
						</Button>
					)}
				</div>
			)}
		</div>
	);
}

/**
 * The original ask, folded away once the request is decided. It keeps the record
 * compact and still lets you check what you agreed to.
 */
export function RequestRecap({
	label = "Show the request",
	children,
	className,
}: {
	label?: string;
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<Collapsible
			data-slot="request-recap"
			className={cn("group/recap", className)}
		>
			<CollapsibleTrigger className="flex items-center gap-1 rounded-sm text-xs font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
				<ChevronRightIcon
					aria-hidden
					className="size-3.5 transition-transform group-data-[state=open]/recap:rotate-90"
				/>
				{label}
			</CollapsibleTrigger>
			<CollapsibleContent className="space-y-3 pt-3">
				{children}
			</CollapsibleContent>
		</Collapsible>
	);
}
