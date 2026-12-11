import { cn } from "@ui/lib/utils";
import { GitBranchIcon } from "lucide-react";
import type * as React from "react";

export interface BranchRefProps extends React.ComponentProps<"span"> {
	/** The branch's name: "fix/flaky-checkout". */
	name: string;
	/** The branch it merges into. Adds "into main". */
	into?: string;
	/** Leave out the branch icon, where one is already next to it. */
	hideIcon?: boolean;
}

/** A branch's name as a code chip with the branch icon, and optionally the branch it merges into. */
export function BranchRef({
	name,
	into,
	hideIcon,
	className,
	...props
}: BranchRefProps) {
	return (
		<span
			data-slot="branch-ref"
			className={cn(
				"inline-flex max-w-full min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1 text-sm",
				className,
			)}
			{...props}
		>
			{!hideIcon && (
				<GitBranchIcon
					aria-hidden
					className="size-4 shrink-0 text-muted-foreground"
				/>
			)}
			<code className="max-w-full truncate rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
				{name}
			</code>
			{into && (
				<>
					<span className="text-muted-foreground">into</span>
					<code className="max-w-full truncate rounded bg-muted px-1.5 py-0.5 font-mono text-xs">
						{into}
					</code>
				</>
			)}
		</span>
	);
}
