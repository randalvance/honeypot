import type { FactoryDetail, ProjectSummary } from "@honeypot/server/api";
import {
	Button,
	Input,
	Label,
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
import { client, unwrap } from "@/lib/api";
import { factoryQueries } from "@/lib/queries";
import { FormError } from "@/projects/form-error";

const factoryMax = 5;
const allMax = 10;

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
	const allLimit = list.data?.limit;
	const saved = {
		on: factory.on,
		runLimit: factory.runLimit,
		allLimit: allLimit?.runLimit ?? 2,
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
					json: { on: draft.on, runLimit: draft.runLimit },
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

					<div className="rounded-lg border border-dashed px-3 py-2.5 text-xs text-muted-foreground">
						<p className="mb-1 font-medium">Later</p>
						<ul className="list-disc space-y-0.5 pl-4">
							<li>Pull requests from finished branches</li>
							<li>Steps and review loops</li>
						</ul>
					</div>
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

const clamp = (n: number, max: number) =>
	Number.isFinite(n) ? Math.min(max, Math.max(1, Math.round(n))) : 1;
