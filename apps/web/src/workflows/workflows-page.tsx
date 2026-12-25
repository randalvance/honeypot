import type { Workflow } from "@honeypot/server/api";
import { Badge, Skeleton } from "@primepaw/ui";
import { useQuery } from "@tanstack/react-query";
import { outcomeWord, stepName } from "@/factory/step-track";
import { workflowQueries } from "@/lib/queries";
import { FormError } from "@/projects/form-error";

/** Every stored workflow, read only: its steps in order, who staffs each, and where each outcome goes. */
export function WorkflowsPage() {
	const workflows = useQuery(workflowQueries.list());
	return (
		<div className="flex max-w-3xl flex-col gap-6">
			<div>
				<h1 className="font-heading text-2xl font-semibold">Workflows</h1>
				<p className="text-sm text-muted-foreground">
					How a factory moves each task between agents. Every factory runs the
					workflow below. Pick the review agent and the fix rounds in a
					factory's settings.
				</p>
			</div>
			<FormError error={workflows.error} />
			{!workflows.data ? (
				<Skeleton className="h-48" />
			) : (
				workflows.data.map((workflow) => (
					<WorkflowCard key={workflow.id} workflow={workflow} />
				))
			)}
		</div>
	);
}

function WorkflowCard({ workflow }: { workflow: Workflow }) {
	return (
		<section
			aria-labelledby={`workflow-${workflow.id}`}
			className="flex flex-col gap-4 rounded-xl border bg-card p-4"
		>
			<h2 id={`workflow-${workflow.id}`} className="text-base font-medium">
				{workflow.name}
			</h2>
			<ol className="flex flex-col gap-3">
				{workflow.steps.map((step, index) => (
					<li key={step.id} className="flex flex-col gap-1.5 border-l-2 pl-3">
						<div className="flex flex-wrap items-center gap-2">
							<span className="text-xs text-muted-foreground tabular-nums">
								{index + 1}
							</span>
							<h3 className="text-sm font-medium">{step.name}</h3>
							{step.id === workflow.entry && (
								<Badge variant="outline">Starts here</Badge>
							)}
							<span className="text-xs text-muted-foreground">
								{step.staff === "assignee"
									? "Staffed by the task's assigned agent"
									: "Staffed by the agent the factory picks, or the assigned agent"}
							</span>
						</div>
						<p className="text-sm whitespace-pre-wrap text-muted-foreground">
							{step.instructions}
						</p>
						<ul
							aria-label={`${step.name} outcomes`}
							className="flex flex-wrap gap-1.5"
						>
							{workflow.transitions
								.filter((transition) => transition.from === step.id)
								.map((transition) => (
									<li key={transition.outcome}>
										<Badge variant="secondary">
											{outcomeWord(transition.outcome)} →{" "}
											{transition.to === "done"
												? "finished"
												: transition.to === "failed"
													? "blocked"
													: stepName(workflow, transition.to)}
										</Badge>
									</li>
								))}
						</ul>
					</li>
				))}
			</ol>
		</section>
	);
}
