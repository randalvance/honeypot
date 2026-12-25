import { and, eq } from "drizzle-orm";
import type { Reader } from "../../db.ts";
import type { AgentSummary } from "../agents/model.ts";
import { agents } from "../agents/schema.ts";
import { defaultFixRounds, type Step } from "../workflows/model.ts";
import type { FactoryId } from "./model.ts";
import { factories, factoryStepAgents } from "./schema.ts";

/** The agent that staffs the step in the factory's runs: the task's assignee, or the agent the factory names for a step it staffs. */
export function stepAgent(
	read: Reader,
	factoryId: FactoryId,
	step: Step,
	assignee: AgentSummary,
): AgentSummary {
	if (step.staff === "assignee") return assignee;
	return (
		read
			.select({ id: agents.id, name: agents.name })
			.from(factoryStepAgents)
			.innerJoin(agents, eq(agents.id, factoryStepAgents.agentId))
			.where(
				and(
					eq(factoryStepAgents.factoryId, factoryId),
					eq(factoryStepAgents.stepId, step.id),
				),
			)
			.get() ?? assignee
	);
}

/** How many times a review may send work back in the factory's runs. A deleted factory's runs keep the default. */
export function fixRoundsOf(read: Reader, factoryId: FactoryId): number {
	return (
		read
			.select({ fixRounds: factories.fixRounds })
			.from(factories)
			.where(eq(factories.id, factoryId))
			.get()?.fixRounds ?? defaultFixRounds
	);
}
