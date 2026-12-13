import {
	Button,
	cn,
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogTitle,
	Kbd,
	Spinner,
} from "@primepaw/ui";
import { ClockIcon, FolderIcon, GitBranchIcon, PencilIcon } from "lucide-react";
import { useState } from "react";

import {
	CloneFields,
	NameField,
	RepoRow,
} from "@/components/add-workspace/pickers";
import {
	CloneFailed,
	CloneProgressView,
	DestinationMessage,
	FolderCheckMessage,
	FolderSummary,
	RepoCheckMessage,
	RepoSummary,
	useAddWorkspace,
} from "@/components/add-workspace/shared";
import { type Source, useDraft } from "@/components/add-workspace/use-draft";
import {
	basename,
	childFolders,
	looksLikePath,
	normalizePath,
	parseRepoUrl,
	recentFolders,
	yourRepos,
} from "@/data/workspace-sources";

function classify(input: string): Source | null {
	const s = input.trim();
	if (!s) return null;
	if (looksLikePath(s)) return { kind: "folder", path: s };
	if (s.includes("/")) return { kind: "repo", ref: parseRepoUrl(s) };
	return null;
}

function completions(input: string) {
	const s = input.trim();
	if (!looksLikePath(s)) return [];
	const cut = s.lastIndexOf("/");
	const dir = cut <= 0 ? s : s.slice(0, cut);
	const prefix = s.slice(cut + 1).toLowerCase();
	return childFolders(dir || "~").filter((c) =>
		basename(c).toLowerCase().startsWith(prefix),
	);
}

/** One field that takes a Git URL or a folder path and works out which. */
export function AddWorkspaceDialog({ onClose }: { onClose: () => void }) {
	const [input, setInput] = useState("");
	const [editClone, setEditClone] = useState(false);
	const source = classify(input);
	const draft = useDraft(source ?? { kind: "folder", path: null });
	const add = useAddWorkspace();
	const busy = add.state.step !== "editing";

	const words = input.trim().toLowerCase();
	const pathish = looksLikePath(input);
	const complete = pathish
		? completions(input).filter((c) => c !== normalizePath(input))
		: [];
	const repos =
		!source && !pathish
			? yourRepos
					.filter((r) => !words || r.name.includes(words))
					.slice(0, words ? 6 : 4)
			: [];
	const recents = !words ? recentFolders : [];

	const pick = (v: string) => {
		setInput(v);
		setEditClone(false);
	};

	return (
		<Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
			<DialogContent className="top-[20%] translate-y-0 gap-0 p-0 sm:max-w-xl">
				<DialogTitle className="sr-only">New workspace</DialogTitle>
				<DialogDescription className="sr-only">
					Paste a Git URL to clone a repository, or type the path of a folder on
					this machine.
				</DialogDescription>

				{add.state.step === "editing" ? (
					<form
						onSubmit={(e) => {
							e.preventDefault();
							if (draft.plan) void add.run(draft.plan);
						}}
					>
						<div className="flex items-center gap-2.5 border-b pr-10 pl-4">
							{source?.kind === "repo" ? (
								<GitBranchIcon className="size-4 shrink-0 text-muted-foreground" />
							) : (
								<FolderIcon className="size-4 shrink-0 text-muted-foreground" />
							)}
							<input
								aria-label="Git URL or folder path"
								value={input}
								onChange={(e) => pick(e.target.value)}
								onKeyDown={(e) => {
									const first = complete[0];
									if (e.key === "Tab" && first && !e.shiftKey) {
										e.preventDefault();
										pick(`${first}/`);
									}
								}}
								placeholder="Paste a Git URL, or type a folder path like ~/dev/app"
								className="h-12 min-w-0 flex-1 bg-transparent font-mono text-[13px] outline-none placeholder:font-sans placeholder:text-muted-foreground"
								spellCheck={false}
								autoComplete="off"
								autoFocus
							/>
							{source && (
								<span className="shrink-0 text-xs text-muted-foreground">
									{source.kind === "repo" ? "Repository" : "Folder"}
								</span>
							)}
						</div>

						<div className="max-h-[55vh] space-y-3 overflow-y-auto p-3">
							{(recents.length > 0 ||
								repos.length > 0 ||
								complete.length > 0) && (
								<div className="space-y-3">
									{complete.length > 0 && (
										<SuggestionGroup label="Folders">
											{complete.map((c) => (
												<Suggestion
													key={c}
													icon={FolderIcon}
													onPick={() => pick(`${c}/`)}
												>
													{c}
												</Suggestion>
											))}
										</SuggestionGroup>
									)}
									{recents.length > 0 && (
										<SuggestionGroup label="Recent folders">
											{recents.map((c) => (
												<Suggestion
													key={c}
													icon={ClockIcon}
													onPick={() => pick(c)}
												>
													{c}
												</Suggestion>
											))}
										</SuggestionGroup>
									)}
									{repos.length > 0 && (
										<SuggestionGroup label="Your repositories">
											{repos.map((r) => (
												<li key={r.name}>
													<RepoRow
														repo={r}
														className="rounded-md px-2"
														onPick={() =>
															pick(`https://github.com/${r.owner}/${r.name}`)
														}
													/>
												</li>
											))}
										</SuggestionGroup>
									)}
								</div>
							)}
							{!source && words && repos.length === 0 && (
								<p className="px-2 py-1 text-[13px] text-muted-foreground">
									Paste a full Git URL, or start a path with <code>~/</code> or{" "}
									<code>/</code>.
								</p>
							)}
							{source?.kind === "repo" && !source.ref && (
								<p className="px-2 py-1 text-[13px] text-muted-foreground">
									That isn’t a GitHub or GitLab URL yet.
								</p>
							)}
							{source && !(complete.length > 0 && !draft.folder?.git) && (
								<Preview
									source={source}
									draft={draft}
									editClone={editClone}
									onEditClone={() => setEditClone(true)}
									onUseExisting={(f) => pick(f.path)}
								/>
							)}
						</div>

						<DialogFooter className="m-0 items-center border-t px-4 py-2.5">
							<div className="flex items-center gap-2">
								{complete.length > 0 && (
									<span className="text-xs text-muted-foreground">
										<Kbd>Tab</Kbd> completes
									</span>
								)}
								<Button type="submit" size="sm" disabled={!draft.plan}>
									{draft.repo ? "Clone and add" : "Add workspace"} <Kbd>↵</Kbd>
								</Button>
							</div>
						</DialogFooter>
					</form>
				) : (
					<>
						<div className="space-y-4 px-4 py-5">
							{add.state.plan.kind === "clone" &&
								(add.state.step === "failed" ? (
									<CloneFailed message={add.state.message} />
								) : (
									<CloneProgressView
										repo={add.state.plan.repo}
										dest={add.state.plan.dest}
										progress={
											add.state.progress ?? {
												phase: "Connecting",
												percent: 0,
												detail: "",
											}
										}
									/>
								))}
						</div>
						<DialogFooter className="m-0 border-t px-4 py-2.5">
							{add.state.step === "failed" ? (
								<>
									<Button size="sm" variant="outline" onClick={add.back}>
										Back
									</Button>
									<Button size="sm" onClick={add.retry}>
										Retry
									</Button>
								</>
							) : (
								<Button size="sm" variant="outline" onClick={add.cancel}>
									Cancel clone
								</Button>
							)}
						</DialogFooter>
					</>
				)}
			</DialogContent>
		</Dialog>
	);
}

