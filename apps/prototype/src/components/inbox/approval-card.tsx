import { Button, cn, Kbd, KbdGroup, Textarea } from "@primepaw/ui";
import * as React from "react";

import {
	RequestActions,
	RequestBody,
	RequestCard,
	type RequestCardProps,
	type RequestLifecycleProps,
	RequestOutcome,
	RequestRecap,
	RequestStop,
} from "@/components/inbox/request-card";

export type ApprovalOutcome = "approved" | "changes-requested" | "stopped";

export interface ApprovalCardProps
	extends RequestLifecycleProps,
		Pick<RequestCardProps, "title" | "headingLevel" | "className"> {
	/** What is being approved: the plan, or a `MergeSummary`. */
	children: React.ReactNode;
	/** The primary button: "Approve plan", "Merge". */
	approveLabel?: string;
	/** What the folded-away request is called on the record: "Show the plan". */
	recapLabel?: string;
	onApprove?: () => void;
	/** Called with the note. The agent revises and asks again. */
	onRequestChanges?: (note: string) => void;
	onStop?: () => void;
	outcome?: ApprovalOutcome;
	/** The note sent with "Request changes", shown on the record. */
	changesNote?: string;
}

const summaries: Record<ApprovalOutcome, string> = {
	approved: "You approved this",
	"changes-requested": "You requested changes",
	stopped: "You stopped this task",
};

/**
 * A gated step the agent wants permission for: a plan before it implements, a
 * merge before it lands. Approve, send it back with a note, or stop the task.
 * For a single tool call, use `Tool` with `ToolApproval` inside a `RequestCard`.
 */
export function ApprovalCard({
	title,
	headingLevel,
	className,
	children,
	approveLabel = "Approve",
	recapLabel = "Show the request",
	onApprove,
	onRequestChanges,
	onStop,
	outcome = "approved",
	changesNote,
	state = "open",
	...lifecycle
}: ApprovalCardProps) {
	const [requesting, setRequesting] = React.useState(false);
	const [note, setNote] = React.useState("");
	const noteRef = React.useRef<HTMLTextAreaElement>(null);

	React.useEffect(() => {
		if (requesting) noteRef.current?.focus();
	}, [requesting]);

	if (state !== "open") {
		return (
			<RequestCard
				kind="approval"
				title={title}
				headingLevel={headingLevel}
				state={state}
				className={className}
			>
				<RequestBody>
					<RequestOutcome
						state={state}
						summary={summaries[outcome]}
						{...lifecycle}
					>
						{outcome === "changes-requested" && changesNote && (
							<p className="text-pretty">“{changesNote}”</p>
						)}
					</RequestOutcome>
					<RequestRecap label={recapLabel}>{children}</RequestRecap>
				</RequestBody>
			</RequestCard>
		);
	}

	return (
		<RequestCard
			kind="approval"
			title={title}
			headingLevel={headingLevel}
			className={className}
		>
			<RequestBody>{children}</RequestBody>
			{requesting ? (
				<form
					className="space-y-2 border-t px-4 py-3"
					onSubmit={(e) => {
						e.preventDefault();
						if (note.trim()) onRequestChanges?.(note.trim());
					}}
				>
					{/* biome-ignore lint/a11y/noLabelWithoutControl: The label wraps Textarea, which renders the textarea. */}
					<label className="block space-y-1.5">
						<span className="text-xs font-medium text-muted-foreground">
							What should change? The agent revises and asks again.
						</span>
						<Textarea
							ref={noteRef}
							value={note}
							onChange={(e) => setNote(e.target.value)}
							onKeyDown={(e) => e.key === "Escape" && setRequesting(false)}
							rows={2}
							placeholder="Keep the old endpoint until mobile ships 4.2…"
						/>
					</label>
					<div className="flex flex-wrap justify-end gap-2">
						<Button
							type="button"
							variant="ghost"
							size="sm"
							onClick={() => setRequesting(false)}
						>
							Cancel
						</Button>
						<Button
							type="submit"
							size="sm"
							data-slot="request-primary"
							disabled={!note.trim()}
						>
							Send request
						</Button>
					</div>
				</form>
			) : (
				<RequestActions>
					{onStop && <RequestStop onClick={onStop} />}
					<KbdGroup
						className={cn("hidden sm:inline-flex", !onStop && "mr-auto")}
						aria-hidden
					>
						<Kbd>⌘</Kbd>
						<Kbd>↵</Kbd>
					</KbdGroup>
					{onRequestChanges && (
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => setRequesting(true)}
						>
							Request changes
						</Button>
					)}
					<Button
						type="button"
						size="sm"
						data-slot="request-primary"
						onClick={onApprove}
					>
						{approveLabel}
					</Button>
				</RequestActions>
			)}
		</RequestCard>
	);
}
