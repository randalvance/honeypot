import type {
	AgentSummary,
	FactoryTask,
	Outcome,
	Run,
	Step,
	StepId,
	Workflow,
} from "@honeypot/server/api";
import { cn } from "@primepaw/ui";
import {
	CircleIcon,
	CodeIcon,
	type LucideIcon,
	SearchCheckIcon,
} from "lucide-react";
import { Fragment } from "react";

type DotState =
	| "done"
	| "working"
	| "waiting"
	| "blocked"
	| "queued"
	| "upcoming";

const stepIcons: Partial<Record<string, LucideIcon>> = {
	implement: CodeIcon,
	review: SearchCheckIcon,
};

const dotTone: Record<DotState, string> = {
	done: "bg-secondary text-foreground",
	working: "bg-info text-white",
	waiting: "bg-warning text-[#1f1f1f]",
	blocked: "bg-destructive text-white",
	queued: "text-foreground ring-1 ring-inset ring-primary",
	upcoming: "text-muted-foreground opacity-70 ring-1 ring-inset ring-border",
};

const stateWords: Record<DotState, string> = {
	done: "done",
	working: "in progress",
	waiting: "waiting on you",
	blocked: "blocked",
	queued: "queued to carry on",
	upcoming: "not reached",
};

export const outcomeWords: Record<string, string> = {
	done: "done",
	approved: "approved",
	changes_requested: "changes requested",
	failed: "failed",
};

export function outcomeWord(outcome: Outcome | string): string {
	return outcomeWords[outcome] ?? outcome.replaceAll("_", " ");
}

/** Where a factory task is in its workflow: each step's state, the step it is at, and who staffs it. */
export interface TaskTrack {
	readonly steps: readonly { readonly step: Step; readonly state: DotState }[];
	/** What the track says in words, such as "Review, round 2 of 3". */
	readonly label: string;
	readonly agent?: AgentSummary;
}

export function stepName(workflow: Workflow, id: StepId): string {
	return workflow.steps.find((step) => step.id === id)?.name ?? id;
}

/** The visits of the run's current step, counting this one. */
export function roundOf(run: Run): number {
	const steps = run.workflow?.steps ?? [];
	const last = steps.at(-1);
	return last === undefined
		? 0
		: steps.filter((visit) => visit.step === last.step).length;
}

export function taskTrack(
	workflow: Workflow,
	entry: FactoryTask,
	fixRounds: number,
): TaskTrack | undefined {
	const { run } = entry;
	if (run === undefined || (entry.state === "queued" && !run.workflow)) {
		return {
			steps: workflow.steps.map((step) => ({ step, state: "upcoming" })),
			label: "Not started",
			...(entry.task.agent ? { agent: entry.task.agent } : {}),
		};
	}
	if (run.workflow === undefined) return undefined;
	const visits = run.workflow.steps;
	const last = visits.at(-1);
	const finished = run.state.kind === "succeeded";
	const left = new Set(
		visits.filter((visit) => visit.handoff).map((visit) => visit.step),
	);
	const current: DotState =
		entry.state === "waiting"
			? "waiting"
			: entry.state === "blocked"
				? "blocked"
				: entry.state === "queued"
					? "queued"
					: "working";
	const steps = workflow.steps.map((step) => ({
		step,
		state: (finished
			? left.has(step.id)
				? "done"
				: "upcoming"
			: step.id === last?.step
				? current
				: left.has(step.id)
					? "done"
					: "upcoming") as DotState,
	}));
	if (finished || last === undefined) {
		const report = visits.at(-1)?.report;
		return {
			steps,
			label: report ? `Finished · ${outcomeWord(report.outcome)}` : "Finished",
			...(last ? { agent: last.agent } : {}),
		};
	}
	const round = roundOf(run);
	const outOfRounds =
		run.state.kind === "failed" && run.state.reason === "fix_rounds";
	return {
		steps,
		label: outOfRounds
			? `${stepName(workflow, last.step)}, out of fix rounds`
			: `${stepName(workflow, last.step)}${round > 1 ? `, round ${round} of ${fixRounds + 1}` : ""}`,
		agent: last.agent,
	};
}

/** The workflow's steps as dots joined by lines, with the task's place in them. */
export function StepTrack({
	track,
	className,
}: {
	track: TaskTrack;
	className?: string;
}) {
	const at = track.steps.find(
		(entry) => entry.state !== "done" && entry.state !== "upcoming",
	);
	const label = at
		? `Step: ${track.label}, ${stateWords[at.state]}`
		: `Step: ${track.label}`;
	return (
		<span
			role="img"
			aria-label={label}
			className={cn("inline-flex items-center", className)}
		>
			{track.steps.map(({ step, state }, index) => {
				const Icon = stepIcons[step.id] ?? CircleIcon;
				return (
					<Fragment key={step.id}>
						{index > 0 && (
							<span
								aria-hidden="true"
								className={cn(
									"h-px w-1.5",
									state === "upcoming" ? "bg-border" : "bg-muted-foreground",
								)}
							/>
						)}
						<span
							aria-hidden="true"
							title={`${step.name}: ${stateWords[state]}`}
							data-step={step.id}
							data-step-state={state}
							className={cn(
								"inline-flex size-5 items-center justify-center rounded-full",
								dotTone[state],
							)}
						>
							<Icon className="size-3" />
						</span>
					</Fragment>
				);
			})}
		</span>
	);
}
