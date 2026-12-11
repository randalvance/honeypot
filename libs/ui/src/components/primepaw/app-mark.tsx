import { cn } from "@ui/lib/utils";
import { WorkflowIcon } from "lucide-react";

export interface AppMarkProps {
	name?: string;
	tagline?: string;
	className?: string;
}

/**
 * The app mark in the sidebar header. There is no logo yet: the `workflow`
 * glyph on a 28px `primary` tile beside the name.
 */
export function AppMark({
	name = "Primepaw",
	tagline = "Agentic workspace",
	className,
}: AppMarkProps) {
	return (
		<div
			data-slot="app-mark"
			className={cn("flex items-center gap-2 px-1 pt-1", className)}
		>
			<div className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
				<WorkflowIcon className="size-4" />
			</div>
			<div className="flex min-w-0 flex-1 flex-col leading-tight">
				<span className="truncate text-sm font-semibold">{name}</span>
				{tagline && (
					<span className="truncate text-xs text-muted-foreground">
						{tagline}
					</span>
				)}
			</div>
		</div>
	);
}
