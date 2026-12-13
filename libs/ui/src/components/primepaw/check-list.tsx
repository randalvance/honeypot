import { Spinner } from "@ui/components/ui/spinner";
import { cn } from "@ui/lib/utils";
import { CheckCircle2Icon, MinusCircleIcon, XCircleIcon } from "lucide-react";
import type * as React from "react";

export type CheckStatus = "passed" | "failed" | "running" | "skipped";

export interface Check {
	name: string;
	status: CheckStatus;
	/** Already formatted: "2m 14s". */
	duration?: string;
	/** Where its log or details are. Makes the name a link. */
	href?: string;
}

const icons: Record<CheckStatus, React.ReactNode> = {
	passed: (
		<CheckCircle2Icon aria-hidden className="size-3.5 shrink-0 text-success" />
	),
	failed: (
		<XCircleIcon aria-hidden className="size-3.5 shrink-0 text-destructive" />
	),
	running: (
		// biome-ignore lint/a11y/useValidAriaRole: role={undefined} drops Spinner's default status role because this icon is decorative.
		<Spinner
			aria-hidden
			aria-label={undefined}
			role={undefined}
			className="size-3.5 shrink-0 text-info"
		/>
	),
	skipped: (
		<MinusCircleIcon
			aria-hidden
			className="size-3.5 shrink-0 text-muted-foreground"
		/>
	),
};

const words: Record<CheckStatus, string> = {
	passed: "Passed",
	failed: "Failed",
	running: "Running",
	skipped: "Skipped",
};

/** "3 of 4 passed", or what is in the way of that: "1 failed", "2 running". */
export function checkSummary(checks: Pick<Check, "status">[]) {
	const count = (status: CheckStatus) =>
		checks.filter((c) => c.status === status).length;
	const failed = count("failed");
	const running = count("running");
	if (failed) return `${failed} of ${checks.length} failed`;
	if (running) return `${running} of ${checks.length} running`;
	return `${count("passed")} of ${checks.length} passed`;
}

export interface CheckRowProps extends React.ComponentProps<"li">, Check {}

/** One check: a status icon, its name, then the status in words and how long it took. Put it in a `CheckList`. */
export function CheckRow({
	name,
	status,
	duration,
	href,
	className,
	...props
}: CheckRowProps) {
	return (
		<li
			data-slot="check-row"
			data-status={status}
			className={cn("flex items-center gap-2 px-3 py-1.5 text-sm", className)}
			{...props}
		>
			{icons[status]}
			{href ? (
				<a
					href={href}
					target="_blank"
					rel="noreferrer"
					className="min-w-0 flex-1 truncate rounded-sm underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
				>
					{name}
				</a>
			) : (
				<span className="min-w-0 flex-1 truncate">{name}</span>
			)}
			<span className="shrink-0 text-xs text-muted-foreground tabular-nums">
				{words[status]}
				{duration && ` · ${duration}`}
			</span>
		</li>
	);
}

export interface CheckListProps
	extends Omit<React.ComponentProps<"div">, "title"> {
	checks: Check[];
	/** The word before the count. Defaults to "Checks". */
	title?: React.ReactNode;
}

/** The checks on a change, such as a CI run: a count, then a bordered row for each. Renders nothing without checks. */
export function CheckList({
	checks,
	title = "Checks",
	className,
	...props
}: CheckListProps) {
	if (checks.length === 0) return null;
	return (
		<div
			data-slot="check-list"
			className={cn("space-y-1.5", className)}
			{...props}
		>
			<p className="text-xs font-medium text-muted-foreground">
				{title} · {checkSummary(checks)}
			</p>
			<ul className="divide-y rounded-lg border">
				{checks.map((check) => (
					<CheckRow key={check.name} {...check} />
				))}
			</ul>
		</div>
	);
}
