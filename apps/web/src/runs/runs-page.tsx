import type {
	AgentId,
	PermissionRequest,
	ProjectId,
	RepoKey,
	Run,
	RunId,
	RunState,
} from "@honeypot/server/api";
import {
	Badge,
	Button,
	Conversation,
	ConversationContent,
	ConversationScrollButton,
	Label,
	NativeSelect,
	NativeSelectOption,
	Shimmer,
	Textarea,
} from "@primepaw/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import {
	Link,
	Navigate,
	NavLink,
	Outlet,
	useNavigate,
	useParams,
} from "react-router";
import { TranscriptParts } from "@/components/transcript-parts";
import { ApiRequestError, client, unwrap } from "@/lib/api";
import {
	agentQueries,
	permissionQueries,
	projectQueries,
	runKeys,
	runQueries,
} from "@/lib/queries";
import { useConflictNotice } from "@/permissions/conflict-notice";
import { RequestCard } from "@/permissions/request-card";
import { decisionNotes } from "@/permissions/words";

function stateLabel(state: RunState): string {
	return state.kind === "waiting" ? "waiting for you" : state.kind;
}

import { FormError } from "@/projects/form-error";
import { repoKey } from "@/projects/repos";

const runStateVariant: Record<
	RunState["kind"],
	"default" | "secondary" | "destructive"
> = {
	running: "default",
	waiting: "default",
	succeeded: "secondary",
	failed: "destructive",
};

export function RunsPage() {
	const runs = useQuery(runQueries.list());

	return (
		<div className="flex h-[calc(100svh-6rem)] gap-6">
			<aside className="flex w-80 shrink-0 flex-col gap-4 border-r pr-4">
				<h1 className="font-heading text-2xl font-semibold">Runs</h1>
				<p className="text-sm text-muted-foreground">
					Runs you start here work one brief. A factory starts runs for a
					board's tasks by itself.
				</p>
				<StartRunForm />
				<FormError error={runs.error} />
				<div className="min-h-0 flex-1 overflow-y-auto">
					{runs.data?.length === 0 && (
						<p className="text-sm text-muted-foreground">No runs yet.</p>
					)}
					<ul aria-label="Runs" className="flex flex-col gap-1">
						{runs.data?.map((run) => (
							<RunListItem key={run.id} run={run} />
						))}
					</ul>
				</div>
			</aside>
			<div className="flex min-w-0 flex-1 flex-col">
				<Outlet />
			</div>
		</div>
	);
}

function StartRunForm() {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const projects = useQuery(projectQueries.list());
	const agents = useQuery(agentQueries.agents.list());
	const [projectId, setProjectId] = useState("");
	const [repo, setRepo] = useState("");
	const [agentId, setAgentId] = useState("");
	const [brief, setBrief] = useState("");

	const effectiveProjectId = projectId || projects.data?.[0]?.id || "";
	const selectedProject = projects.data?.find(
		(project) => project.id === effectiveProjectId,
	);
	const repos = selectedProject?.repos ?? [];
	const effectiveRepo = repos.some((item) => repoKey(item) === repo)
		? repo
		: repos[0]
			? repoKey(repos[0])
			: "";
	const effectiveAgentId = agentId || agents.data?.[0]?.id || "";

	const startRun = useMutation({
		mutationFn: async () =>
			(
				await unwrap(
					client.api.runs.$post({
						json: {
							projectId: effectiveProjectId as ProjectId,
							agentId: effectiveAgentId as AgentId,
							repo: effectiveRepo as RepoKey,
							brief: brief.trim(),
						},
					}),
				)
			).run,
		onSuccess: (run) => {
			setBrief("");
			queryClient.setQueryData(runKeys.detail(run.id), run);
			void queryClient.invalidateQueries({ queryKey: runKeys.list });
			void navigate(`/runs/${run.id}`);
		},
	});

	const submit = (event: FormEvent) => {
		event.preventDefault();
		if (
			!effectiveProjectId ||
			!effectiveRepo ||
			!effectiveAgentId ||
			!brief.trim()
		) {
			return;
		}
		startRun.mutate();
	};

	return (
		<form
			onSubmit={submit}
			className="flex flex-col gap-2.5 rounded-lg border p-3"
		>
			<h2 className="font-heading text-sm font-semibold">Start run</h2>
			<div className="flex flex-col gap-1">
				<Label htmlFor="run-project">Project</Label>
				<NativeSelect
					id="run-project"
					size="sm"
					className="w-full"
					value={effectiveProjectId}
					onChange={(event) => {
						setProjectId(event.target.value);
						setRepo("");
					}}
				>
					{!projects.data?.length && (
						<NativeSelectOption value="">No projects</NativeSelectOption>
					)}
					{projects.data?.map((project) => (
						<NativeSelectOption key={project.id} value={project.id}>
							{project.name}
						</NativeSelectOption>
					))}
				</NativeSelect>
			</div>
			<div className="flex flex-col gap-1">
				<Label htmlFor="run-repo">Repo</Label>
				<NativeSelect
					id="run-repo"
					size="sm"
					className="w-full"
					value={effectiveRepo}
					onChange={(event) => setRepo(event.target.value)}
				>
					{repos.length === 0 && (
						<NativeSelectOption value="">No repos</NativeSelectOption>
					)}
					{repos.map((item) => {
						const key = repoKey(item);
						return (
							<NativeSelectOption key={key} value={key}>
								{key}
							</NativeSelectOption>
						);
					})}
				</NativeSelect>
			</div>
			<div className="flex flex-col gap-1">
				<Label htmlFor="run-agent">Agent</Label>
				<NativeSelect
					id="run-agent"
					size="sm"
					className="w-full"
					value={effectiveAgentId}
					onChange={(event) => setAgentId(event.target.value)}
				>
					{!agents.data?.length && (
						<NativeSelectOption value="">No agents</NativeSelectOption>
					)}
					{agents.data?.map((agent) => (
						<NativeSelectOption key={agent.id} value={agent.id}>
							{agent.name}
						</NativeSelectOption>
					))}
				</NativeSelect>
			</div>
			<div className="flex flex-col gap-1">
				<Label htmlFor="run-brief">Brief</Label>
				<Textarea
					id="run-brief"
					rows={2}
					placeholder="Describe the work…"
					value={brief}
					onChange={(event) => setBrief(event.target.value)}
				/>
			</div>
			<FormError error={startRun.error} />
			<Button
				type="submit"
				size="sm"
				disabled={
					startRun.isPending ||
					!effectiveProjectId ||
					!effectiveRepo ||
					!effectiveAgentId ||
					!brief.trim()
				}
			>
				Start run
			</Button>
		</form>
	);
}

