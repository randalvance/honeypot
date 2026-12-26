import type { AgentSummary } from "../agents/model.ts";
import type { PermissionRequest } from "../permissions/model.ts";
import type { PullRequest } from "../pull-requests/model.ts";
import type { Question } from "../questions/model.ts";
import type { Run, RunFailure, RunId } from "../runs/model.ts";
import {
	type Outcome,
	type StepId,
	stepOf,
	type Workflow,
} from "../workflows/model.ts";
import type { FactoryId, LedgerTask } from "./model.ts";

/** One step visit of a finish report, all of it read from the run's stored visit. */
export interface ReportStep {
	readonly visit: number;
	readonly step: { readonly id: StepId; readonly name: string };
	/** 1 for the step's first visit in the run, counting up. */
	readonly round: number;
	readonly agent: AgentSummary;
	readonly startedAt: string;
	/** When the run left the step, or ended while it was at it. */
	readonly endedAt: string;
	/** What the agent reported with the report_outcome tool, if it did. */
	readonly outcome?: Outcome;
}

/** A step agent's own note, which it wrote with report_outcome. Shown as the agent's words, never as a fact. */
export interface AgentNote {
	readonly visit: number;
	readonly stepId: StepId;
	readonly step: string;
	readonly agent: AgentSummary;
	readonly outcome: Outcome;
	readonly note: string;
}

export type ReportOutcome =
	| {
			readonly kind: "finished";
			readonly head: string;
			readonly pullRequest: PullRequest;
	  }
	/** `message` is Honeypot's. It is left out when the agent's own failed report is the reason, because that note is in `lookBack`. */
	| {
			readonly kind: "blocked";
			readonly reason: RunFailure;
			readonly message?: string;
	  };

/**
 * What one factory run did, worked out on every read from the run, its visits, its questions, its permission requests,
 * and its pull request. Nothing in it is stored, and only `lookBack` holds words an agent wrote.
 */
export interface FinishReport {
	readonly runId: RunId;
	/** 1 for the task's first factory run, counting up, by the order the runs were stored in. */
	readonly attempt: number;
	readonly task: LedgerTask & { readonly url: string };
	readonly factory: { readonly id: FactoryId; readonly name: string };
	/** The run's first agent: the task's assignee, who staffs the entry step. */
	readonly agent: AgentSummary;
	readonly branch: string;
	readonly startedAt: string;
	readonly endedAt: string;
	readonly outcome: ReportOutcome;
	/** Empty for a run from before workflows. */
	readonly steps: readonly ReportStep[];
	/** How many times the work was sent back to the step it went back to most. */
	readonly fixRounds: number;
	/** Oldest first. */
	readonly questions: readonly Question[];
	/** Oldest first. */
	readonly requests: readonly PermissionRequest[];
	readonly resumedFrom?: RunId;
	readonly lookBack: {
		/** The newest note of the workflow's entry step: what the implementer said it did. */
		readonly summary?: AgentNote;
		/** The notes of every other step, oldest first: the reviewers' verdicts. */
		readonly verdicts: readonly AgentNote[];
	};
}

export function finishReport(input: {
	readonly run: Run;
	readonly attempt: number;
	readonly task: FinishReport["task"];
	readonly factory: FinishReport["factory"];
	readonly workflow?: Workflow;
	readonly questions: readonly Question[];
	readonly requests: readonly PermissionRequest[];
	readonly pullRequest?: PullRequest;
}): FinishReport | undefined {
	const { run, workflow } = input;
	const state = run.state;
	if (state.kind === "running" || state.kind === "waiting") return undefined;
	const visits = run.workflow?.steps ?? [];
	const last = visits.at(-1);
	// A run that ran out of fix rounds records the visit it would have started, so a retry starts there. Nobody worked it.
	const worked =
		state.kind === "failed" && state.reason === "fix_rounds"
			? visits.slice(0, -1)
			: visits;
	const stepName = (id: StepId) => (workflow ? stepOf(workflow, id).name : id);
	const rounds = new Map<StepId, number>();
	const steps = worked.map((visit): ReportStep => {
		const round = (rounds.get(visit.step) ?? 0) + 1;
		rounds.set(visit.step, round);
		return {
			visit: visit.visit,
			step: { id: visit.step, name: stepName(visit.step) },
			round,
			agent: visit.agent,
			startedAt: visit.startedAt,
			endedAt: visit.handoff?.at ?? state.at,
			...(visit.report && { outcome: visit.report.outcome }),
		};
	});
	const visitsOf = new Map<StepId, number>();
	for (const visit of visits) {
		visitsOf.set(visit.step, (visitsOf.get(visit.step) ?? 0) + 1);
	}
	const fixRounds = Math.max(0, ...[...visitsOf.values()].map((n) => n - 1));
	const notes = worked.flatMap((visit): AgentNote[] =>
		visit.report
			? [
					{
						visit: visit.visit,
						stepId: visit.step,
						step: stepName(visit.step),
						agent: visit.agent,
						outcome: visit.report.outcome,
						note: visit.report.note,
					},
				]
			: [],
	);
	const entry = workflow?.entry ?? visits[0]?.step;
	const isEntry = (note: AgentNote) => note.stepId === entry;
	const summary = notes.findLast(isEntry);
	const agentFailed =
		state.kind === "failed" &&
		state.reason === "agent_failed" &&
		last?.report?.outcome === "failed" &&
		last.handoff !== undefined;
	const outcome: ReportOutcome =
		state.kind === "succeeded"
			? {
					kind: "finished",
					head: state.head,
					pullRequest: input.pullRequest ?? { state: "opening" },
				}
			: {
					kind: "blocked",
					reason: state.reason,
					...(!agentFailed && { message: state.message }),
				};
	return {
		runId: run.id,
		attempt: input.attempt,
		task: input.task,
		factory: input.factory,
		agent: run.agent,
		branch: run.branch,
		startedAt: run.startedAt,
		endedAt: state.at,
		outcome,
		steps,
		fixRounds,
		questions: input.questions,
		requests: input.requests,
		...(run.resumedFrom && { resumedFrom: run.resumedFrom }),
		lookBack: {
			...(summary && { summary }),
			verdicts: notes.filter((note) => !isEntry(note)),
		},
	};
}
