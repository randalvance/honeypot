import type {
	AgentNote,
	FactoryId,
	FinishReport,
	PermissionRequest,
	TaskId,
} from "@honeypot/server/api";
import {
	AgentAvatar,
	Badge,
	BranchRef,
	Button,
	cn,
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	Skeleton,
	Tabs,
	TabsList,
	TabsTrigger,
} from "@primepaw/ui";
import { useQuery } from "@tanstack/react-query";
import {
	CircleAlertIcon,
	CircleCheckIcon,
	ExternalLinkIcon,
	FileTextIcon,
} from "lucide-react";
import { useState } from "react";
import { duration, failureWords } from "@/factory/parts";
import { PullRequestBadge } from "@/factory/pull-request";
import { factoryQueries } from "@/lib/queries";
import { decidedBy } from "@/permissions/words";
import { FormError } from "@/projects/form-error";
import { questionOutcome } from "@/questions/question-card";

/** Opens the finish reports of one factory task: the newest attempt first, the earlier ones a tab away. */
export function FinishReportButton({
	factoryId,
	taskId,
	label = "Open report",
	variant = "outline",
}: {
	factoryId: FactoryId;
	taskId: TaskId;
	label?: string;
	variant?: "outline" | "ghost";
}) {
	const [open, setOpen] = useState(false);
	return (
		<Dialog open={open} onOpenChange={setOpen}>
			<Button variant={variant} size="sm" onClick={() => setOpen(true)}>
				<FileTextIcon /> {label}
			</Button>
			{open && <FinishReportDialog factoryId={factoryId} taskId={taskId} />}
		</Dialog>
	);
}

function FinishReportDialog({
	factoryId,
	taskId,
}: {
	factoryId: FactoryId;
	taskId: TaskId;
}) {
	const reports = useQuery(factoryQueries.reports(factoryId, taskId));
	const [picked, setPicked] = useState<string | undefined>();
	const list = reports.data ?? [];
	const report =
		list.find((candidate) => candidate.runId === picked) ?? list[0];
	return (
		<DialogContent className="flex max-h-[calc(100dvh-4rem)] flex-col gap-0 p-0 sm:max-w-3xl">
			{report ? (
				<ReportHeader report={report} />
			) : (
				<DialogHeader className="border-b px-4 py-3">
					<DialogTitle>Finish report</DialogTitle>
					<DialogDescription className="sr-only">
						What the task's run did
					</DialogDescription>
				</DialogHeader>
			)}
			<div className="flex min-h-0 flex-col gap-5 overflow-y-auto px-4 py-4">
				{reports.isPending && <Skeleton className="h-40 w-full" />}
				<FormError error={reports.error} />
				{reports.data && list.length === 0 && (
					<p className="text-sm text-muted-foreground">
						This task has no run that ended yet, so it has no report.
					</p>
				)}
				{list.length > 1 && report && (
					<Tabs value={report.runId} onValueChange={setPicked}>
						<TabsList aria-label="Attempts">
							{list.map((candidate, index) => (
								<TabsTrigger key={candidate.runId} value={candidate.runId}>
									Attempt {candidate.attempt}
									{index === 0 ? " · newest" : ""}
								</TabsTrigger>
							))}
						</TabsList>
					</Tabs>
				)}
				{report && (
					<ReportBody report={report} list={list} onOpen={setPicked} />
				)}
			</div>
			<DialogFooter className="border-t bg-muted/50 px-4 py-3">
				<DialogClose asChild>
					<Button>Close</Button>
				</DialogClose>
			</DialogFooter>
		</DialogContent>
	);
}

function ReportHeader({ report }: { report: FinishReport }) {
	const finished = report.outcome.kind === "finished";
	const Icon = finished ? CircleCheckIcon : CircleAlertIcon;
	return (
		<DialogHeader className="flex-row items-start gap-3 border-b px-4 py-3 text-left">
			<Icon
				aria-hidden
				className={cn(
					"mt-0.5 size-5 shrink-0",
					finished ? "text-success" : "text-destructive-foreground",
				)}
			/>
			<div className="flex min-w-0 flex-col gap-1">
				<DialogTitle className="text-base">
					<span className="mr-1.5 font-mono text-xs text-muted-foreground">
						{report.task.ref}
					</span>
					{report.task.title}
				</DialogTitle>
				<DialogDescription asChild>
					<div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
						<span>{report.factory.name} factory</span>
						<span className="tabular-nums">
							{finished ? "Finished" : "Blocked"} {when(report.endedAt)}
						</span>
						<span>Attempt {report.attempt}</span>
						<a
							href={report.task.url}
							target="_blank"
							rel="noreferrer"
							className="inline-flex items-center gap-1 hover:underline"
						>
							Issue on GitHub <ExternalLinkIcon className="size-3" />
						</a>
					</div>
				</DialogDescription>
			</div>
		</DialogHeader>
	);
}

