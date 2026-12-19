import type {
	Board,
	ProjectSummary,
	StatusLabels,
	SyncFailure,
	TaskStatus,
} from "@honeypot/server/api";
import { Badge, cn } from "@primepaw/ui";
import {
	CircleCheckIcon,
	CircleDashedIcon,
	CircleDotIcon,
	CircleIcon,
	EyeIcon,
	type LucideIcon,
	TagIcon,
} from "lucide-react";
import { useEffect, useState } from "react";

export const taskStatuses = [
	"backlog",
	"ready",
	"in_progress",
	"in_review",
	"done",
] as const satisfies readonly TaskStatus[];

export const statusLabel: Record<TaskStatus, string> = {
	backlog: "Backlog",
	ready: "Ready",
	in_progress: "In progress",
	in_review: "In review",
	done: "Done",
};

export const statusIcon: Record<TaskStatus, LucideIcon> = {
	backlog: CircleDashedIcon,
	ready: CircleIcon,
	in_progress: CircleDotIcon,
	in_review: EyeIcon,
	done: CircleCheckIcon,
};

/** What a new board starts with. A person may change it before and after creating the board. */
export const suggestedStatusLabels: StatusLabels = {
	backlog: [],
	ready: ["status: ready"],
	in_progress: ["status: in progress"],
	in_review: ["status: in review"],
	done: [],
};

const quoted = (labels: readonly string[]) =>
	labels.map((label) => `"${label}"`).join(" or ");

/** Says which issues a column holds on this board. */
export function columnRule(status: TaskStatus, labels: StatusLabels): string {
	const named = labels[status];
	if (status === "done") {
		return named.length > 0
			? `Closed issues, and open issues labeled ${quoted(named)}.`
			: "Closed issues.";
	}
	if (status === "backlog") {
		return named.length > 0
			? `Open issues with no status label, or labeled ${quoted(named)}.`
			: "Open issues with no status label.";
	}
	return named.length > 0
		? `Open issues labeled ${quoted(named)}.`
		: "No label puts an issue here yet. Edit the board to set one.";
}

export const failureTitle: Record<SyncFailure["reason"], string> = {
	auth_expired: "GitHub sign-in expired",
	rate_limited: "GitHub rate limit reached",
	repo_unreadable: "Repo cannot be read",
	github_unavailable: "GitHub did not answer",
};

export function failureBody(failure: SyncFailure): string {
	switch (failure.reason) {
		case "auth_expired":
			return "Honeypot could not read issues because its GitHub sign-in is no longer valid. On the server's machine, run gh auth login or set GITHUB_TOKEN, then sync again.";
		case "rate_limited":
			return failure.retryAt
				? `GitHub stopped answering for now. The limit resets at ${new Date(failure.retryAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`
				: "GitHub stopped answering for now. Try again in a few minutes.";
		case "repo_unreadable":
			return `Honeypot's GitHub sign-in cannot read the issues of ${failure.repo}. The repo may be gone, or the token may lack access to it.`;
		case "github_unavailable":
			return `GitHub failed while reading ${failure.repo}. Its tickets are as they were.`;
	}
}

export const githubRepos = (project: ProjectSummary) =>
	project.repos.filter((repo) => repo.kind === "github");

export const syncable = (board: Board, projects: readonly ProjectSummary[]) =>
	projects.some(
		(project) =>
			board.projectIds.includes(project.id) && githubRepos(project).length > 0,
	);

/** `api#12`: short enough for a card. The panel shows the full repo. */
export const ticketRef = (task: {
	issue: { repo: { name: string }; number: number };
}) => `${task.issue.repo.name}#${task.issue.number}`;

const MINUTE = 60_000;

/** "4m ago", "3h ago", "2d ago". */
export function ago(iso: string): string {
	const elapsed = Math.max(0, Date.now() - new Date(iso).getTime());
	if (elapsed < MINUTE) return "just now";
	if (elapsed < 60 * MINUTE) return `${Math.floor(elapsed / MINUTE)}m ago`;
	if (elapsed < 24 * 60 * MINUTE) {
		return `${Math.floor(elapsed / (60 * MINUTE))}h ago`;
	}
	return `${Math.floor(elapsed / (24 * 60 * MINUTE))}d ago`;
}

/** Re-renders every half minute so "Synced 4m ago" stays true. */
export function useNow() {
	const [, tick] = useState(0);
	useEffect(() => {
		const id = window.setInterval(() => tick((n) => n + 1), 30_000);
		return () => window.clearInterval(id);
	}, []);
}

/** The GitHub mark. Lucide ships no brand icons. */
export function GithubMark({ className }: { className?: string }) {
	return (
		<svg
			viewBox="0 0 16 16"
			fill="currentColor"
			aria-hidden="true"
			className={cn("size-3.5 shrink-0", className)}
		>
			<path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
		</svg>
	);
}

/** Marks a field Honeypot copies from GitHub and does not let you edit. */
export function FromGithub() {
	return (
		<Badge
			variant="outline"
			className="h-5 gap-1 px-1.5 text-[11px] font-normal"
		>
			<GithubMark className="size-3" />
			From GitHub · read-only
		</Badge>
	);
}

export function ProjectChip({ name }: { name: string }) {
	return (
		<span className="inline-flex h-6 items-center rounded-md border bg-background px-1.5 text-xs">
			<span className="truncate">{name}</span>
		</span>
	);
}

/** A task's GitHub labels. The ones that set its column on this board carry a tag mark. */
export function IssueLabels({
	labels,
	statusLabels,
}: {
	labels: readonly string[];
	statusLabels: readonly string[];
}) {
	if (labels.length === 0) return null;
	return (
		<span className="flex flex-wrap gap-1">
			{labels.map((label) =>
				statusLabels.includes(label) ? (
					<Badge
						key={label}
						variant="secondary"
						className="h-5 gap-1 px-1.5 text-[11px] font-medium"
					>
						<TagIcon aria-hidden="true" className="size-3" />
						{label}
						<span className="sr-only">, sets the column</span>
					</Badge>
				) : (
					<Badge
						key={label}
						variant="outline"
						className="h-5 px-1.5 text-[11px] font-normal"
					>
						{label}
					</Badge>
				),
			)}
		</span>
	);
}
