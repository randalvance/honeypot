import { cn } from "@ui/lib/utils";
import type * as React from "react";

export interface SectionProps {
	title: string;
	description?: string;
	/** Right-aligned control in the header, such as an Add button. */
	action?: React.ReactNode;
	children: React.ReactNode;
	className?: string;
}

/** A titled settings block used by the Workspace and Agent editors. */
export function Section({
	title,
	description,
	action,
	children,
	className,
}: SectionProps) {
	return (
		<section
			data-slot="section"
			className={cn("rounded-xl border bg-card", className)}
		>
			<header className="flex items-start justify-between gap-4 border-b px-4 py-3">
				<div className="min-w-0 space-y-0.5">
					<h2 className="text-sm font-semibold">{title}</h2>
					{description && (
						<p className="text-xs text-muted-foreground">{description}</p>
					)}
				</div>
				{action}
			</header>
			<div className="p-4">{children}</div>
		</section>
	);
}

/** The small muted label above a field inside a Section. */
export function FieldLabel({
	htmlFor,
	children,
	className,
}: {
	htmlFor?: string;
	children: React.ReactNode;
	className?: string;
}) {
	return (
		<label
			htmlFor={htmlFor}
			className={cn("text-xs font-medium text-muted-foreground", className)}
		>
			{children}
		</label>
	);
}
