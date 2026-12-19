import type { PermissionDecision } from "@honeypot/server/api";
import { Badge } from "@primepaw/ui";
import { Link } from "react-router";
import {
	ago,
	decidedBy,
	ownerHref,
	subjectName,
	wasAsked,
} from "@/permissions/words";

const outcomes = {
	allowed: { label: "Allowed", variant: "secondary" },
	denied: { label: "Denied", variant: "destructive" },
	cancelled: { label: "Cancelled", variant: "outline" },
} as const;

/** The history: one row for each action that was allowed, denied or cancelled, and who or what decided. */
export function DecisionList({
	decisions,
	compact = false,
}: {
	decisions: readonly PermissionDecision[];
	/** Leaves the agent out, for a list that is all one agent's. */
	compact?: boolean;
}) {
	return (
		<ul aria-label="Decisions" className="divide-y text-sm">
			{decisions.map((decision) => {
				const outcome = outcomes[decision.outcome];
				return (
					<li
						key={decision.id}
						data-outcome={decision.outcome}
						className="grid gap-x-3 gap-y-1 py-2.5 first:pt-0 last:pb-0 sm:grid-cols-[5.5rem_minmax(0,1fr)_auto]"
					>
						<div>
							<Badge variant={outcome.variant}>{outcome.label}</Badge>
						</div>
						<div className="flex min-w-0 flex-col gap-0.5">
							<p className="font-mono text-[13px] break-all">
								{decision.tool} · {decision.action.target}
							</p>
							<p className="text-xs text-muted-foreground">
								<span className="font-medium text-foreground">
									{decidedBy(decision.by)}
								</span>
								{decision.by.type === "person" &&
									decision.by.note !== undefined &&
									` · note: “${decision.by.note}”`}
								{(decision.by.type === "rule" ||
									decision.by.type === "level") &&
									decision.by.late &&
									" · it answered a request that was waiting"}
								{!wasAsked(decision.by) && " · no one was asked"}
								{decision.by.type === "person" &&
									decision.waitedMs !== undefined &&
									(decision.waitedMs < 60_000
										? " · answered within a minute"
										: ` · answered after ${ago(new Date(Date.now() - decision.waitedMs).toISOString())}`)}
							</p>
							<p className="text-xs text-muted-foreground">
								{!compact &&
									`${subjectName(decision.subject, decision.agentName)} · `}
								<Link
									to={ownerHref(decision.owner)}
									className="underline underline-offset-2 hover:text-foreground"
								>
									{decision.owner.kind === "chat" ? "Chat" : "Run"}:{" "}
									{decision.ownerLabel}
								</Link>
							</p>
						</div>
						<time
							dateTime={decision.at}
							className="text-xs whitespace-nowrap text-muted-foreground"
						>
							{ago(decision.at)} ago
						</time>
					</li>
				);
			})}
		</ul>
	);
}
