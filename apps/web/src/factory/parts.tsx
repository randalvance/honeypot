import type {
	AgentSummary,
	AskingAgent,
	FactoryId,
	FactoryState,
	FactoryTaskState,
	ProjectSummary,
	RunFailure,
} from "@honeypot/server/api";
import { Badge, Button, cn, toast } from "@primepaw/ui";
import { useMutation } from "@tanstack/react-query";
import { CircleAlertIcon, ShieldAlertIcon } from "lucide-react";
import type { ReactNode } from "react";
import { client, unwrap } from "@/lib/api";

export const factoryStateWords: Record<FactoryState, string> = {
	off: "Off",
	idle: "Idle",
	running: "Running",
	at_limit: "At its limit",
};

const factoryTone: Record<FactoryState, string> = {
	off: "border-dashed border-border text-muted-foreground",
	idle: "border-border text-foreground",
	running: "bg-info/15 text-foreground",
	at_limit: "border-warning/60 text-warning-foreground",
};

export function FactoryStateBadge({ state }: { state: FactoryState }) {
	return (
		<Badge
			variant="outline"
			className={factoryTone[state]}
			data-factory-state={state}
		>
			{state === "running" && (
				<span className="size-1.5 animate-pulse rounded-full bg-info" />
			)}
			{state === "at_limit" && <CircleAlertIcon />}
			{factoryStateWords[state]}
		</Badge>
	);
}

export const taskStateWords: Record<FactoryTaskState, string> = {
	queued: "Queued",
	in_flight: "In flight",
	waiting: "Waiting on you",
	blocked: "Blocked",
	finished: "Finished",
};

const taskTone: Record<FactoryTaskState, string> = {
	queued: "border-border text-muted-foreground",
	in_flight: "bg-info/15 text-foreground",
	waiting: "border-warning/60 text-warning-foreground",
	blocked: "bg-destructive/15 text-foreground",
	finished: "bg-success/15 text-foreground",
};

export function TaskStateBadge({
	state,
	children,
}: {
	state: FactoryTaskState;
	children?: ReactNode;
}) {
	return (
		<Badge variant="outline" className={cn(taskTone[state])}>
			{state === "in_flight" && (
				<span className="size-1.5 animate-pulse rounded-full bg-info" />
			)}
			{children ?? taskStateWords[state]}
		</Badge>
	);
}

export const failureWords: Record<RunFailure, string> = {
	workspace_failed: "The workspace failed",
	agent_failed: "The agent failed",
	interrupted: "Interrupted",
	cancelled: "Stopped",
};

export function useSetFactory(factoryId: FactoryId) {
	return useMutation({
		mutationFn: (json: { on?: boolean; runLimit?: number }) =>
			unwrap(
				client.api.factories[":factoryId"].$put({
					param: { factoryId },
					json,
				}),
			),
		onError: (error) => toast.error(error.message),
	});
}

/** "4 min", "1 h 10 min": how long something has been going. */
export function duration(since: string, now = Date.now()): string {
	const ms = Math.max(0, now - new Date(since).getTime());
	const minutes = Math.floor(ms / 60_000);
	if (minutes < 1) return `${Math.max(1, Math.floor(ms / 1000))} s`;
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.floor(minutes / 60);
	return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
}

export function slots(n: number): string {
	return n === 1 ? "1 slot" : `${n} slots`;
}

/** D5: the agents whose runs will stop and ask, with one click to allow an agent's edits in a project. */
export function AskingNotes({
	asking,
	projects,
	className,
}: {
	asking: readonly AskingAgent[];
	projects: readonly ProjectSummary[];
	className?: string;
}) {
	const allowEdits = useAllowEdits();
	if (asking.length === 0) return null;
	const projectName = (id: string) =>
		projects.find((project) => project.id === id)?.name ?? "this project";
	const commands = asking.filter((entry) => entry.command);
	return (
		<div
			role="note"
			aria-label="Agents that will ask"
			className={cn(
				"flex flex-col gap-1.5 border-b bg-warning/10 px-4 py-2 text-xs",
				className,
			)}
		>
			{asking.flatMap(({ agent, edit }) =>
				edit.map((projectId) => (
					<div
						key={`${agent.id}-${projectId}`}
						className="flex flex-wrap items-center gap-2"
					>
						<ShieldAlertIcon className="size-4 shrink-0 text-warning" />
						<span className="min-w-0 flex-1 basis-56">
							{agent.name} will stop and ask at its first edit in{" "}
							{projectName(projectId)}. The task holds its slot until you
							answer.
						</span>
						<Button
							size="sm"
							variant="outline"
							className="h-7 text-xs"
							disabled={allowEdits.isPending}
							onClick={() =>
								allowEdits.mutate({
									agent,
									projectId,
									projectName: projectName(projectId),
								})
							}
						>
							Allow {agent.name} to edit files in {projectName(projectId)}
						</Button>
					</div>
				)),
			)}
			{commands.length > 0 && (
				<p className="flex items-center gap-2">
					<ShieldAlertIcon className="size-4 shrink-0" />
					{listWords(commands.map((entry) => entry.agent.name))}{" "}
					{commands.length === 1 ? "asks" : "ask"} before each command, as{" "}
					{commands.length === 1 ? "its" : "their"} permissions say.
				</p>
			)}
		</div>
	);
}

function useAllowEdits() {
	return useMutation({
		mutationFn: ({
			agent,
			projectId,
		}: {
			agent: AgentSummary;
			projectId: string;
			projectName: string;
		}) =>
			unwrap(
				client.api.permissions.subjects[":subject"].rules.$post({
					param: { subject: agent.id },
					json: {
						effect: "allow",
						kind: "edit",
						pattern: "*",
						scope: {
							kind: "project",
							projectId: projectId as ProjectSummary["id"],
						},
					},
				}),
			),
		onSuccess: (_rule, { agent, projectName }) =>
			toast.success(`${agent.name} may edit files in ${projectName}`, {
				description:
					"A project rule, the same as Always allow on a request. Remove it on the agent's page, under Permissions.",
			}),
		onError: (error) => toast.error(error.message),
	});
}

const listWords = (names: readonly string[]) =>
	names.length < 2
		? (names[0] ?? "")
		: `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