function ReportBody({
	report,
	list,
	onOpen,
}: {
	report: FinishReport;
	/** Every attempt of the task, so a retry can point at the ones it carried on. */
	list: readonly FinishReport[];
	onOpen: (runId: string) => void;
}) {
	const linkTo = (other: FinishReport | undefined) =>
		other && (
			<Button
				variant="link"
				size="sm"
				className="h-auto p-0 text-xs"
				onClick={() => onOpen(other.runId)}
			>
				attempt {other.attempt}
			</Button>
		);
	const carriedOn = linkTo(
		list.find((candidate) => candidate.runId === report.resumedFrom),
	);
	const summaryIn = linkTo(summarySource(report, list));
	return (
		<>
			<Outcome report={report} carriedOn={carriedOn} />
			<div className="grid gap-6 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
				<Section title="What was done">
					{report.lookBack.summary ? (
						<AgentWords note={report.lookBack.summary} />
					) : report.steps.length === 0 ? (
						<p className="text-sm text-muted-foreground">
							This run is from before steps, so no agent wrote a step report.
						</p>
					) : summaryIn ? (
						<p className="text-sm text-muted-foreground">
							This attempt carried on at {report.steps[0]?.step.name}, so the
							implementer's summary is in the report of {summaryIn}.
						</p>
					) : (
						<p className="text-sm text-muted-foreground">
							No implementer reported what it did.
						</p>
					)}
				</Section>
				<Section
					title="Time per step"
					extra={`· ${span(report.startedAt, report.endedAt)}`}
				>
					<StepTimes report={report} />
				</Section>
			</div>
			<Section title="Questions asked">
				{report.questions.length === 0 ? (
					<p className="text-sm text-muted-foreground">
						No agent asked you anything.
					</p>
				) : (
					<ol className="flex flex-col">
						{report.questions.map((question) => (
							<li
								key={question.id}
								className="flex flex-col gap-1.5 border-b py-2.5 last:border-b-0"
							>
								<p className="text-xs text-muted-foreground">
									Asked by {question.agentName} · {when(question.createdAt)}
								</p>
								<p className="text-sm whitespace-pre-wrap">{question.text}</p>
								{question.options.length > 0 && (
									<ul aria-label="Options" className="flex flex-wrap gap-1.5">
										{question.options.map((option) => (
											<li key={option.label}>
												<Badge variant="outline">{option.label}</Badge>
											</li>
										))}
									</ul>
								)}
								<p className="text-xs font-medium">
									{questionOutcome(question)}
								</p>
							</li>
						))}
					</ol>
				)}
			</Section>
			<Section title="Permission requests">
				{report.requests.length === 0 ? (
					<p className="text-sm text-muted-foreground">
						No agent stopped to ask for a permission.
					</p>
				) : (
					<ol className="flex flex-col">
						{report.requests.map((request) => (
							<li
								key={request.id}
								className="flex flex-wrap items-baseline gap-x-2 gap-y-1 border-b py-2 text-sm last:border-b-0"
							>
								<span className="text-xs text-muted-foreground">
									{request.agentName} · {request.tool}
								</span>
								<code className="min-w-0 font-mono text-xs break-all">
									{request.action.target}
								</code>
								<span className="ml-auto text-xs font-medium">
									{requestOutcome(request)}
								</span>
							</li>
						))}
					</ol>
				)}
			</Section>
			<Section title="Look back">
				<p className="-mt-1 text-xs text-muted-foreground">
					Each reviewer's verdict, in the words its agent wrote. Honeypot did
					not write or check them.
				</p>
				{report.lookBack.verdicts.length === 0 ? (
					<p className="text-sm text-muted-foreground">
						No reviewer reported on this run.
					</p>
				) : (
					<ol className="grid gap-3 md:grid-cols-2">
						{report.lookBack.verdicts.map((note) => (
							<li key={note.visit} className="rounded-lg border p-3">
								<AgentWords note={note} />
							</li>
						))}
					</ol>
				)}
			</Section>
		</>
	);
}

/**
 * The earlier attempt whose implementer summary this report carries on from, following retries back. An attempt
 * that worked the summary's step itself, or one between, means that summary no longer describes the work.
 */
