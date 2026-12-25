import { z } from "zod";
import { AgentId, type AgentSummary } from "../agents/model.ts";
import type { TaskId } from "../boards/model.ts";
import type { FactoryId } from "../factories/model.ts";
import { ProjectId, RepoKey, type RepoRef } from "../projects/model.ts";
import type { End, Outcome, StepId, WorkflowId } from "../workflows/model.ts";

export const RunId = z.uuid().brand<"RunId">();
export type RunId = z.infer<typeof RunId>;

/** Stored run rows keep parsing forever, so a reason is never renamed or removed. */
export const RunFailure = z.enum([
	"workspace_failed",
	"agent_failed",
	"interrupted",
	"cancelled",
	/** A step was about to be visited more times than the factory's fix rounds allow. */
	"fix_rounds",
]);
export type RunFailure = z.infer<typeof RunFailure>;

export const TranscriptPart = z.discriminatedUnion("kind", [
	z.strictObject({ kind: z.literal("text"), text: z.string() }),
	z.strictObject({ kind: z.literal("reasoning"), text: z.string() }),
	z.strictObject({
		kind: z.literal("tool_call"),
		callId: z.string().min(1),
		name: z.string().min(1),
		input: z.record(z.string(), z.unknown()),
	}),
	z.strictObject({
		kind: z.literal("tool_result"),
		callId: z.string().min(1),
		output: z.string(),
		isError: z.boolean(),
	}),
]);
export type TranscriptPart = z.infer<typeof TranscriptPart>;

export interface StoredTranscriptPart {
	readonly id: number;
	readonly part: TranscriptPart;
	readonly at: string;
	/** The step visit the part belongs to, for a run that follows a workflow. */
	readonly visit?: number;
}

/** Where a run went after a step visit, and the commit the visit left. */
export interface Handoff {
	readonly to: StepId | End;
	readonly head: string;
	readonly at: string;
}

/** One visit of one step in a run that follows a workflow. */
export interface RunStep {
	/** 0 for the run's first visit, counting up. */
	readonly visit: number;
	readonly step: StepId;
	/** The agent as it was when the visit started. */
	readonly agent: AgentSummary;
	readonly startedAt: string;
	/** The commit the visit started from. Unset on a run's first visit when the run started from the default branch. */
	readonly base?: string;
	/** What the step's agent reported with the report_outcome tool, once it has. */
	readonly report?: { readonly outcome: Outcome; readonly note: string };
	/** Set once the run left the step. */
	readonly handoff?: Handoff;
}

/**
 * A run starts `running` and ends `succeeded` or `failed` once. An ended run never changes.
 * Between the two it is `waiting` while a permission request of its agent has no answer.
 */
export type RunState =
	| { readonly kind: "running" }
	| { readonly kind: "waiting"; readonly since: string }
	| {
			readonly kind: "succeeded";
			/** The run branch's tip after the runtime's commit. */
			readonly head: string;
			readonly at: string;
	  }
	| {
			readonly kind: "failed";
			readonly reason: RunFailure;
			readonly message: string;
			readonly at: string;
	  };

export interface Run {
	readonly id: RunId;
	readonly projectId: ProjectId;
	/** The repo as it was when the run started. */
	readonly repo: RepoRef;
	/** The agent as it was when the run started. A run outlives a renamed or deleted agent. */
	readonly agent: AgentSummary;
	readonly brief: string;
	/** The run's own branch in Honeypot's clone. Honeypot pushes it to GitHub once a factory run succeeds, and never for a run started by hand. */
	readonly branch: string;
	/** The run's own worktree on the server's disk. It stays after the run ends. */
	readonly worktree: string;
	readonly state: RunState;
	readonly startedAt: string;
	/** The task and the factory, for a run that a factory's pickup started. A run started by hand has neither. */
	readonly task?: { readonly id: TaskId; readonly factoryId: FactoryId };
	/** The workflow the run follows and its step visits in order, for a factory run. The last visit is the run's step. */
	readonly workflow?: {
		readonly id: WorkflowId;
		readonly steps: readonly RunStep[];
	};
	/** The blocked run whose work this run carries on, for a run that a person's retry started. */
	readonly resumedFrom?: RunId;
}

/** A run that a factory's pickup starts for a task, with the project's repo and the agents already chosen. */
export interface TaskRun {
	readonly taskId: TaskId;
	readonly factoryId: FactoryId;
	readonly projectId: ProjectId;
	readonly repo: RepoRef;
	/** The agent a person assigned the task to. */
	readonly agent: AgentSummary;
	readonly brief: string;
	readonly workflowId: WorkflowId;
	/** The run's first visit: its step, the agent that staffs it, and the commit it starts from when it carries on a blocked run's work. */
	readonly first: {
		readonly step: StepId;
		readonly agent: AgentSummary;
		readonly base?: string;
	};
	readonly resumedFrom?: RunId;
}

export const NewRun = z.strictObject({
	projectId: ProjectId,
	agentId: AgentId,
	repo: RepoKey,
	brief: z.string().trim().min(1).max(100_000),
});
export type NewRun = z.infer<typeof NewRun>;

export function runBranch(id: RunId): string {
	return `honeypot/run-${id}`;
}
