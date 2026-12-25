import type {
	AllFactoriesLimit,
	FactoryDetail,
	LedgerEntry,
} from "@honeypot/server/api";
import { Skeleton } from "@primepaw/ui";
import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { ticketRef } from "@/boards/parts";
import { failureWords, slots, TaskStateBadge } from "@/factory/parts";
import {
	outcomeWord,
	StepTrack,
	stepName,
	taskTrack,
} from "@/factory/step-track";
import { factoryQueries } from "@/lib/queries";
import { FormError } from "@/projects/form-error";

/** The factory at a glance: what is at work, what waits on the owner, and a ledger of what happened. */
export function FactoryOverview({
	factory,
	allLimit,
}: {
	factory: FactoryDetail;
	allLimit?: AllFactoriesLimit;
}) {
	const ledger = useQuery(factoryQueries.ledger(factory.id));
	const base = `/factory/${factory.id}`;
	const first = (state: "waiting" | "blocked") =>
		factory.tasks.find((entry) => entry.state === state);
	const waiting = first("waiting");
	const blocked = first("blocked");
	const cards: {
		label: string;
		value: ReactNode;
		note?: ReactNode;
	}[] = [
		{
			label: "In flight",
			value: (
				<>
					{factory.live}
					<span className="text-base text-muted-foreground">
						{" "}
						/ {factory.runLimit}
					</span>
				</>
			),
			note: `${slots(factory.runLimit)} · ${factory.counts.in_flight} working, ${factory.counts.waiting} waiting on you${allLimit ? ` · ${allLimit.live} of ${allLimit.runLimit} across all factories` : ""}`,
		},
		{
			label: "Waiting on you",
			value: factory.counts.waiting,
			note: waiting && (
				<Link
					to={`${base}/tasks/${waiting.task.id}`}
					className="hover:underline"
				>
					{ticketRef(waiting.task)} {waiting.task.title}
				</Link>
			),
		},
		{
			label: "Blocked",
			value: factory.counts.blocked,
			note: blocked && (
				<Link
					to={`${base}/tasks/${blocked.task.id}`}
					className="hover:underline"
				>
					{ticketRef(blocked.task)} {blocked.task.title}
				</Link>
			),
		},
		{ label: "Queued", value: factory.counts.queued },
		{ label: "Finished", value: factory.counts.finished },
	];

	return (
		<div className="min-h-0 flex-1 overflow-y-auto">
			<div className="mx-auto flex max-w-5xl flex-col gap-6 p-4">
				<ul
					aria-label="Counts"
					className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
				>
					{cards.map((card) => (
						<li
							key={card.label}
							className="flex flex-col gap-1 rounded-xl border bg-card p-4"
						>
							<span className="text-xs text-muted-foreground">
								{card.label}
							</span>
							<span className="font-heading text-2xl font-semibold tabular-nums">
								{card.value}
							</span>
							{card.note && (
								<span className="text-xs text-muted-foreground">
									{card.note}
								</span>
							)}
						</li>
					))}
				</ul>

				<section aria-labelledby="tasks-title" className="flex flex-col gap-2">
					<h2 id="tasks-title" className="text-sm font-medium">
						Tasks
					</h2>
					{factory.tasks.length === 0 ? (
						<p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
							No tasks yet. Assign an agent to a ready task on the board.
						</p>
					) : (
						<table aria-labelledby="tasks-title" className="w-full text-sm">
							<thead className="text-left text-xs text-muted-foreground">
								<tr className="border-b">
									<th scope="col" className="py-2 pr-3 font-medium">
										Task
									</th>
									<th scope="col" className="py-2 pr-3 font-medium">
										Agent and step
									</th>
									<th scope="col" className="py-2 font-medium">
										State
									</th>
								</tr>
							</thead>
							<tbody>
								{factory.tasks.map((entry) => {
									const track = taskTrack(
										factory.workflow,
										entry,
										factory.fixRounds,
									);
									const agent =
										track?.agent ?? entry.run?.agent ?? entry.task.agent;
									return (
										<tr key={entry.task.id} className="border-b last:border-0">
											<td className="py-2 pr-3">
												<Link
													to={`${base}/tasks/${entry.task.id}`}
													className="hover:underline"
												>
													<span className="font-mono text-xs text-muted-foreground">
														{ticketRef(entry.task)}
													</span>{" "}
													{entry.task.title}
												</Link>
											</td>
											<td className="py-2 pr-3">
												<span className="flex flex-wrap items-center gap-2 text-xs">
													{track && <StepTrack track={track} />}
													<span>
														{agent?.name ?? "No agent"}
														{track ? ` · ${track.label}` : ""}
													</span>
												</span>
											</td>
											<td className="py-2">
												<TaskStateBadge state={entry.state} />
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					)}
				</section>

				<section aria-labelledby="ledger-title" className="flex flex-col gap-2">
					<h2 id="ledger-title" className="text-sm font-medium">
						Factory ledger
					</h2>
					<p className="text-xs text-muted-foreground">
						What the factory and you did, newest first.
					</p>
					<FormError error={ledger.error} />
					{!ledger.data ? (
						<Skeleton className="h-32" />
					) : ledger.data.length === 0 ? (
						<p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">
							Nothing has happened yet. Turn the factory on to start its queue.
						</p>
					) : (
						<table aria-labelledby="ledger-title" className="w-full text-sm">
							<thead className="text-left text-xs text-muted-foreground">
								<tr className="border-b">
									<th scope="col" className="w-44 py-2 pr-3 font-medium">
										When
									</th>
									<th scope="col" className="py-2 font-medium">
										What happened
									</th>
								</tr>
							</thead>
							<tbody>
								{ledger.data.map((entry, index) => (
									<tr
										// The ledger has no ids, and its order only grows at the top.
										key={`${entry.at}-${entry.kind}-${index}`}
										className="border-b last:border-0"
									>
										<td className="py-2 pr-3 align-top text-xs whitespace-nowrap text-muted-foreground">
											<time dateTime={entry.at}>{when(entry.at)}</time>
										</td>
										<td className="py-2">
											<LedgerLine entry={entry} base={base} factory={factory} />
										</td>
									</tr>
								))}
							</tbody>
						</table>
					)}
				</section>
			</div>
		</div>
	);
}

function LedgerLine({
	entry,
	base,
	factory,
}: {
	entry: LedgerEntry;
	base: string;
	factory: FactoryDetail;
}) {
	switch (entry.kind) {
		case "switched":
			return entry.on ? (
				<>You turned the factory on.</>
			) : (
				<>
					You turned the factory off. Runs at work finish; nothing new starts.
				</>
			);
		case "paused":
			return entry.paused ? (
				<>You paused every factory.</>
			) : (
				<>You resumed every factory.</>
			);
	}
	const task = (
		<Link to={`${base}/tasks/${entry.task.id}`} className="hover:underline">
			<span className="font-mono text-xs">{entry.task.ref}</span>{" "}
			{entry.task.title}
		</Link>
	);
	switch (entry.kind) {
		case "started":
			return (
				<>
					Picked up {task} for {entry.agent.name}.
				</>
			);
		case "finished":
			return <>{task} finished on its branch.</>;
		case "blocked":
			return (
				<>
					{task} is blocked: {failureWords[entry.reason].toLowerCase()}.
				</>
			);
		case "retried":
			return <>You retried {task}. It went first in the queue.</>;
		case "taken_out":
			return <>You took {task} out of the factory.</>;
		case "handoff": {
			const from = stepName(factory.workflow, entry.from);
			return (
				<>
					{entry.agent.name} reported {task} {outcomeWord(entry.outcome)} in{" "}
					{from}
					{entry.to === "done"
						? ", and it finished."
						: entry.to === "failed"
							? ", and it stopped."
							: `, and handed it to ${stepName(factory.workflow, entry.to)}.`}
				</>
			);
		}
	}
}

function when(at: string): string {
	return new Date(at).toLocaleString(undefined, {
		dateStyle: "medium",
		timeStyle: "short",
	});
}
