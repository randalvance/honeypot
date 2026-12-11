import type { McpStatus, ThreadStatus } from "@ui/components/primepaw/types";
import { cn } from "@ui/lib/utils";

const config: Record<
	ThreadStatus | McpStatus,
	{ label: string; className: string }
> = {
	running: { label: "Running", className: "bg-info animate-pulse" },
	"needs-input": { label: "Needs your input", className: "bg-warning" },
	done: { label: "Done", className: "bg-success" },
	error: { label: "Error", className: "bg-destructive" },
	idle: { label: "Idle", className: "bg-muted-foreground/40" },
	connected: { label: "Connected", className: "bg-success" },
	disconnected: { label: "Disconnected", className: "bg-muted-foreground/50" },
};

export type StatusDotStatus = ThreadStatus | McpStatus;

export interface StatusDotProps {
	status: StatusDotStatus;
	/** Show the status word next to the dot. Color alone never carries status. */
	showLabel?: boolean;
	/** Override the default word ("Running", "Needs your input", …). */
	label?: string;
	size?: "default" | "sm";
	className?: string;
}

export const statusLabel = (status: StatusDotStatus) => config[status].label;

/** Thread and MCP server status. Pulses while running. */
export function StatusDot({
	status,
	showLabel,
	label,
	size = "default",
	className,
}: StatusDotProps) {
	const c = config[status];
	const text = label ?? c.label;
	const dot = (
		// biome-ignore lint/a11y/useAriaPropsSupportedByRole: The span takes role="img" whenever it carries aria-label, which Biome cannot see through the conditional.
		<span
			role={showLabel ? undefined : "img"}
			aria-label={showLabel ? undefined : text}
			aria-hidden={showLabel ? true : undefined}
			title={showLabel ? undefined : text}
			data-slot="status-dot"
			data-status={status}
			className={cn(
				"inline-block shrink-0 rounded-full",
				size === "sm" ? "size-1.5" : "size-2",
				c.className,
				!showLabel && className,
			)}
		/>
	);
	if (!showLabel) return dot;
	return (
		<span
			className={cn(
				"inline-flex items-center gap-1.5 text-xs text-muted-foreground",
				className,
			)}
		>
			{dot}
			{text}
		</span>
	);
}
