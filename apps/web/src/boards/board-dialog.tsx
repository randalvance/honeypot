import type {
	Board,
	ProjectId,
	ProjectSummary,
	StatusLabels,
	TaskStatus,
} from "@honeypot/server/api";
import {
	Button,
	Checkbox,
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	FieldLabel,
	Input,
} from "@primepaw/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import { FolderIcon, XIcon } from "lucide-react";
import { useId, useState } from "react";
import {
	GithubMark,
	issueRepo,
	nothingToSync,
	statusLabel,
	suggestedStatusLabels,
	taskStatuses,
	unsyncedFolders,
} from "@/boards/parts";
import { client, unwrap } from "@/lib/api";
import { boardQueries, projectQueries } from "@/lib/queries";
import { FormError } from "@/projects/form-error";

interface Draft {
	name: string;
	projectIds: ProjectId[];
	statusLabels: StatusLabels;
}

/** Name a board, link it to projects, and say which labels name each column. Used for both New and Edit. */
export function BoardDialog({
	board,
	onClose,
	onSaved,
}: {
	/** Unset for a new board. */
	board?: Board;
	onClose: () => void;
	onSaved?: (board: Board) => void;
}) {
	const id = useId();
	const projects = useQuery(projectQueries.list());
	const [draft, setDraft] = useState<Draft>({
		name: board?.name ?? "",
		projectIds: board ? [...board.projectIds] : [],
		statusLabels: board?.statusLabels ?? suggestedStatusLabels,
	});
	const patch = (change: Partial<Draft>) =>
		setDraft((current) => ({ ...current, ...change }));
	const save = useMutation({
		mutationFn: async () => {
			const json = { ...draft, name: draft.name.trim() };
			const saved = board
				? await unwrap(
						client.api.boards[":boardId"].$put({
							param: { boardId: board.id },
							json,
						}),
					)
				: await unwrap(client.api.boards.$post({ json }));
			return saved.board;
		},
		onSuccess: (saved) => {
			onSaved?.(saved);
			onClose();
		},
	});
	const linked = (projects.data ?? []).filter((project) =>
		draft.projectIds.includes(project.id),
	);
	const noGithub = linked.length > 0 && nothingToSync(linked);
	const valid = draft.name.trim() !== "" && draft.projectIds.length > 0;

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-xl">
				<form
					className="contents"
					onSubmit={(event) => {
						event.preventDefault();
						if (valid && !save.isPending) save.mutate();
					}}
				>
					<DialogHeader>
						<DialogTitle>{board ? "Edit board" : "New board"}</DialogTitle>
						<DialogDescription>
							A board shows the GitHub issues of the projects you link, as
							tickets.
						</DialogDescription>
					</DialogHeader>
					<div className="space-y-5">
						<div className="space-y-1.5">
							<FieldLabel htmlFor={`${id}-name`}>Name</FieldLabel>
							<Input
								id={`${id}-name`}
								value={draft.name}
								onChange={(event) => patch({ name: event.target.value })}
								placeholder="Storefront launch"
								autoFocus
							/>
						</div>
						<fieldset className="space-y-1.5">
							<legend className="text-xs font-medium text-muted-foreground">
								Linked projects
							</legend>
							<FormError error={projects.error} />
							{projects.data?.length === 0 && (
								<p className="text-xs text-muted-foreground">
									There are no projects yet. Create one under Projects first.
								</p>
							)}
							<ul className="divide-y rounded-lg border">
								{projects.data?.map((project) => (
									<ProjectRow
										key={project.id}
										id={`${id}-${project.id}`}
										project={project}
										checked={draft.projectIds.includes(project.id)}
										onChange={(on) =>
											patch({
												projectIds: on
													? [...draft.projectIds, project.id]
													: draft.projectIds.filter((x) => x !== project.id),
											})
										}
									/>
								))}
							</ul>
							{draft.projectIds.length === 0 && (
								<p className="text-xs text-muted-foreground">
									Link at least one project.
								</p>
							)}
							{noGithub && (
								<p className="text-xs text-muted-foreground">
									None of the linked projects has a GitHub repo, or a local repo
									whose origin remote is one, so this board stays empty until
									one does.
								</p>
							)}
						</fieldset>
						<StatusLabelsField
							id={`${id}-labels`}
							value={draft.statusLabels}
							projectIds={draft.projectIds}
							onChange={(statusLabels) => patch({ statusLabels })}
						/>
					</div>
					<FormError error={save.error} />
					<DialogFooter>
						<DialogClose asChild>
							<Button type="button" variant="outline">
								Cancel
							</Button>
						</DialogClose>
						<Button type="submit" disabled={!valid || save.isPending}>
							{board ? "Save" : "Create board"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}

function ProjectRow({
	id,
	project,
	checked,
	onChange,
}: {
	id: string;
	project: ProjectSummary;
	checked: boolean;
	onChange: (checked: boolean) => void;
}) {
	return (
		<li>
			<label
				htmlFor={id}
				className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-accent/50"
			>
				<Checkbox
					id={id}
					checked={checked}
					onCheckedChange={(on) => onChange(on === true)}
					className="mt-0.5"
				/>
				<span className="min-w-0 flex-1 space-y-1">
					<span className="block text-sm font-medium">{project.name}</span>
					<span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
						{project.repos.map((repo) =>
							repo.kind === "github" ? (
								<span
									key={`${repo.owner}/${repo.name}`}
									className="inline-flex items-center gap-1"
								>
									<GithubMark className="size-3" />
									{repo.owner}/{repo.name}
								</span>
							) : (
								<span
									key={repo.path}
									className="inline-flex items-center gap-1"
								>
									<FolderIcon aria-hidden="true" className="size-3" />
									{repo.path}
									{issueRepo(repo) && (
										<>
											<span className="sr-only">syncs issues from</span>
											<GithubMark className="size-3" />
											{issueRepo(repo)}
										</>
									)}
								</span>
							),
						)}
					</span>
					{unsyncedFolders([project]).map(({ repo, problem }) => (
						<span
							key={repo.path}
							className="block text-xs text-warning-foreground"
						>
							{project.repos.length > 1 && `${repo.name}: `}
							No issues sync from this local repo. {problem}
						</span>
					))}
				</span>
			</label>
		</li>
	);
}

/** One row for each column: the labels that name it, and a field to add one. */
function StatusLabelsField({
	id,
	value,
	projectIds,
	onChange,
}: {
	id: string;
	value: StatusLabels;
	projectIds: readonly ProjectId[];
	onChange: (value: StatusLabels) => void;
}) {
	const known = useQuery(boardQueries.labels(projectIds));
	const used = new Map<string, TaskStatus>();
	for (const status of taskStatuses) {
		for (const label of value[status]) used.set(label.toLowerCase(), status);
	}
	const offered = (known.data ?? []).filter(
		(label) => !used.has(label.toLowerCase()),
	);
	return (
		<fieldset className="space-y-2">
			<legend className="text-xs font-medium text-muted-foreground">
				Status labels
			</legend>
			<p className="text-xs text-muted-foreground">
				A GitHub label names a column. An open issue goes to the column of its
				label, and to the one furthest along when it has several. With none it
				is in Backlog. A closed issue is always in Done. Honeypot never creates
				or changes a label on GitHub.
			</p>
			<datalist id={`${id}-known`}>
				{offered.map((label) => (
					<option key={label} value={label} />
				))}
			</datalist>
			<ul className="divide-y rounded-lg border">
				{taskStatuses.map((status) => (
					<StatusRow
						key={status}
						id={`${id}-${status}`}
						listId={`${id}-known`}
						status={status}
						labels={value[status]}
						takenBy={(label) => used.get(label.toLowerCase())}
						onChange={(labels) => onChange({ ...value, [status]: labels })}
					/>
				))}
			</ul>
		</fieldset>
	);
}

function StatusRow({
	id,
	listId,
	status,
	labels,
	takenBy,
	onChange,
}: {
	id: string;
	listId: string;
	status: TaskStatus;
	labels: readonly string[];
	takenBy: (label: string) => TaskStatus | undefined;
	onChange: (labels: string[]) => void;
}) {
	const [typed, setTyped] = useState("");
	const name = typed.trim();
	const taken = name === "" ? undefined : takenBy(name);
	const add = () => {
		if (name === "" || taken !== undefined || name.length > 50) return;
		onChange([...labels, name]);
		setTyped("");
	};
	return (
		<li className="space-y-2 px-3 py-2.5">
			<div className="flex flex-wrap items-center gap-2">
				<span className="w-24 shrink-0 text-sm font-medium">
					{statusLabel[status]}
				</span>
				<ul
					aria-label={`Labels for ${statusLabel[status]}`}
					className="flex min-w-0 flex-1 flex-wrap gap-1"
				>
					{labels.map((label) => (
						<li
							key={label}
							className="inline-flex h-6 items-center gap-1 rounded-md border bg-background pl-1.5 text-xs"
						>
							{label}
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								aria-label={`Remove ${label} from ${statusLabel[status]}`}
								onClick={() => onChange(labels.filter((x) => x !== label))}
							>
								<XIcon />
							</Button>
						</li>
					))}
					{labels.length === 0 && (
						<li className="text-xs text-muted-foreground">
							{status === "backlog"
								? "Every open issue with no status label"
								: status === "done"
									? "Every closed issue"
									: "No label yet"}
						</li>
					)}
				</ul>
			</div>
			<div className="flex items-center gap-2 pl-0 sm:pl-26">
				<Input
					id={id}
					list={listId}
					value={typed}
					maxLength={50}
					onChange={(event) => setTyped(event.target.value)}
					onKeyDown={(event) => {
						if (event.key !== "Enter") return;
						event.preventDefault();
						add();
					}}
					placeholder="Label name"
					aria-label={`Add a label for ${statusLabel[status]}`}
					aria-invalid={taken !== undefined}
					className="h-7 text-xs"
				/>
				<Button
					type="button"
					size="xs"
					variant="outline"
					disabled={name === "" || taken !== undefined}
					onClick={add}
				>
					Add
				</Button>
			</div>
			{taken !== undefined && (
				<p role="alert" className="text-xs text-destructive-foreground">
					{name} already names {statusLabel[taken]}. A label names one column.
				</p>
			)}
		</li>
	);
}
