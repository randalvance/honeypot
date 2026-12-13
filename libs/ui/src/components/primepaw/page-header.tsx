import { Separator } from "@ui/components/ui/separator";
import { SidebarTrigger } from "@ui/components/ui/sidebar";
import { cn } from "@ui/lib/utils";
import type * as React from "react";

export interface PageHeaderProps {
	children?: React.ReactNode;
	/** Show the sidebar toggle. Needs a surrounding `SidebarProvider`. */
	sidebarTrigger?: boolean;
	className?: string;
}

/** The 48px bar at the top of every page: sidebar toggle, then the page's title and controls. */
export function PageHeader({
	children,
	sidebarTrigger = true,
	className,
}: PageHeaderProps) {
	return (
		<header
			data-slot="page-header"
			className={cn(
				"flex h-12 shrink-0 items-center gap-2 border-b px-3",
				className,
			)}
		>
			{sidebarTrigger && (
				<>
					<SidebarTrigger />
					<Separator
						orientation="vertical"
						className="mx-1 data-[orientation=vertical]:h-4"
					/>
				</>
			)}
			{children}
		</header>
	);
}

export interface PageTitleProps {
	children: React.ReactNode;
	/** Item count shown after the title, in tabular numbers. */
	count?: number;
	className?: string;
}

export function PageTitle({ children, count, className }: PageTitleProps) {
	return (
		<h1
			className={cn("flex items-center gap-2 text-sm font-medium", className)}
		>
			{children}
			{count !== undefined && (
				<span className="text-xs font-normal text-muted-foreground tabular-nums">
					{count}
				</span>
			)}
		</h1>
	);
}
