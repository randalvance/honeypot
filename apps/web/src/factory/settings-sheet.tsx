import type {
	AgentId,
	FactoryDetail,
	ProjectSummary,
	StepId,
} from "@honeypot/server/api";
import {
	Button,
	Input,
	Label,
	NativeSelect,
	NativeSelectOption,
	Sheet,
	SheetContent,
	SheetDescription,
	SheetFooter,
	SheetHeader,
	SheetTitle,
	Switch,
	toast,
} from "@primepaw/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { AskingNotes } from "@/factory/parts";
import { outcomeWord, stepName } from "@/factory/step-track";
import { client, unwrap } from "@/lib/api";
import { agentQueries, factoryQueries } from "@/lib/queries";
import { FormError } from "@/projects/form-error";

const factoryMax = 5;
const allMax = 10;
const fixRoundsMax = 10;

export function FactorySettingsSheet({
	factory,
	projects,
	open,
	onOpenChange,
}: {
	factory: FactoryDetail;
	projects: readonly ProjectSummary[];
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const id = useId();
	const list = useQuery(factoryQueries.list());
	const agents = useQuery(agentQueries.agents.list());
	const allLimit = list.data?.limit;
	const { workflow } = factory;
	const saved = {
		on: factory.on,
		runLimit: factory.runLimit,
		allLimit: allLimit?.runLimit ?? 2,
		fixRounds: factory.fixRounds,
		stepAgents: Object.fromEntries(
			workflow.steps
				.filter((step) => step.staff === "factory")
				.map((step): [StepId, AgentId | null] => [
					step.id,
					factory.stepAgents[step.id]?.id ?? null,
				]),
		),
	};
	const [draft, setDraft] = useState(saved);
	// Start from what is saved each time the sheet opens.
	useEffect(() => {
		if (open) setDraft(saved);
	}, [open, allLimit?.runLimit]);

	const save = useMutation({
		mutationFn: async () => {
			await unwrap(
				client.api.factories[":factoryId"].$put({
					param: { factoryId: factory.id },
					json: {
						on: draft.on,
						runLimit: draft.runLimit,
						fixRounds: draft.fixRounds,
						stepAgents: Object.fromEntries(
							Object.entries(draft.stepAgents).filter(
								([step, agent]) => saved.stepAgents[step as StepId] !== agent,
							),
						),
					},
				}),
			);
			if (draft.allLimit !== saved.allLimit) {
				await unwrap(
					client.api.factories.limit.$put({
						json: { runLimit: draft.allLimit },
					}),
				);
			}
		},
		onSuccess: () => {
			toast.success("Factory settings saved");
			onOpenChange(false);
		},
	});

	return (
		<Sheet open={open} onOpenChange={onOpenChange}>
			<SheetContent className="w-full gap-0 data-[side=right]:sm:max-w-md">
				<SheetHeader className="border-b">
					<SheetTitle>Factory settings</SheetTitle>
					<SheetDescription>
						{factory.board.name} · one factory per board
					</SheetDescription>
				</SheetHeader>

				<div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-4">
					<div className="flex items-start gap-3">
						<Switch
							id={`${id}-on`}
							checked={draft.on}
							onCheckedChange={(on) => setDraft((d) => ({ ...d, on }))}
						/>
						<div>
							<Label htmlFor={`${id}-on`}>On</Label>
							<p className="text-xs text-muted-foreground">
								While it is on, the factory starts a run for each task on the
								board that you assigned to an agent, whose issue is open, and
								that sits in the ready column. Off lets runs at work finish and
								starts nothing new.
							</p>
						</div>
					</div>

					<div className="grid grid-cols-2 gap-3">
						<div className="space-y-1.5">
							<Label htmlFor={`${id}-limit`}>Runs at once, this factory</Label>
							<Input
								id={`${id}-limit`}
								type="number"
								min={1}
								max={factoryMax}
								value={draft.runLimit}
								onChange={(event) =>
									setDraft((d) => ({
										...d,
										runLimit: clamp(Number(event.target.value), factoryMax),
									}))
								}
							/>
						</div>
						<div className="space-y-1.5">
							<Label htmlFor={`${id}-all`}>Runs at once, all factories</Label>
							<Input
								id={`${id}-all`}
								type="number"
								min={1}
								max={allMax}
								value={draft.allLimit}
								onChange={(event) =>
									setDraft((d) => ({
										...d,
										allLimit: clamp(Number(event.target.value), allMax),
									}))
								}
							/>
						</div>
						<p className="col-span-2 text-xs text-muted-foreground">
							A run counts while it works or waits on you.
							{allLimit &&
								` ${allLimit.live} of ${allLimit.runLimit} are counted now.`}{" "}
							Each run is a Claude session on your key or login.
						</p>
					</div>

					<div className="space-y-1.5">
						<p className="text-xs font-medium text-muted-foreground">
							Permissions
						</p>
						{factory.asking.length === 0 ? (
							<p className="text-xs text-muted-foreground">
								No agent of a queued or live task will stop to ask before an
								edit or a command.
							</p>
						) : (
							<AskingNotes
								asking={factory.asking}
								projects={projects}
								className="rounded-md border"
							/>
						)}
						<p className="text-xs text-muted-foreground">
							Each agent keeps its own levels. A rule saved here is a project
							rule, the same as Always allow on a request, and is saved at once,
							without Save.
						</p>
					</div>

					<p className="text-xs text-muted-foreground">
						While the factory is on, its board syncs from GitHub every 10
						minutes by itself. Pause all factories is on the Factory page.
					</p>

					<section aria-labelledby={`${id}-steps`} className="space-y-2">
						<div>
							<h3 id={`${id}-steps`} className="text-sm font-medium">
								Steps
							</h3>
							<p className="text-xs text-muted-foreground">
								Each task goes through these steps of {workflow.name}, in order.
								The agent you assign a task to implements it. Pick who reviews.
							</p>
						</div>
						<table className="w-full text-sm">
							<thead className="text-left text-xs text-muted-foreground">
								<tr className="border-b">
									<th scope="col" className="py-1.5 pr-2 font-medium">
										Step
									</th>
									<th scope="col" className="py-1.5 pr-2 font-medium">
										Agent
									</th>
									<th scope="col" className="py-1.5 font-medium">
										Then
									</th>
								</tr>
							</thead>
							<tbody>
								{workflow.steps.map((step) => (
									<tr
										key={step.id}
										className="border-b align-top last:border-0"
									>
										<th scope="row" className="py-2 pr-2 font-medium">
											{step.name}
										</th>
										<td className="py-2 pr-2">
											{step.staff === "assignee" ? (
												<span className="text-xs text-muted-foreground">
													The task's assigned agent
												</span>
											) : (
												<NativeSelect
													size="sm"
													aria-label={`Agent for ${step.name}`}
													value={draft.stepAgents[step.id] ?? ""}
													onChange={(event) => {
														const agentId = (event.target.value ||
															null) as AgentId | null;
														setDraft((d) => ({
															...d,
															stepAgents: {
																...d.stepAgents,
																[step.id]: agentId,
															},
														}));
													}}
												>
													<NativeSelectOption value="">
														The task's assigned agent
													</NativeSelectOption>
													{agents.data?.map((agent) => (
														<NativeSelectOption key={agent.id} value={agent.id}>
															{agent.name}
														</NativeSelectOption>
													))}
												</NativeSelect>
											)}
										</td>
										<td className="py-2 text-xs text-muted-foreground">
											<ul className="space-y-0.5">
												{workflow.transitions
													.filter((transition) => transition.from === step.id)
													.map((transition) => (
														<li key={transition.outcome}>
															{outcomeWord(transition.outcome)} →{" "}
															{transition.to === "done"
																? "finished"
																: transition.to === "failed"
																	? "blocked"
																	: stepName(workflow, transition.to)}
														</li>
													))}
											</ul>
										</td>
									</tr>
								))}
							</tbody>
						</table>
						<div className="space-y-1.5">
							<Label htmlFor={`${id}-fix-rounds`}>
								Fix rounds before Blocked
							</Label>
							<Input
								id={`${id}-fix-rounds`}
								type="number"
								min={0}
								max={fixRoundsMax}
								className="w-24"
								value={draft.fixRounds}
								onChange={(event) =>
									setDraft((d) => ({
										...d,
										fixRounds: clamp(
											Number(event.target.value),
											fixRoundsMax,
											0,
										),
									}))
								}
							/>
							<p className="text-xs text-muted-foreground">
								How many times a review may send a task back. One more and the
								task is blocked with the reason, so a review loop always ends.
								Retry carries on from the last handoff with fresh rounds.
							</p>
						</div>
					</section>

					<FormError error={save.error} />
				</div>

				<SheetFooter className="flex-row justify-end border-t">
					<Button variant="outline" onClick={() => onOpenChange(false)}>
						Cancel
					</Button>
					<Button disabled={save.isPending} onClick={() => save.mutate()}>
						Save
					</Button>
				</SheetFooter>
			</SheetContent>
		</Sheet>
	);
}

const clamp = (n: number, max: number, min = 1) =>
	Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : min;
