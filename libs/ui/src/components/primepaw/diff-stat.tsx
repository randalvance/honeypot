import { cn } from "@ui/lib/utils";
import type * as React from "react";

export interface DiffStatProps extends React.ComponentProps<"span"> {
	/** Lines added. */
	additions: number;
	/** Lines removed. */
	deletions: number;
}

/** The size of a change: lines added and removed, as `+14 −9`. A side with nothing is left out, unless both are. */
export function DiffStat({
	additions,
	deletions,
	className,
	...props
}: DiffStatProps) {
	const none = additions === 0 && deletions === 0;
	return (
		<span
			data-slot="diff-stat"
			className={cn(
				"inline-flex items-center gap-1.5 font-mono text-xs tabular-nums",
				className,
			)}
			{...props}
		>
			<span className="sr-only">
				{none
					? "No lines changed"
					: [
							additions > 0 &&
								`${additions} ${additions === 1 ? "line" : "lines"} added`,
							deletions > 0 &&
								`${deletions} ${deletions === 1 ? "line" : "lines"} removed`,
						]
							.filter(Boolean)
							.join(", ")}
			</span>
			{(additions > 0 || none) && (
				<span
					aria-hidden
					className={none ? "text-muted-foreground" : "text-success-foreground"}
				>
					+{additions}
				</span>
			)}
			{(deletions > 0 || none) && (
				<span
					aria-hidden
					className={
						none ? "text-muted-foreground" : "text-destructive-foreground"
					}
				>
					−{deletions}
				</span>
			)}
		</span>
	);
}