function summarySource(
	report: FinishReport,
	list: readonly FinishReport[],
): FinishReport | undefined {
	const worked = new Set(report.steps.map((step) => step.step.id));
	let at: FinishReport | undefined = report;
	for (let hops = 0; at?.resumedFrom && hops < list.length; hops += 1) {
		const from: string = at.resumedFrom;
		at = list.find((candidate) => candidate.runId === from);
		const summary = at?.lookBack.summary;
		if (summary) return worked.has(summary.stepId) ? undefined : at;
		for (const step of at?.steps ?? []) worked.add(step.step.id);
	}
	return undefined;
}

function Outcome({
	report,
	carriedOn,
}: {
	report: FinishReport;
	carriedOn: React.ReactNode;
}) {
	const { outcome } = report;
	return (
		<section
			aria-label="Outcome"
			className={cn(
				"flex flex-col gap-1.5 rounded-lg border border-l-2 px-3 py-2.5 text-sm",
				outcome.kind === "finished"
					? "border-l-success"
					: "border-l-destructive",
			)}
		>
			<p className="font-medium">
				{outcome.kind === "finished"
					? "Finished"
					: `Blocked · ${failureWords[outcome.reason]}`}
			</p>
			{outcome.kind === "blocked" && outcome.message !== undefined && (
				<p className="text-muted-foreground">{outcome.message}</p>
			)}
			<div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
				<BranchRef name={report.branch} />
				{outcome.kind === "finished" && (
					<PullRequestBadge pullRequest={outcome.pullRequest} />
				)}
				<span>
					Fix rounds used:{" "}
					<span className="tabular-nums">{report.fixRounds}</span>
				</span>
				{carriedOn && <span>Carried on from {carriedOn}</span>}
			</div>
		</section>
	);
}

function StepTimes({ report }: { report: FinishReport }) {
	if (report.steps.length === 0) {
		return (
			<p className="text-sm text-muted-foreground">
				{report.agent.name} worked the whole run in one session. Runs from
				before steps have no step times.
			</p>
		);
	}
	const total = Math.max(1, ms(report.startedAt, report.endedAt));
	return (
		<ol className="flex flex-col gap-2">
			{report.steps.map((step) => (
				<li
					key={step.visit}
					className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_4rem] items-center gap-2.5 text-xs"
				>
					<span className="flex min-w-0 flex-col">
						<span className="truncate font-medium">
							{step.step.name}
							{step.round > 1 ? ` · round ${step.round}` : ""}
						</span>
						<span className="flex items-center gap-1 truncate text-muted-foreground">
							<AgentAvatar name={step.agent.name} size="sm" />
							{step.agent.name}
							{step.outcome ? ` · ${step.outcome}` : " · no report"}
						</span>
					</span>
					<span
						aria-hidden
						className="h-1.5 overflow-hidden rounded-full bg-muted"
					>
						<span
							className="block h-full rounded-full bg-primary"
							style={{
								width: `${Math.max(2, (ms(step.startedAt, step.endedAt) / total) * 100)}%`,
							}}
						/>
					</span>
					<span className="text-right tabular-nums">
						{span(step.startedAt, step.endedAt)}
					</span>
				</li>
			))}
		</ol>
	);
}

/** A step agent's note, labelled as its words. It renders as text, never as markup. */
function AgentWords({ note }: { note: AgentNote }) {
	return (
		<figure className="flex flex-col gap-1.5">
			<figcaption className="flex items-center gap-1.5 text-xs text-muted-foreground">
				<AgentAvatar name={note.agent.name} size="sm" />
				Written by {note.agent.name}, the {note.step} agent · reported{" "}
				<code className="font-mono">{note.outcome}</code>
			</figcaption>
			<blockquote className="border-l-2 pl-3 text-sm whitespace-pre-wrap">
				{note.note}
			</blockquote>
		</figure>
	);
}

function Section({
	title,
	extra,
	children,
}: {
	title: string;
	extra?: string;
	children: React.ReactNode;
}) {
	return (
		<section aria-label={title} className="flex flex-col gap-2">
			<h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
				{title}
				{extra && (
					<span className="ml-1 tracking-normal normal-case tabular-nums">
						{extra}
					</span>
				)}
			</h3>
			{children}
		</section>
	);
}

function requestOutcome(request: PermissionRequest): string {
	const { state } = request;
	switch (state.kind) {
		case "waiting":
			return "Waiting for you";
		case "allowed":
			return `Allowed · ${decidedBy(state.by)}`;
		case "denied":
			return `Denied · ${decidedBy(state.by)}`;
		case "withdrawn":
			return `Withdrawn · ${state.reason}`;
	}
}

const ms = (from: string, to: string) =>
	Math.max(0, new Date(to).getTime() - new Date(from).getTime());

const span = (from: string, to: string) =>
	duration(from, new Date(to).getTime());

const when = (iso: string) =>
	new Date(iso).toLocaleString(undefined, {
		weekday: "short",
		day: "numeric",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	});
