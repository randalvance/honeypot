import { AgentAvatar, cn } from "@primepaw/ui";
import type * as React from "react";

import { InboxKindIcon, inboxKinds } from "@/components/inbox/request-card";
import type { InboxKind } from "@/data/types";

export interface InboxRowProps
	extends Omit<React.ComponentProps<"a">, "title"> {
	kind: InboxKind;
	/** The ask or the outcome in one line, not the name of the thread it came from. */
	title: React.ReactNode;
	/** Where it came from: "Orders API · /api/orders latency regression". */
	source?: React.ReactNode;
	/** Relative time, already formatted. In "Needs you" it is how long the agent has been stopped. */
	time?: string;
	agent?: { name: string; color?: string; photo?: string };
	/** A short trailing note: "Blocking 4", "3 updates", "Approved". */
	note?: React.ReactNode;
	/** Not opened yet. Bold title and an `info` dot. */
	unread?: boolean;
	/** The row shown in the detail pane. */
	selected?: boolean;
	/** Your decision didn't reach the agent. */
	failed?: boolean;
}

/** One row in the Inbox list. It is a link: give it the item's `href`. */
export function InboxRow({
	kind,
	title,
	source,
	time,
	agent,
	note,
	unread,
	selected,
	failed,
	className,
	...props
}: InboxRowProps) {
	return (
		<a
			data-slot="inbox-row"
			data-kind={kind}
			aria-current={selected ? "true" : undefined}
			className={cn(
				"flex items-start gap-2.5 rounded-lg px-2.5 py-2 text-sm outline-none hover:bg-accent/60 focus-visible:ring-3 focus-visible:ring-ring/50",
				selected &&
					"bg-accent text-accent-foreground [--muted-foreground:var(--accent-foreground)]",
				className,
			)}
			{...props}
		>
			<InboxKindIcon
				kind={kind}
				className="mt-0.5"
				aria-label={inboxKinds[kind].label}
			/>
			<span className="min-w-0 flex-1 space-y-0.5">
				<span
					className={cn(
						"line-clamp-2 leading-snug text-pretty",
						(unread || kind !== "update") && "font-medium",
					)}
				>
					{title}
				</span>
				{source && (
					<span className="block truncate text-xs text-muted-foreground">
						{source}
					</span>
				)}
				{(note || failed) && (
					<span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
						{failed && (
							<span
								className={cn(
									"font-medium",
									!selected && "text-destructive-foreground",
								)}
							>
								Not sent
							</span>
						)}
						{note}
					</span>
				)}
			</span>
			<span className="flex shrink-0 flex-col items-end gap-1.5">
				<span className="flex items-center gap-1.5 text-xs text-muted-foreground tabular-nums">
					{unread && (
						<span
							role="img"
							aria-label="Unread"
							className="size-1.5 rounded-full bg-info"
						/>
					)}
					{time}
				</span>
				{agent && (
					<AgentAvatar
						name={agent.name}
						color={agent.color}
						photo={agent.photo}
						size="sm"
					/>
				)}
			</span>
		</a>
	);
}
