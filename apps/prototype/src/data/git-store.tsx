import type { DiffLayout } from "@primepaw/ui";
import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import { useRoute } from "@/lib/router";

import { diskParts, watchFiles } from "./files";
import { useFiles } from "./files-store";
import {
	type DiffData,
	DiffGoneError,
	type DiffScope,
	diffKey,
	diffOf,
	type GitInfo,
	gitStatus,
	type PullRequests,
	prKey,
	pullRequestNumbers,
	pullRequests,
	raisePullRequest,
	watchGit,
} from "./git";
import { useStore } from "./store";

export interface Loaded<T> {
	status: "loading" | "ready" | "error";
	data?: T;
	error?: string;
}

export interface DiffState {
	status: "loading" | "ready" | "error" | "gone";
	data?: DiffData;
	error?: string;
	/** "Load anyway" was pressed on a large diff. */
	large?: boolean;
}

// Each load is numbered, so a slow answer can't overwrite a newer one.
const requests: Record<string, number> = {};
const begin = (key: string) => (requests[key] = (requests[key] ?? 0) + 1);
const current = (key: string, n: number) => requests[key] === n;

interface GitValue {
	/** What Git reports for each copy of a folder, once asked for. */
	status: Record<string, Loaded<GitInfo> | undefined>;
	/** Ask if it hasn't been asked. `force` asks again and shows it loading. */
	loadStatus: (diskId: string, force?: boolean) => void;
	/** Pull requests, filed by `prKey`. Null data: the folder isn't a repo. */
	prs: Record<string, Loaded<PullRequests | null> | undefined>;
	loadPrs: (diskId: string, branch: string, force?: boolean) => void;
	diffs: Record<string, DiffState | undefined>;
	loadDiff: (
		diskId: string,
		scope: DiffScope,
		path: string,
		opts?: { force?: boolean; loadLarge?: boolean },
	) => void;

	/** Unified or split: one choice for every diff tab. */
	layout: DiffLayout;
	setLayout: (layout: DiffLayout) => void;
	/** Sections of the Git view you have folded or unfolded, by id. Unlisted ones are as they start. */
	sections: Record<string, boolean>;
	setSection: (id: string, open: boolean) => void;

	/** Threads whose pull request moved while you weren't looking at their Git view. */
	unseen: string[];
	/** The pull request a link asked to see, per thread, until the Git view has shown it. */
	focus: Record<string, number | undefined>;
	/** Open the sidebar on the Git view, at one pull request. */
	showPullRequest: (threadId: string, number: number) => void;
	clearFocus: (threadId: string) => void;
}

const GitContext = createContext<GitValue | null>(null);

