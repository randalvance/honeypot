import type { PullRequest, RunId } from "@honeypot/server/api";
import { Badge, Button, cn, toast } from "@primepaw/ui";
import { useMutation } from "@tanstack/react-query";
import {
	ExternalLinkIcon,
	GitMergeIcon,
	GitPullRequestArrowIcon,
	GitPullRequestClosedIcon,
	GitPullRequestIcon,
	LoaderIcon,
	RotateCcwIcon,
} from "lucide-react";
import { client, unwrap } from "@/lib/api";
import { FormError } from "@/projects/form-error";

const stepWords = {
	push: "Pushing the branch failed",
	open: "Opening the pull request failed",
} as const;

/** One line for a finished task's pull request: a link with its number and GitHub state, or where Honeypot is with it. */
export function PullRequestBadge({
	pullRequest,
	className,
}: {
	pullRequest: PullRequest;
	className?: string;
}) {
	switch (pullRequest.state) {
		case "open":
		case "closed":
		case "merged": {
			const Icon = {
				open: GitPullRequestIcon,
				closed: GitPullRequestClosedIcon,
				merged: GitMergeIcon,
			}[pullRequest.state];
			return (
				<a
					href={pullRequest.url}
					target="_blank"
					rel="noreferrer"
					className={cn("inline-flex", className)}
					aria-label={`Pull request #${pullRequest.number}, ${pullRequest.state}, on GitHub`}
				>
					<Badge variant="outline" data-pull-request={pullRequest.state}>
						<Icon />
						<span className="font-mono">#{pullRequest.number}</span>
						{pullRequest.state}
					</Badge>
				</a>
			);
		}
		case "opening":
			return (
				<Badge
					variant="outline"
					className={cn("text-muted-foreground", className)}
					data-pull-request="opening"
				>
					<LoaderIcon className="animate-spin motion-reduce:animate-none" />
					Opening pull request
				</Badge>
			);
		case "failed":
			return (
				<Badge
					variant="outline"
					className={cn("border-destructive/60", className)}
					data-pull-request="failed"
				>
					<GitPullRequestArrowIcon />
					No pull request yet
				</Badge>
			);
		case "held":
			return (
				<Badge
					variant="outline"
					className={cn("text-muted-foreground", className)}
					data-pull-request="held"
				>
					<GitPullRequestArrowIcon />
					No pull request
				</Badge>
			);
	}
}

/** What a finished task's pull request needs from the owner, if anything, with the one button that moves it on. */
export function PullRequestStatus({
	runId,
	pullRequest,
}: {
	runId: RunId;
	pullRequest: PullRequest;
}) {
	const open = useOpenPullRequest();
	switch (pullRequest.state) {
		case "open":
			return (
				<div className="flex flex-col gap-1.5">
					<p className="text-xs text-muted-foreground">
						Review and merge it on GitHub. Merging closes the issue, and the
						next sync moves the task to done. Honeypot never merges.
					</p>
					<Button variant="outline" size="sm" className="self-start" asChild>
						<a href={pullRequest.url} target="_blank" rel="noreferrer">
							Open on GitHub <ExternalLinkIcon />
						</a>
					</Button>
				</div>
			);
		case "closed":
		case "merged":
			return null;
		case "opening":
			return (
				<p className="text-xs text-muted-foreground">
					Honeypot is pushing the branch and opening a pull request with
					&ldquo;Closes&rdquo; and the issue number in it.
				</p>
			);
		case "failed":
		case "held":
			return (
				<div className="flex flex-col gap-1.5">
					<p className="text-xs text-muted-foreground">
						{pullRequest.state === "failed"
							? `${stepWords[pullRequest.step]}: ${pullRequest.message}. Retry pushes the same commit again and never runs the agent.`
							: "This task finished before Honeypot opened pull requests. Honeypot pushes its branch and opens one when you ask."}
					</p>
					<FormError error={open.error} />
					<Button
						size="sm"
						className="self-start"
						disabled={open.isPending}
						onClick={() => open.mutate(runId)}
					>
						{pullRequest.state === "failed" ? (
							<>
								<RotateCcwIcon /> Retry the pull request
							</>
						) : (
							<>
								<GitPullRequestIcon /> Open a pull request
							</>
						)}
					</Button>
				</div>
			);
	}
}

function useOpenPullRequest() {
	return useMutation({
		mutationFn: (runId: RunId) =>
			unwrap(
				client.api["pull-requests"][":runId"].open.$post({ param: { runId } }),
			),
		onSuccess: () =>
			toast("Opening the pull request", {
				description: "Honeypot pushes the branch, then opens it on GitHub.",
			}),
		onError: (error) => toast.error(error.message),
	});
}
