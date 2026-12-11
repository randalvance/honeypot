import { Button, cn } from "@primepaw/ui";
import type { ReactNode } from "react";

import {
	type RequestLifecycleProps,
	RequestOutcome,
} from "@/components/inbox/request-card";

export type ToolApprovalProps = RequestLifecycleProps & {
	/** Who is asking and why: "Coder wants to run this against staging." */
	children?: ReactNode;
	onAllow?: () => void;
	onDeny?: () => void;
	/** What you chose, once you have. */
	outcome?: "allowed" | "denied";
	className?: string;
};

/**
 * Allow or deny one tool call. It sits at the foot of a `Tool`, outside
 * `ToolContent`, so you can answer without opening the parameters. The decision
 * covers this call only. Once made, the row shows it and where it has got to.
 */
export function ToolApproval({
	children = "Allow this tool call?",
	onAllow,
	onDeny,
	outcome = "allowed",
	state = "open",
	className,
	...lifecycle
}: ToolApprovalProps) {
	return (
		<div
			className={cn("border-t px-3 py-2.5", className)}
			data-slot="tool-approval"
			data-state={state}
		>
			{state === "open" ? (
				<div className="flex flex-wrap items-center gap-2">
					<p className="min-w-0 flex-1 basis-48 text-sm text-pretty">
						{children}
					</p>
					<Button onClick={onDeny} size="sm" type="button" variant="outline">
						Deny
					</Button>
					<Button
						data-slot="request-primary"
						onClick={onAllow}
						size="sm"
						type="button"
					>
						Allow
					</Button>
				</div>
			) : (
				<RequestOutcome
					state={state}
					summary={
						outcome === "denied" ? "You denied this" : "You allowed this"
					}
					{...lifecycle}
				/>
			)}
		</div>
	);
}
