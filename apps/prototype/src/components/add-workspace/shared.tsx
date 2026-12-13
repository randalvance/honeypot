import { Badge, Button, cn, Spinner, toast } from "@primepaw/ui";
import {
	AlertTriangleIcon,
	CheckCircle2Icon,
	FolderIcon,
	GitBranchIcon,
	GlobeIcon,
	LockIcon,
	XCircleIcon,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { useStore } from "@/data/store";
import {
	ago,
	type CloneProgress,
	checkDestination,
	checkFolder,
	checkRepo,
	cloneRepo,
	type DestinationCheck,
	type FolderCheck,
	initRepo,
	type LocalFolder,
	newWorkspace,
	type RemoteRepo,
	type RepoCheck,
	type RepoRef,
	repoUrl,
} from "@/data/workspace-sources";
import { uid } from "@/lib/id";
import { navigate } from "@/lib/router";

type Async<T> =
	| { state: "idle" }
	| { state: "checking" }
	| { state: "done"; value: T };

function useCheck<I, T>(
	input: I | null,
	check: (i: I, signal: AbortSignal) => Promise<T>,
	inputKey: string,
	delay = 250,
): [Async<T>, () => void] {
	const [result, setResult] = useState<Async<T>>({ state: "idle" });
	const [nonce, setNonce] = useState(0);
	const checkRef = useRef(check);
	checkRef.current = check;
	useEffect(() => {
		if (input === null) {
			setResult({ state: "idle" });
			return;
		}
		setResult({ state: "checking" });
		const ac = new AbortController();
		const t = setTimeout(() => {
			checkRef
				.current(input, ac.signal)
				.then((value) => setResult({ state: "done", value }))
				.catch(() => {});
		}, delay);
		return () => {
			clearTimeout(t);
			ac.abort();
		};
	}, [inputKey, nonce, delay]);
	return [result, () => setNonce((n) => n + 1)];
}

export function useRepoCheck(ref: RepoRef | null) {
	return useCheck<RepoRef, RepoCheck>(
		ref,
		(r, s) => checkRepo(r, s),
		ref ? `${ref.host}/${ref.owner}/${ref.name}` : "",
	);
}

export function useFolderCheck(path: string | null) {
	const { workspaces } = useStore();
	return useCheck<string, FolderCheck>(
		path,
		(p, s) => checkFolder(p, workspaces.items, s),
		path ?? "",
	);
}

export function useDestinationCheck(path: string | null, ref: RepoRef | null) {
	const { workspaces } = useStore();
	return useCheck<string, DestinationCheck>(
		path && ref ? path : null,
		(p, s) => checkDestination(p, ref as RepoRef, workspaces.items, s),
		`${path}|${ref?.owner}/${ref?.name}`,
	);
}

function Notice({
	tone,
	children,
	action,
}: {
	tone: "error" | "warning" | "info";
	children: React.ReactNode;
	action?: React.ReactNode;
}) {
	const Icon =
		tone === "info"
			? GitBranchIcon
			: tone === "warning"
				? AlertTriangleIcon
				: XCircleIcon;
	return (
		<div
			role={tone === "error" ? "alert" : undefined}
			className={cn(
				"flex items-start gap-2 rounded-md border px-3 py-2 text-[13px]",
				tone === "error" && "border-destructive/40 bg-destructive/10",
				tone === "warning" && "border-warning/40 bg-warning/10",
			)}
		>
			<Icon
				className={cn(
					"mt-0.5 size-4 shrink-0",
					tone === "error" && "text-destructive-foreground",
					tone === "warning" && "text-warning",
					tone === "info" && "text-muted-foreground",
				)}
			/>
			<div className="min-w-0 flex-1 space-y-1">{children}</div>
			{action}
		</div>
	);
}

export function RepoCheckMessage({
	check,
	onRetry,
}: {
	check: Exclude<RepoCheck, { status: "found" }>;
	onRetry: () => void;
}) {
	const name = `${check.ref.owner}/${check.ref.name}`;
	if (check.status === "not-found")
		return (
			<Notice tone="error">
				<p>
					<strong>{name}</strong> doesn’t exist on {check.ref.host}, or it was
					renamed. Check the spelling.
				</p>
			</Notice>
		);
	if (check.status === "no-access")
		return (
			<Notice
				tone="error"
				action={
					<Button
						variant="outline"
						size="xs"
						className="bg-background dark:bg-background"
						asChild
					>
						<a href="#/settings/mcp/mcp-github">GitHub settings</a>
					</Button>
				}
			>
				<p>
					<strong>{name}</strong> is private, and the connected GitHub account
					can’t read it. Ask an owner for access, or connect another account.
				</p>
			</Notice>
		);
	return (
		<Notice
			tone="error"
			action={
				<Button variant="outline" size="xs" onClick={onRetry}>
					Retry
				</Button>
			}
		>
			<p>{check.ref.host} didn’t answer in time.</p>
		</Notice>
	);
}

export function FolderCheckMessage({
	check,
}: {
	check: Exclude<FolderCheck, { status: "found" }>;
}) {
	const text = {
		missing: "There’s no folder at",
		"is-file": "This is a file, not a folder:",
		"no-permission": "Primepaw isn’t allowed to read",
	}[check.status];
	return (
		<Notice tone="error">
			<p>
				{text} <code className="break-all">{check.path}</code>
			</p>
		</Notice>
	);
}

export function RepoSummary({
	repo,
	className,
}: {
	repo: RemoteRepo;
	className?: string;
}) {
	return (
		<div
			className={cn("flex items-start gap-3 rounded-lg border p-3", className)}
		>
			<GitBranchIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
			<div className="min-w-0 flex-1 space-y-1">
				<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
					<a
						href={repoUrl(repo)}
						target="_blank"
						rel="noreferrer"
						className="truncate text-sm font-medium hover:underline"
					>
						{repo.owner}/{repo.name}
					</a>
					<Badge variant="outline">
						{repo.private ? <LockIcon /> : <GlobeIcon />}
						{repo.private ? "Private" : "Public"}
					</Badge>
				</div>
				<p className="text-xs text-muted-foreground">{repo.description}</p>
				<p className="text-xs text-muted-foreground tabular-nums">
					{repo.language} ·{" "}
					{repo.sizeMb >= 1000
						? `${(repo.sizeMb / 1000).toFixed(1)} GB`
						: `${repo.sizeMb} MB`}{" "}
					· pushed {ago(repo.pushedAt)}
				</p>
			</div>
		</div>
	);
}

export function FolderSummary({
	folder,
	initGit,
	onInitGitChange,
	className,
}: {
	folder: LocalFolder;
	initGit: boolean;
	onInitGitChange: (v: boolean) => void;
	className?: string;
}) {
	const { git, manifest } = folder;
	return (
		<div className={cn("space-y-2", className)}>
			<div className="flex items-start gap-3 rounded-lg border p-3">
				<FolderIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
				<div className="min-w-0 flex-1 space-y-1">
					<code className="block truncate text-sm font-medium">
						{folder.path}
					</code>
					<p className="text-xs text-muted-foreground">
						{git ? (
							<>
								Git, on <span className="font-mono">{git.branch}</span>
								{git.remote
									? `, from ${git.remote.host}/${git.remote.owner}/${git.remote.name}`
									: ", with no remote"}
							</>
						) : (
							"Not a Git repository"
						)}
						{manifest && ` · ${manifest.language} (${manifest.file})`}
					</p>
				</div>
			</div>
			{folder.inWorkspace && (
				<Notice
					tone="warning"
					action={
						<Button
							variant="outline"
							size="xs"
							className="bg-background dark:bg-background"
							asChild
						>
							<a href={`#/settings/workspaces/${folder.inWorkspace.id}`}>
								Open {folder.inWorkspace.name}
							</a>
						</Button>
					}
				>
					<p>
						{folder.inWorkspace.name} already uses this folder. Two workspaces
						can share it, but their agents will see each other’s work.
					</p>
				</Notice>
			)}
			{git && git.dirty > 0 && (
				<Notice tone="info">
					<p>
						{git.dirty} uncommitted change{git.dirty === 1 ? "" : "s"}. Agents
						work in worktrees of their own, so your changes stay where they are.
					</p>
				</Notice>
			)}
			{git && !git.remote && (
				<Notice tone="info">
					<p>
						Without a remote, agents can commit here but can’t push or open pull
						requests.
					</p>
				</Notice>
			)}
			{!git && (
				<Notice tone="warning">
					<p>
						Agents need Git to work in worktrees of their own. Without it they
						write straight into this folder.
					</p>
					<label className="flex items-center gap-2">
						<input
							type="checkbox"
							checked={initGit}
							onChange={(e) => onInitGitChange(e.target.checked)}
							className="size-3.5 accent-primary"
						/>
						Run <code>git init</code> here first
					</label>
				</Notice>
			)}
		</div>
	);
}

export function DestinationMessage({
	check,
	onUseExisting,
}: {
	check: Async<DestinationCheck>;
	onUseExisting: (f: LocalFolder) => void;
}) {
	if (check.state === "checking")
		return (
			<p className="h-5 text-xs text-muted-foreground" aria-busy="true">
				Checking…
			</p>
		);
	if (check.state !== "done") return <p className="h-5" />;
	const c = check.value;
	if (c.status === "free")
		return (
			<p className="flex h-5 items-center gap-1 text-xs text-muted-foreground">
				<CheckCircle2Icon className="size-3.5 text-success" /> Empty, ready to
				clone into
			</p>
		);
	if (c.status === "same-repo")
		return (
			<Notice
				tone="info"
				action={
					<Button
						size="xs"
						variant="outline"
						onClick={() => onUseExisting(c.folder)}
					>
						Use it
					</Button>
				}
			>
				<p>
					This repo is already cloned here. Use that folder instead of cloning
					again.
				</p>
			</Notice>
		);
	return (
		<Notice tone="error">
			<p>
				Something else is already at <code>{c.path}</code>. Pick another folder.
			</p>
		</Notice>
	);
}

export function CloneProgressView({
	repo,
	dest,
	progress,
}: {
	repo: RemoteRepo;
	dest: string;
	progress: CloneProgress;
}) {
	return (
		<div className="space-y-3" aria-busy="true">
			<div className="flex items-center gap-2 text-sm">
				<Spinner />
				<span>
					Cloning{" "}
					<strong>
						{repo.owner}/{repo.name}
					</strong>{" "}
					into <code className="text-[13px]">{dest}</code>
				</span>
			</div>
			<div
				role="progressbar"
				aria-label="Clone progress"
				aria-valuemin={0}
				aria-valuemax={100}
				aria-valuenow={Math.round(progress.percent)}
				className="h-1.5 overflow-hidden rounded-full bg-muted"
			>
				<div
					className="h-full rounded-full bg-primary transition-[width] duration-150"
					style={{ width: `${progress.percent}%` }}
				/>
			</div>
			<p className="flex justify-between gap-4 text-xs text-muted-foreground tabular-nums">
				<span>{progress.phase}</span>
				<span className="truncate">{progress.detail}</span>
			</p>
		</div>
	);
}

export type Plan =
	| {
			kind: "clone";
			repo: RemoteRepo;
			dest: string;
			branch: string;
			name: string;
	  }
	| { kind: "folder"; folder: LocalFolder; name: string; initGit: boolean };

type AddState =
	| { step: "editing" }
	| { step: "working"; plan: Plan; progress: CloneProgress | null }
	| { step: "failed"; plan: Plan; message: string };

export function useAddWorkspace(onDone?: () => void) {
	const { workspaces } = useStore();
	const [state, setState] = useState<AddState>({ step: "editing" });
	const abort = useRef<AbortController | null>(null);

	useEffect(() => () => abort.current?.abort(), []);

	const run = useCallback(
		async (plan: Plan) => {
			const ac = new AbortController();
			abort.current = ac;
			setState({ step: "working", plan, progress: null });
			try {
				let folder: LocalFolder;
				if (plan.kind === "clone") {
					folder = await cloneRepo(
						plan.repo,
						plan.dest,
						plan.branch,
						(progress) => setState({ step: "working", plan, progress }),
						ac.signal,
					);
				} else {
					if (plan.initGit) await initRepo(plan.folder.path, ac.signal);
					folder = plan.initGit
						? {
								...plan.folder,
								git: { branch: "main", remote: null, dirty: 0 },
							}
						: plan.folder;
				}
				const ws = newWorkspace(
					`ws-${uid()}`,
					plan.name.trim() || folder.name,
					folder,
					plan.kind === "clone" ? plan.repo.language : undefined,
				);
				workspaces.add(ws);
				onDone?.();
				navigate({ name: "workspaces", id: ws.id });
				toast(`${ws.name} is ready`, {
					description:
						plan.kind === "clone"
							? `Cloned into ${folder.path}. Add instructions so agents know the rules.`
							: `Agents can now work in ${folder.path}.`,
				});
			} catch (e) {
				if (ac.signal.aborted) {
					setState({ step: "editing" });
					return;
				}
				setState({ step: "failed", plan, message: (e as Error).message });
			}
		},
		[workspaces, onDone],
	);

	return {
		state,
		run,
		cancel: () => {
			abort.current?.abort();
			setState({ step: "editing" });
		},
		retry: () => state.step === "failed" && run(state.plan),
		back: () => setState({ step: "editing" }),
	};
}

export function CloneFailed({ message }: { message: string }) {
	return (
		<Notice tone="error">
			<p className="font-medium">The clone stopped partway.</p>
			<p className="text-xs text-muted-foreground">{message}</p>
			<p className="text-xs text-muted-foreground">
				Nothing was left on disk. Retry picks up from the start.
			</p>
		</Notice>
	);
}