function RunListItem({ run }: { run: Run }) {
	return (
		<li>
			<NavLink
				to={`/runs/${run.id}`}
				className="flex flex-col gap-1 rounded-md px-2.5 py-2 text-sm transition-colors hover:bg-muted/60 aria-[current=page]:bg-muted"
			>
				<div className="flex items-center justify-between gap-2">
					<span className="truncate font-medium">{run.agent.name}</span>
					<Badge
						variant={runStateVariant[run.state.kind]}
						className="h-4 px-1.5 text-[10px]"
					>
						{stateLabel(run.state)}
					</Badge>
				</div>
				<span className="truncate text-xs text-muted-foreground">
					{run.brief}
				</span>
			</NavLink>
		</li>
	);
}

export function RunsIndex() {
	return (
		<p className="text-muted-foreground">
			Select a run or start one to watch its transcript.
		</p>
	);
}

export function RunDetail() {
	const runId = useParams().runId as RunId | undefined;
	if (!runId) return <Navigate to="/runs" replace />;
	return <RunDetailView key={runId} runId={runId} />;
}

function RunDetailView({ runId }: { runId: RunId }) {
	const queryClient = useQueryClient();
	const run = useQuery(runQueries.detail(runId));
	const parts = useQuery(runQueries.parts(runId));
	const requests = useQuery(permissionQueries.ofRun(runId));
	const { notice, onConflict } = useConflictNotice();
	const decisions = useQuery(
		permissionQueries.decisions({ runId, limit: 200 }),
	);
	const cancelRun = useMutation({
		mutationFn: async () =>
			(
				await unwrap(
					client.api.runs[":runId"].cancel.$post({
						param: { runId },
					}),
				)
			).run,
		onSuccess: (updated) => {
			queryClient.setQueryData(runKeys.detail(runId), updated);
			void queryClient.invalidateQueries({ queryKey: runKeys.list });
		},
	});

	if (run.error instanceof ApiRequestError && run.error.status === 404) {
		return <Navigate to="/runs" replace />;
	}
	if (run.error) return <FormError error={run.error} />;
	if (!run.data) return <p className="text-muted-foreground">Loading…</p>;

	const current = run.data;
	const isWaiting = current.state.kind === "waiting";
	const isRunning = current.state.kind === "running" || isWaiting;
	const waiting = (requests.data as PermissionRequest[] | undefined)?.find(
		(request) => request.state.kind === "waiting",
	);
	const notes = decisionNotes(decisions.data ?? []);
	const transcriptParts = parts.data?.map((entry) => entry.part) ?? [];

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4">
			<header className="flex flex-col gap-2 border-b pb-3">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div className="flex flex-wrap items-center gap-2">
						<h2 className="font-heading text-lg font-semibold">
							{current.agent.name}
						</h2>
						<Badge variant={runStateVariant[current.state.kind]}>
							{stateLabel(current.state)}
						</Badge>
					</div>
					{isRunning && (
						<Button
							type="button"
							variant="destructive"
							size="sm"
							disabled={cancelRun.isPending}
							onClick={() => cancelRun.mutate()}
						>
							Cancel run
						</Button>
					)}
				</div>
				{current.task && (
					<Link
						to={`/factory/${current.task.factoryId}/tasks/${current.task.id}`}
						className="text-sm text-link hover:underline"
					>
						A factory started this run for a task. See the task in its factory
					</Link>
				)}
				<p className="text-sm whitespace-pre-wrap">{current.brief}</p>
				<div className="flex flex-wrap items-center gap-3 font-mono text-xs text-muted-foreground">
					<span>{repoKey(current.repo)}</span>
					<span>{current.branch}</span>
					{current.state.kind === "succeeded" && (
						<span>commit {current.state.head.slice(0, 7)}</span>
					)}
				</div>
				{current.state.kind === "failed" && (
					<p role="alert" className="text-sm text-destructive">
						{current.state.reason}: {current.state.message}
					</p>
				)}
				<FormError error={cancelRun.error ?? parts.error} />
				{notice}
			</header>
			<Conversation className="min-h-0 flex-1">
				<ConversationContent className="mx-auto w-full max-w-3xl gap-4 px-2 py-4">
					{transcriptParts.length > 0 ? (
						<TranscriptParts
							parts={transcriptParts}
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
						/>
					)}
				</ConversationContent>
				<ConversationScrollButton />
			</Conversation>
		</div>
	);
}
