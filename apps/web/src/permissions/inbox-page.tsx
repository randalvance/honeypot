import type {
	InboxFactoryTask,
	PermissionRequest,
	Question,
} from "@honeypot/server/api";
import {
	BranchRef,
	Button,
	NativeSelect,
	NativeSelectOption,
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@primepaw/ui";
import { useQuery } from "@tanstack/react-query";
import { RotateCcwIcon } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { ago, ticketRef } from "@/boards/parts";
import { FinishReportButton } from "@/factory/finish-report";
import { failureWords, useRetry } from "@/factory/parts";
import { PullRequestBadge, PullRequestStatus } from "@/factory/pull-request";
import {
	type DecisionFilter,
	factoryQueries,
	permissionQueries,
	questionQueries,
} from "@/lib/queries";
import { useConflictNotice } from "@/permissions/conflict-notice";
import { DecisionList } from "@/permissions/decision-list";
import { RequestCard } from "@/permissions/request-card";
import { FormError } from "@/projects/form-error";
import { QuestionCard } from "@/questions/question-card";

/** What needs the owner: questions and requests nobody answered yet, blocked factory tasks, pull requests from the factory to review, and factory tasks that finished. */
export function InboxPage() {
	const waiting = useQuery(permissionQueries.waiting());
	const asked = useQuery(questionQueries.waiting());
	const factories = useQuery(factoryQueries.inbox());
	const requests = (waiting.data ?? []) as PermissionRequest[];
	const questions = (asked.data ?? []) as Question[];
	const blocked = factories.data?.blocked ?? [];
	const finished = factories.data?.finished ?? [];
	const pullRequests = factories.data?.pullRequests ?? [];
	const { notice, onConflict } = useConflictNotice();
	const [tab, setTab] = useState("needs");
	const loaded =
		waiting.data !== undefined &&
		asked.data !== undefined &&
		factories.data !== undefined;
	const nothing =
		loaded &&
		requests.length === 0 &&
		questions.length === 0 &&
		blocked.length === 0 &&
		pullRequests.length === 0;
	return (
		<div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
			<div className="flex items-baseline justify-between gap-3">
				<h1 className="font-heading text-2xl font-semibold">Inbox</h1>
				<Link
					to="/inbox/history"
					className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
				>
					Permission history
				</Link>
			</div>
			{notice}
			<FormError error={waiting.error ?? asked.error ?? factories.error} />
			{nothing && (
				<div className="rounded-xl border border-dashed p-6 text-center">
					<p className="text-sm font-medium">Nothing needs you</p>
					<p className="mt-1 text-sm text-muted-foreground">
						No questions, requests, blocked factory tasks, or pull requests are
						waiting.
					</p>
					<Link
						to="/factory"
						className="mt-2 inline-block text-sm text-link underline"
					>
						See the factories
					</Link>
				</div>
			)}
			<Tabs value={tab} onValueChange={setTab}>
				<TabsList>
					<TabsTrigger value="needs">
						Needs your answer <Count n={questions.length + requests.length} />
					</TabsTrigger>
					<TabsTrigger value="blocked">
						Blocked <Count n={blocked.length} />
					</TabsTrigger>
					<TabsTrigger value="prs">
						PRs to approve <Count n={pullRequests.length} />
					</TabsTrigger>
					<TabsTrigger value="finished">
						Finished <Count n={finished.length} />
					</TabsTrigger>
				</TabsList>
				<TabsContent value="needs" className="flex flex-col gap-4 pt-2">
					<p className="text-sm text-muted-foreground">
						Agents that stopped to ask you something or to ask before an action.
						Each one waits until you answer, and waiting never turns into Allow.
						An Allow here is sent after five seconds, so you can undo it. A Deny
						is sent at once.
					</p>
					{loaded && requests.length === 0 && questions.length === 0 && (
						<p className="text-sm text-muted-foreground">
							Nothing is waiting for you.
						</p>
					)}
					{questions.length > 0 && (
						<ul aria-label="Waiting questions" className="flex flex-col gap-4">
							{questions.map((question) => (
								<li key={question.id}>
									<QuestionCard
										question={question}
										showOwner
										onConflict={onConflict}
									/>
								</li>
							))}
						</ul>
					)}
					<ul aria-label="Waiting requests" className="flex flex-col gap-4">
						{requests.map((request, index) => (
							<li key={request.id}>
								<RequestCard
									request={request}
									undoAllow
									showOwner
									onConflict={onConflict}
									shortcut={index === 0 && tab === "needs"}
								/>
							</li>
						))}
					</ul>
				</TabsContent>
				<TabsContent value="blocked" className="flex flex-col gap-4 pt-2">
					<p className="text-sm text-muted-foreground">
						Factory tasks whose run failed. Pickup leaves each one alone until
						you retry it.
					</p>
					{factories.data && blocked.length === 0 && (
						<p className="text-sm text-muted-foreground">
							No factory task is blocked.
						</p>
					)}
					<ul aria-label="Blocked tasks" className="flex flex-col gap-3">
						{blocked.map((entry) => (
							<li key={entry.task.id}>
								<BlockedCard entry={entry} />
							</li>
						))}
					</ul>
				</TabsContent>
				<TabsContent value="prs" className="flex flex-col gap-4 pt-2">
					<p className="text-sm text-muted-foreground">
						Pull requests that Honeypot opened for finished factory tasks.
						Review and merge each one on GitHub. Merging closes the issue, and
						the next sync moves the task to done.
					</p>
					{factories.data && pullRequests.length === 0 && (
						<p className="text-sm text-muted-foreground">
							No pull request from the factory waits for review.
						</p>
					)}
					<ul
						aria-label="Pull requests to approve"
						className="flex flex-col gap-3"
					>
						{pullRequests.map((entry) => (
							<li key={entry.task.id}>
								<PullRequestCard entry={entry} />
							</li>
						))}
					</ul>
				</TabsContent>
				<TabsContent value="finished" className="flex flex-col gap-4 pt-2">
					<p className="text-sm text-muted-foreground">
						The newest factory tasks that finished, each on its own branch, with
						its pull request.
					</p>
					{factories.data && finished.length === 0 && (
						<p className="text-sm text-muted-foreground">
							No factory task has finished yet.
						</p>
					)}
					<ul aria-label="Finished tasks" className="flex flex-col gap-3">
						{finished.map((entry) => (
							<li key={entry.task.id}>
								<FinishedCard entry={entry} />
							</li>
						))}
					</ul>
				</TabsContent>
			</Tabs>
		</div>
	);
}

function Count({ n }: { n: number }) {
	return (
		<span className="ml-1 text-xs text-muted-foreground tabular-nums">{n}</span>
	);
}

function TaskHeading({
	entry,
	label,
}: {
	entry: InboxFactoryTask;
	label: string;
}) {
	return (
		<>
			<p className="text-xs text-muted-foreground">
				{label} · {entry.factory.name} factory
				{entry.run &&
					"at" in entry.run.state &&
					` · ${ago(entry.run.state.at)}`}
			</p>
			<h3 className="text-sm font-medium">
				<span className="mr-1.5 font-mono text-xs text-muted-foreground">
					{ticketRef(entry.task)}
				</span>
				{entry.task.title}
			</h3>
		</>
	);
}

function BlockedCard({ entry }: { entry: InboxFactoryTask }) {
	const retry = useRetry(entry.factory.id);
	const state = entry.run?.state;
	return (
		<article className="rounded-lg border border-l-2 border-l-destructive bg-card px-3 py-3">
			<TaskHeading entry={entry} label="Blocked" />
			{state?.kind === "failed" && (
				<p className="mt-1 text-sm text-muted-foreground">
					{failureWords[state.reason]}: {state.message}
				</p>
			)}
			<FormError error={retry.error} />
			<div className="mt-2 flex flex-wrap gap-2">
				<Button
					size="sm"
					disabled={retry.isPending}
					onClick={() => retry.mutate(entry)}
				>
					<RotateCcwIcon /> Retry
				</Button>
				<FinishReportButton
					factoryId={entry.factory.id}
					taskId={entry.task.id}
				/>
				<Button variant="ghost" size="sm" asChild>
					<Link to={`/factory/${entry.factory.id}/tasks/${entry.task.id}`}>
						Open task
					</Link>
				</Button>
			</div>
		</article>
	);
}

function FinishedCard({ entry }: { entry: InboxFactoryTask }) {
	return (
		<article className="rounded-lg border border-l-2 border-l-success bg-card px-3 py-3">
			<TaskHeading entry={entry} label="Finished" />
			<div className="mt-1.5 flex flex-wrap items-center gap-2">
				{entry.run && <BranchRef name={entry.run.branch} />}
				{entry.state === "finished" && (
					<PullRequestBadge pullRequest={entry.pullRequest} />
				)}
			</div>
			<div className="mt-2 flex flex-wrap gap-2">
				<FinishReportButton
					factoryId={entry.factory.id}
					taskId={entry.task.id}
				/>
				<Button variant="ghost" size="sm" asChild>
					<Link to={`/factory/${entry.factory.id}/tasks/${entry.task.id}`}>
						Open task
					</Link>
				</Button>
			</div>
		</article>
	);
}

function PullRequestCard({ entry }: { entry: InboxFactoryTask }) {
	if (entry.state !== "finished") return null;
	return (
		<article className="rounded-lg border border-l-2 border-l-info bg-card px-3 py-3">
			<TaskHeading entry={entry} label="Review" />
			<div className="mt-1.5 flex flex-wrap items-center gap-2">
				<PullRequestBadge pullRequest={entry.pullRequest} />
				<BranchRef name={entry.run.branch} />
			</div>
			<div className="mt-2">
				<PullRequestStatus
					runId={entry.run.id}
					pullRequest={entry.pullRequest}
				/>
			</div>
			<div className="mt-2">
				<Button variant="ghost" size="sm" asChild>
					<Link to={`/factory/${entry.factory.id}/tasks/${entry.task.id}`}>
						Open task
					</Link>
				</Button>
			</div>
		</article>
	);
}

/** Everything agents were allowed or denied, asked or not. */
export function PermissionHistoryPage() {
	const [outcome, setOutcome] = useState("");
	const [decider, setDecider] = useState("");
	const filter: DecisionFilter = {
		...(outcome === "" ? {} : { outcome: outcome as "allowed" }),
		...(decider === "" ? {} : { decider: decider as "asked" }),
		limit: 200,
	};
	const decisions = useQuery(permissionQueries.decisions(filter));
	return (
		<div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
			<div className="flex items-baseline justify-between gap-3">
				<h1 className="font-heading text-2xl font-semibold">
					Permission history
				</h1>
				<Link
					to="/inbox"
					className="text-sm text-muted-foreground underline underline-offset-2 hover:text-foreground"
				>
					Inbox
				</Link>
			</div>
			<p className="text-sm text-muted-foreground">
				Every action an agent was allowed or denied, newest first, with who or
				what decided. Most never asked: a level or a saved rule decided them.
			</p>
			<div className="flex flex-wrap gap-3">
				<NativeSelect
					aria-label="Outcome"
					value={outcome}
					onChange={(event) => setOutcome(event.target.value)}
				>
					<NativeSelectOption value="">Every outcome</NativeSelectOption>
					<NativeSelectOption value="allowed">Allowed</NativeSelectOption>
					<NativeSelectOption value="denied">Denied</NativeSelectOption>
					<NativeSelectOption value="cancelled">Cancelled</NativeSelectOption>
				</NativeSelect>
				<NativeSelect
					aria-label="Who decided"
					value={decider}
					onChange={(event) => setDecider(event.target.value)}
				>
					<NativeSelectOption value="">Asked or not</NativeSelectOption>
					<NativeSelectOption value="asked">You were asked</NativeSelectOption>
					<NativeSelectOption value="auto">No one was asked</NativeSelectOption>
				</NativeSelect>
			</div>
			<FormError error={decisions.error} />
			{decisions.data?.length === 0 ? (
				<p className="text-sm text-muted-foreground">Nothing yet.</p>
			) : (
				<DecisionList decisions={(decisions.data ?? []) as never} />
			)}
		</div>
	);
}