export function GitProvider({ children }: { children: React.ReactNode }) {
	const { threads } = useStore();
	const { panel, setPanelOpen, setPanelView } = useFiles();
	const route = useRoute();
	const viewing = route.name === "thread" ? route.id : null;

	const [status, setStatus] = useState<GitValue["status"]>({});
	const [prs, setPrs] = useState<GitValue["prs"]>({});
	const [diffs, setDiffs] = useState<GitValue["diffs"]>({});
	const [layout, setLayout] = useState<DiffLayout>("unified");
	const [sections, setSections] = useState<Record<string, boolean>>({});
	const [unseen, setUnseen] = useState<string[]>([]);
	const [focus, setFocus] = useState<Record<string, number | undefined>>({});

	const watchingGit = viewing !== null && panel.open && panel.view === "git";
	const latest = useRef({ threads, status, prs, diffs, viewing, watchingGit });
	useEffect(() => {
		latest.current = { threads, status, prs, diffs, viewing, watchingGit };
	});

	/* Loading. `quiet` refreshes what is on screen in place, with no loading state. */

	const fetchStatus = useCallback((diskId: string, quiet: boolean) => {
		const n = begin(`s:${diskId}`);
		if (!quiet)
			setStatus((all) => ({
				...all,
				[diskId]: { status: "loading", data: all[diskId]?.data },
			}));
		gitStatus(diskId).then(
			(data) =>
				current(`s:${diskId}`, n) &&
				setStatus((all) => ({ ...all, [diskId]: { status: "ready", data } })),
			(e: Error) =>
				current(`s:${diskId}`, n) &&
				!quiet &&
				setStatus((all) => ({
					...all,
					[diskId]: { status: "error", error: e.message },
				})),
		);
	}, []);

	const loadStatus = useCallback(
		(diskId: string, force = false) => {
			if (!force && (requests[`s:${diskId}`] || latest.current.status[diskId]))
				return;
			fetchStatus(diskId, false);
		},
		[fetchStatus],
	);

	const fetchPrs = useCallback(
		(diskId: string, branch: string, quiet: boolean) => {
			const key = prKey(diskId, branch);
			const n = begin(`p:${key}`);
			if (!quiet)
				setPrs((all) => ({
					...all,
					[key]: { status: "loading", data: all[key]?.data },
				}));
			pullRequests(diskId, branch).then(
				(data) =>
					current(`p:${key}`, n) &&
					setPrs((all) => ({ ...all, [key]: { status: "ready", data } })),
				(e: Error) =>
					current(`p:${key}`, n) &&
					!quiet &&
					setPrs((all) => ({
						...all,
						[key]: { status: "error", error: e.message },
					})),
			);
		},
		[],
	);

	const loadPrs = useCallback(
		(diskId: string, branch: string, force = false) => {
			const key = prKey(diskId, branch);
			if (!force && (requests[`p:${key}`] || latest.current.prs[key])) return;
			fetchPrs(diskId, branch, false);
		},
		[fetchPrs],
	);

	const fetchDiff = useCallback(
		(
			diskId: string,
			scope: DiffScope,
			path: string,
			quiet: boolean,
			loadLarge: boolean,
		) => {
			const key = diffKey(diskId, scope, path);
			const n = begin(`d:${key}`);
			// Loading a large diff keeps its notice up, with the button busy, until the lines arrive.
			if (!quiet)
				setDiffs((all) => ({
					...all,
					[key]: loadLarge
						? { ...all[key], status: "ready", large: true }
						: { status: "loading" },
				}));
			diffOf(diskId, scope, path, { loadLarge }).then(
				(data) =>
					current(`d:${key}`, n) &&
					setDiffs((all) => ({
						...all,
						[key]: { status: "ready", data, large: loadLarge },
					})),
				(e: Error) =>
					current(`d:${key}`, n) &&
					setDiffs((all) =>
						quiet && !(e instanceof DiffGoneError)
							? all
							: {
									...all,
									[key]:
										e instanceof DiffGoneError
											? { status: "gone", error: e.message }
											: { status: "error", error: e.message },
								},
					),
			);
		},
		[],
	);

	const loadDiff = useCallback<GitValue["loadDiff"]>(
		(diskId, scope, path, opts = {}) => {
			const key = diffKey(diskId, scope, path);
			if (
				!opts.force &&
				!opts.loadLarge &&
				(requests[`d:${key}`] || latest.current.diffs[key])
			)
				return;
			fetchDiff(diskId, scope, path, false, Boolean(opts.loadLarge));
		},
		[fetchDiff],
	);

	/* Live updates: an agent wrote to a folder, or GitHub reported on a pull request. */

	useEffect(
		() =>
			watchFiles((event) => {
				const now = latest.current;
				if (now.status[event.diskId]) fetchStatus(event.diskId, true);
				const key = diffKey(event.diskId, "work", event.path);
				const open = now.diffs[key];
				if (open)
					fetchDiff(
						event.diskId,
						"work",
						event.path,
						true,
						Boolean(open.large),
					);
			}),
		[fetchStatus, fetchDiff],
	);

	useEffect(
		() =>
			watchGit((event) => {
				const now = latest.current;
				const key = `${event.folder}@${event.branch}`;
				if (now.prs[key])
					fetchPrs(`${event.folder}#${event.branch}`, event.branch, true);
				// The dot is for what happens to a pull request, not for every check that ticks over.
				if (event.what === "check") return;
				const theirs = now.threads.filter(
					(t) =>
						t.worktree?.folder === event.folder &&
						t.worktree.branch === event.branch &&
						!(now.watchingGit && now.viewing === t.id),
				);
				if (theirs.length)
					setUnseen((ids) => [
						...new Set([...ids, ...theirs.map((t) => t.id)]),
					]);
			}),
		[fetchPrs],
	);

	// Looking at a thread's Git view clears its dot.
	useEffect(() => {
		if (watchingGit && viewing)
			setUnseen((ids) =>
				ids.includes(viewing) ? ids.filter((id) => id !== viewing) : ids,
			);
	}, [watchingGit, viewing, unseen]);

	// An agent saying it has opened a pull request is the moment it exists.
	useEffect(() => {
		for (const thread of threads) {
			const numbers = pullRequestNumbers(
				thread.worktree?.folder,
				thread.worktree?.branch,
			);
			if (!numbers.length) continue;
			const said = thread.messages
				.flatMap((m) =>
					m.role === "assistant"
						? m.parts.flatMap((p) => (p.type === "text" ? [p.text] : []))
						: [],
				)
				.join("\n");
			for (const n of numbers)
				if (new RegExp(`PR #${n}\\b`).test(said)) raisePullRequest(n);
		}
	}, [threads]);

	const setSection = useCallback(
		(id: string, open: boolean) =>
			setSections((all) => ({ ...all, [id]: open })),
		[],
	);

	const showPullRequest = useCallback(
		(threadId: string, number: number) => {
			setFocus((all) => ({ ...all, [threadId]: number }));
			setPanelView("git");
			setPanelOpen(true);
		},
		[setPanelOpen, setPanelView],
	);
	const clearFocus = useCallback(
		(threadId: string) =>
			setFocus((all) =>
				all[threadId] === undefined ? all : { ...all, [threadId]: undefined },
			),
		[],
	);

	const value = useMemo<GitValue>(
		() => ({
			status,
			loadStatus,
			prs,
			loadPrs,
			diffs,
			loadDiff,
			layout,
			setLayout,
			sections,
			setSection,
			unseen,
			focus,
			showPullRequest,
			clearFocus,
		}),
		[
			status,
			loadStatus,
			prs,
			loadPrs,
			diffs,
			loadDiff,
			layout,
			sections,
			setSection,
			unseen,
			focus,
			showPullRequest,
			clearFocus,
		],
	);

	return <GitContext.Provider value={value}>{children}</GitContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useGit() {
	const ctx = useContext(GitContext);
	if (!ctx) throw new Error("useGit must be used within GitProvider");
	return ctx;
}

/** The branch a repo's pull requests are looked up by: the thread's own branch in the folder it was cut from, else the folder's. */
// eslint-disable-next-line react-refresh/only-export-components
export const prBranchFor = (
	diskId: string,
	worktree: { folder: string; branch: string } | undefined,
	folderBranch: string,
) =>
	worktree && diskParts(diskId).folder === worktree.folder
		? worktree.branch
		: folderBranch;