function SuggestionGroup({
	label,
	children,
}: {
	label: string;
	children: React.ReactNode;
}) {
	return (
		<section aria-label={label}>
			<h3 className="px-2 pb-1 text-xs font-medium text-muted-foreground">
				{label}
			</h3>
			<ul>{children}</ul>
		</section>
	);
}

function Suggestion({
	icon: Icon,
	onPick,
	children,
}: {
	icon: React.ComponentType<{ className?: string }>;
	onPick: () => void;
	children: React.ReactNode;
}) {
	return (
		<li>
			<button
				type="button"
				onClick={onPick}
				className={cn(
					"flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left font-mono text-[13px] hover:bg-accent/60",
				)}
			>
				<Icon className="size-4 shrink-0 text-muted-foreground" />
				<span className="min-w-0 flex-1 truncate">{children}</span>
			</button>
		</li>
	);
}

function Preview({
	source,
	draft,
	editClone,
	onEditClone,
	onUseExisting,
}: {
	source: Source;
	draft: ReturnType<typeof useDraft>;
	editClone: boolean;
	onEditClone: () => void;
	onUseExisting: (f: { path: string }) => void;
}) {
	if (source.kind === "folder") {
		const c = draft.folderCheck;
		if (c.state === "idle") return null;
		if (c.state === "checking")
			return <Checking>Reading {source.path}…</Checking>;
		if (c.value.status !== "found")
			return <FolderCheckMessage check={c.value} />;
		return (
			<div className="space-y-3">
				<FolderSummary
					folder={c.value.folder}
					initGit={draft.initGit}
					onInitGitChange={draft.setInitGit}
				/>
				<NameField value={draft.name} onChange={draft.setName} />
			</div>
		);
	}
	const c = draft.repoCheck;
	if (c.state === "idle" || !source.ref) return null;
	if (c.state === "checking")
		return (
			<Checking>
				Looking up {source.ref.owner}/{source.ref.name} on {source.ref.host}…
			</Checking>
		);
	if (c.value.status !== "found")
		return <RepoCheckMessage check={c.value} onRetry={draft.retryRepo} />;
	const repo = c.value.repo;
	const destOk =
		draft.destCheck.state === "done" && draft.destCheck.value.status === "free";
	return (
		<div className="space-y-3">
			<RepoSummary repo={repo} />
			{editClone || (draft.destCheck.state === "done" && !destOk) ? (
				<>
					<CloneFields
						repo={repo}
						dest={draft.dest}
						onDestChange={draft.setDest}
						branch={draft.branch}
						onBranchChange={draft.setBranch}
					/>
					<DestinationMessage
						check={draft.destCheck}
						onUseExisting={onUseExisting}
					/>
				</>
			) : (
				<p
					className="flex items-center gap-1 px-1 text-[13px] text-muted-foreground"
					aria-busy={draft.destCheck.state !== "done"}
				>
					<span className="min-w-0 flex-1 truncate">
						Clones{" "}
						<span className="font-mono text-foreground">{draft.branch}</span>{" "}
						into <span className="font-mono text-foreground">{draft.dest}</span>
					</span>
					<Button type="button" variant="ghost" size="xs" onClick={onEditClone}>
						<PencilIcon /> Change
					</Button>
				</p>
			)}
			<NameField value={draft.name} onChange={draft.setName} />
		</div>
	);
}

function Checking({ children }: { children: React.ReactNode }) {
	return (
		<p
			className="flex items-center gap-2 px-1 text-[13px] text-muted-foreground"
			aria-live="polite"
		>
			<Spinner /> {children}
		</p>
	);
}
