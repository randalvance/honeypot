import type {
	PermissionRequest,
	Question,
	Run,
	RunStep,
	StoredTranscriptPart,
	Workflow,
} from "@honeypot/server/api";
import { AgentAvatar, Shimmer } from "@primepaw/ui";
import { useQuery } from "@tanstack/react-query";
import { TranscriptParts } from "@/components/transcript-parts";
import { outcomeWord, stepName } from "@/factory/step-track";
import {
	permissionQueries,
	questionQueries,
	runQueries,
	workflowQueries,
} from "@/lib/queries";
import { useConflictNotice } from "@/permissions/conflict-notice";
import { RequestCard } from "@/permissions/request-card";
import { decisionNotes } from "@/permissions/words";
import { FormError } from "@/projects/form-error";
import { QuestionCard } from "@/questions/question-card";

/** A run's transcript as it streams, one section per step visit for a run that follows a workflow, and the request or question it waits on with its answer buttons. */
export function RunTranscript({
	run,
	workflow: given,
	onStop,
}: {
	run: Run;
	/** The run's workflow, when the caller has it. Otherwise it is read. */
	workflow?: Workflow;
	/** What the request's Stop task does instead of answering stop. */
	onStop?: () => void;
}) {
	const parts = useQuery(runQueries.parts(run.id));
	const read = useQuery({
		...workflowQueries.detail(run.workflow?.id ?? ("" as Workflow["id"])),
		enabled: run.workflow !== undefined && given === undefined,
	});
	const workflow = given ?? read.data;
	const requests = useQuery(permissionQueries.ofRun(run.id));
	const questions = useQuery(questionQueries.ofRun(run.id));
	const decisions = useQuery(
		permissionQueries.decisions({ runId: run.id, limit: 200 }),
	);
	const { notice, onConflict } = useConflictNotice();
	const isWaiting = run.state.kind === "waiting";
	const isRunning = run.state.kind === "running" || isWaiting;
	const waiting = (requests.data as PermissionRequest[] | undefined)?.find(
		(request) => request.state.kind === "waiting",
	);
	const question = (questions.data as Question[] | undefined)?.find(
		(entry) => entry.state.kind === "waiting",
	);
	const notes = decisionNotes(decisions.data ?? []);
	const stored = parts.data ?? [];
	const visits = run.workflow?.steps ?? [];
	return (
		<>
			{notice}
			<FormError error={parts.error} />
			{visits.length > 0 ? (
				visits.map((visit, index) => (
					<StepSection
						key={visit.visit}
						visit={visit}
						visits={visits}
						workflow={workflow}
						parts={stored.filter((entry) => (entry.visit ?? 0) === visit.visit)}
						live={isRunning && index === visits.length - 1}
						streaming={isRunning && !isWaiting && index === visits.length - 1}
						unstarted={
							run.state.kind === "failed" &&
							run.state.reason === "fix_rounds" &&
							index === visits.length - 1
						}
						notes={notes}
					/>
				))
			) : stored.length > 0 ? (
				<TranscriptParts
					parts={stored.map((entry) => entry.part)}
					streaming={isRunning && !isWaiting}
					notes={notes}
				/>
			) : isRunning ? (
				<Shimmer className="text-sm">Running…</Shimmer>
			) : (
				<p className="text-sm text-muted-foreground">
					No transcript parts recorded.
				</p>
			)}
			{waiting && (
				<RequestCard
					key={waiting.id}
					request={waiting}
					shortcut
					onConflict={onConflict}
					{...(onStop === undefined ? {} : { onStop })}
				/>
			)}
			{question && (
				<QuestionCard
					key={question.id}
					question={question}
					onConflict={onConflict}
					{...(onStop === undefined ? {} : { onStop })}
				/>
			)}
		</>
	);
}

function StepSection({
	visit,
	visits,
	workflow,
	parts,
	live,
	streaming,
	unstarted,
	notes,
}: {
	visit: RunStep;
	visits: readonly RunStep[];
	workflow?: Workflow;
	parts: readonly StoredTranscriptPart[];
	live: boolean;
	streaming: boolean;
	/** The visit past the fix rounds, which never started. Retry starts there. */
	unstarted: boolean;
	notes: ReadonlyMap<string, string>;
}) {
	const name = workflow ? stepName(workflow, visit.step) : visit.step;
	const round = visits.filter(
		(other) => other.step === visit.step && other.visit <= visit.visit,
	).length;
	const label = `${name}${round > 1 ? `, round ${round}` : ""}`;
	return (
		<section
			aria-label={`Step ${visit.visit + 1}: ${label}`}
			className="flex flex-col gap-3 border-l-2 pl-3"
		>
			<h3 className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
				<AgentAvatar name={visit.agent.name} size="sm" />
				<span className="text-foreground">{label}</span>
				<span>· {visit.agent.name}</span>
			</h3>
			{parts.length > 0 ? (
				<TranscriptParts
					parts={parts.map((entry) => entry.part)}
					streaming={streaming}
					notes={notes}
				/>
			) : live ? (
				<Shimmer className="text-sm">Working…</Shimmer>
			) : unstarted ? (
				<p className="text-xs text-muted-foreground">
					Not started: the task ran out of fix rounds. Retry starts here, with
					the last note.
				</p>
			) : (
				<p className="text-xs text-muted-foreground">
					No transcript parts recorded for this step.
				</p>
			)}
			{visit.report && (
				<div className="rounded-lg bg-muted/50 px-3 py-2.5">
					<p className="mb-1 text-xs font-medium text-muted-foreground">
						Reported {outcomeWord(visit.report.outcome)}
						{visit.handoff
							? visit.handoff.to === "done"
								? ". The run finished."
								: visit.handoff.to === "failed"
									? ". The run stopped."
									: ` and handed off to ${workflow ? stepName(workflow, visit.handoff.to) : visit.handoff.to}.`
							: "."}
					</p>
					<p className="text-sm whitespace-pre-wrap">{visit.report.note}</p>
				</div>
			)}
		</section>
	);
}
