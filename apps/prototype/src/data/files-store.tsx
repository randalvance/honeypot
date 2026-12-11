import {
	createContext,
	useCallback,
	useContext,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";

import { useRoute } from "@/lib/router";

import {
	type ChangedFile,
	CONVERSATION,
	changedFiles,
	diskKey,
	type FileData,
	FileGoneError,
	type FileRef,
	type FsEntry,
	fileTabId,
	listFolder,
	PANEL_DEFAULT,
	PANEL_MAX,
	PANEL_MIN,
	readFile,
	rootsFor,
	startAgentActivity,
	watchFiles,
} from "./files";
import { editors } from "./mock";
import { useStore } from "./store";
import type { Editor } from "./types";

/** What the thread sidebar can show. */
export type SidebarView = "files" | "git";

/** What a thread remembers about its tabs and its tree. */
export interface ThreadTabs {
	/** Tab ids, in the order shown. */
	order: string[];
	/** The tab you last visited. */
	active: string;
	/** The tab that the next browse will replace, if any. */
	preview: string | null;
	/** Tabs that changed while you were looking elsewhere. */
	activity: string[];
	/** Ids of the open folders in the tree. Unset until the tree is first shown. */
	expanded?: string[];
	changedOnly: boolean;
	filter: string;
	scrollTop: number;
}

const emptyTabs: ThreadTabs = {
	order: [CONVERSATION],
	active: CONVERSATION,
	preview: null,
	activity: [],
	changedOnly: false,
	filter: "",
	scrollTop: 0,
};

/* ── Loaded folders and files ─────────────────────────────────────────── */

export interface FolderState {
	status: "loading" | "ready" | "error";
	entries?: FsEntry[];
	error?: string;
}

export interface FileState {
	status: "loading" | "ready" | "error" | "deleted";
	data?: FileData;
	error?: string;
	/** The last write an agent made while the file was open here. */
	updated?: { by: string; at: number };
}

// Each load is numbered, so a slow answer can't overwrite a newer one.
const requests: Record<string, number> = {};
const begin = (key: string) => (requests[key] = (requests[key] ?? 0) + 1);
const current = (key: string, n: number) => requests[key] === n;
// What has been asked for and not answered yet, so asking twice in a row sends one request.
const asked = new Set<string>();

interface FilesValue {
	/** The editor "Open in …" hands files to. Settings → General. */
	editor: Editor;
	setEditor: (id: string) => void;

	/** The thread sidebar. Whether it shows, which view it is on and how wide it is carry across threads. */
	panel: { open: boolean; width: number; view: SidebarView };
	setPanelOpen: (open: boolean) => void;
	setPanelView: (view: SidebarView) => void;
	setPanelWidth: (width: number) => void;

	tabsFor: (threadId: string) => ThreadTabs;
	/** Open a file: a click previews it in the one preview tab, anything deliberate keeps it. */
	openFile: (threadId: string, ref: FileRef, how: "preview" | "keep") => void;
	/** The same, for any tab by its id: a file's diff opens this way. */
	openTab: (threadId: string, tabId: string, how: "preview" | "keep") => void;
	selectTab: (threadId: string, tabId: string) => void;
	closeTabs: (threadId: string, tabIds: string[]) => void;
	reorderTabs: (threadId: string, order: string[]) => void;
	keepTab: (threadId: string, tabId: string) => void;
	/** Arriving from a link into the conversation: show it, whatever tab was last open. */
	showConversation: (threadId: string) => void;
	patchTabs: (
		threadId: string,
		patch: Partial<
			Pick<ThreadTabs, "expanded" | "changedOnly" | "filter" | "scrollTop">
		>,
	) => void;

	folders: Record<string, FolderState>;
	/** Read a folder if it hasn't been. `force` reads it again, after a failure. */
	loadFolder: (diskId: string, path: string, force?: boolean) => void;
	files: Record<string, FileState>;
	loadFile: (diskId: string, path: string, force?: boolean) => void;
	/** What has changed on each disk, once asked for. */
	changes: Record<string, ChangedFile[] | undefined>;
	loadChanges: (diskId: string) => void;
}

function firstEditor(): Editor {
	const [editor] = editors;
	if (!editor) throw new Error("The mock data has no editors");
	return editor;
}

const FilesContext = createContext<FilesValue | null>(null);

export function FilesProvider({ children }: { children: React.ReactNode }) {
	const { threads, workspaces } = useStore();
	const route = useRoute();
	const viewing = route.name === "thread" ? route.id : null;

	const [editorId, setEditorId] = useState(firstEditor().id);
	const [panel, setPanel] = useState<FilesValue["panel"]>({
		open: false,
		width: PANEL_DEFAULT,
		view: "files",
	});
	const [tabs, setTabs] = useState<Record<string, ThreadTabs>>({});
	const [folders, setFolders] = useState<Record<string, FolderState>>({});
	const [files, setFiles] = useState<Record<string, FileState>>({});
	const [changes, setChanges] = useState<
		Record<string, ChangedFile[] | undefined>
	>({});

	// Watchers and timers act on the latest state, not the state they started in.
	const latest = useRef({
		threads,
		workspaces: workspaces.items,
		tabs,
		folders,
		files,
		changes,
		viewing,
	});
	useEffect(() => {
		latest.current = {
			threads,
			workspaces: workspaces.items,
			tabs,
			folders,
			files,
			changes,
			viewing,
		};
	});

	const patch = useCallback(
		(threadId: string, fn: (t: ThreadTabs) => ThreadTabs) => {
			setTabs((all) => {
				const current = all[threadId] ?? emptyTabs;
				const next = fn(current);
				return next === current ? all : { ...all, [threadId]: next };
			});
		},
		[],
	);

	/* Loading */

	const loadFolder = useCallback(
		(diskId: string, path: string, force = false) => {
			const key = diskKey(diskId, path);
			const known = latest.current.folders[key];
			if (
				!force &&
				(asked.has(`d:${key}`) || (known && known.status !== "error"))
			)
				return;
			asked.add(`d:${key}`);
			const n = begin(`d:${key}`);
			setFolders((all) => ({
				...all,
				[key]: { status: "loading", entries: all[key]?.entries },
			}));
			listFolder(diskId, path)
				.then(
					(entries) =>
						current(`d:${key}`, n) &&
						setFolders((all) => ({
							...all,
							[key]: { status: "ready", entries },
						})),
					(e: Error) =>
						current(`d:${key}`, n) &&
						setFolders((all) => ({
							...all,
							[key]: { status: "error", error: e.message },
						})),
				)
				.finally(() => asked.delete(`d:${key}`));
		},
		[],
	);

	const loadFile = useCallback(
		(diskId: string, path: string, force = false) => {
			const key = diskKey(diskId, path);
			if (!force && (asked.has(`f:${key}`) || latest.current.files[key]))
				return;
			asked.add(`f:${key}`);
			const n = begin(`f:${key}`);
			setFiles((all) => ({ ...all, [key]: { status: "loading" } }));
			readFile(diskId, path)
				.then(
					(data) =>
						current(`f:${key}`, n) &&
						setFiles((all) => ({ ...all, [key]: { status: "ready", data } })),
					(e: Error) =>
						current(`f:${key}`, n) &&
						setFiles((all) => ({
							...all,
							[key]:
								e instanceof FileGoneError
									? { status: "deleted" }
									: { status: "error", error: e.message },
						})),
				)
				.finally(() => asked.delete(`f:${key}`));
		},
		[],
	);

	const loadChanges = useCallback((diskId: string) => {
		const n = begin(`c:${diskId}`);
		void changedFiles(diskId).then(
			(list) =>
				current(`c:${diskId}`, n) &&
				setChanges((all) => ({ ...all, [diskId]: list })),
		);
	}, []);

	/* Live updates: an agent wrote to a folder you have open. */

	useEffect(
		() =>
			watchFiles((event) => {
				const now = latest.current;
				// Refresh what is on screen in place: no loading state, so nothing jumps.
				for (const key of Object.keys(now.folders)) {
					if (
						!key.startsWith(`${event.diskId}|`) ||
						now.folders[key]?.status !== "ready"
					)
						continue;
					const path = key.slice(event.diskId.length + 1);
					const n = begin(`d:${key}`);
					listFolder(event.diskId, path).then(
						(entries) =>
							current(`d:${key}`, n) &&
							setFolders((all) => ({
								...all,
								[key]: { status: "ready", entries },
							})),
						() => {},
					);
				}
				if (now.changes[event.diskId]) loadChanges(event.diskId);

				const fileKey = diskKey(event.diskId, event.path);
				if (now.files[fileKey]) {
					const updated = { by: event.by, at: event.at };
					if (event.type === "delete") {
						setFiles((all) => ({
							...all,
							[fileKey]: { ...all[fileKey], status: "deleted", updated },
						}));
					} else {
						const n = begin(`f:${fileKey}`);
						readFile(event.diskId, event.path).then(
							(data) =>
								current(`f:${fileKey}`, n) &&
								setFiles((all) => ({
									...all,
									[fileKey]: { status: "ready", data, updated },
								})),
							() => {},
						);
					}
				}

				// A dot on the file's tab, in every thread that has it open and isn't looking at it.
				for (const thread of now.threads) {
					const state = now.tabs[thread.id];
					if (!state) continue;
					const root = rootsFor(
						thread,
						now.workspaces.find((w) => w.id === thread.workspaceId),
					).roots.find((r) => r.diskId === event.diskId);
					if (!root) continue;
					// The file's own tab, and the tab that shows its uncommitted changes.
					for (const tabId of [
						fileTabId({ rootId: root.id, path: event.path }),
						`diff:${root.id}:work:${event.path}`,
					]) {
						if (
							!state.order.includes(tabId) ||
							(now.viewing === thread.id && state.active === tabId)
						)
							continue;
						patch(thread.id, (t) =>
							t.activity.includes(tabId)
								? t
								: { ...t, activity: [...t.activity, tabId] },
						);
					}
				}
			}),
		[loadChanges, patch],
	);

	// The sample thread's agent keeps writing while its thread is running.
	useEffect(
		() =>
			startAgentActivity(
				(threadId) =>
					latest.current.threads.find((t) => t.id === threadId)?.status ===
					"running",
			),
		[],
	);

	// A dot on Conversation when the thread says something while you are in one of its files.
	const seen = useRef<Record<string, string>>({});
	useEffect(() => {
		for (const thread of threads) {
			const last = thread.messages[thread.messages.length - 1];
			const signature = `${thread.messages.length}:${last?.parts.length ?? 0}:${last?.parts.reduce((n, p) => n + (p.type === "text" ? p.text.length : 1), 0) ?? 0}`;
			const before = seen.current[thread.id];
			seen.current[thread.id] = signature;
			if (before === undefined || before === signature) continue;
			patch(thread.id, (t) =>
				t.active === CONVERSATION || t.activity.includes(CONVERSATION)
					? t
					: { ...t, activity: [...t.activity, CONVERSATION] },
			);
		}
	}, [threads, patch]);

	// Looking at a tab clears its dot.
	const viewedTab = viewing ? (tabs[viewing]?.active ?? CONVERSATION) : null;
	useEffect(() => {
		if (!viewing || !viewedTab) return;
		patch(viewing, (t) =>
			t.activity.includes(viewedTab)
				? { ...t, activity: t.activity.filter((id) => id !== viewedTab) }
				: t,
		);
	}, [viewing, viewedTab, tabs, patch]);

	/* Tabs */

	const openTab = useCallback(
		(threadId: string, id: string, how: "preview" | "keep") => {
			patch(threadId, (t) => {
				if (t.order.includes(id)) {
					// Already open: go to it. A deliberate open keeps it.
					return {
						...t,
						active: id,
						preview: how === "keep" && t.preview === id ? null : t.preview,
					};
				}
				if (how === "preview") {
					// Browsing reuses the one preview tab, where it sits.
					const order =
						t.preview && t.order.includes(t.preview)
							? t.order.map((x) => (x === t.preview ? id : x))
							: [...t.order, id];
					return {
						...t,
						order,
						active: id,
						preview: id,
						activity: t.activity.filter((x) => x !== t.preview),
					};
				}
				return { ...t, order: [...t.order, id], active: id };
			});
		},
		[patch],
	);

	const openFile = useCallback(
		(threadId: string, ref: FileRef, how: "preview" | "keep") =>
			openTab(threadId, fileTabId(ref), how),
		[openTab],
	);

	const selectTab = useCallback(
		(threadId: string, tabId: string) =>
			patch(threadId, (t) =>
				t.active === tabId ? t : { ...t, active: tabId },
			),
		[patch],
	);

	const closeTabs = useCallback(
		(threadId: string, tabIds: string[]) => {
			patch(threadId, (t) => {
				const closing = new Set(tabIds.filter((id) => id !== CONVERSATION));
				if (!t.order.some((id) => closing.has(id))) return t;
				const order = t.order.filter((id) => !closing.has(id));
				let active = t.active;
				if (closing.has(active)) {
					// The tab to its right takes its place; failing that, the one to its left.
					const at = t.order.indexOf(active);
					active =
						t.order.slice(at + 1).find((id) => !closing.has(id)) ??
						[...t.order.slice(0, at)]
							.reverse()
							.find((id) => !closing.has(id)) ??
						CONVERSATION;
				}
				return {
					...t,
					order,
					active,
					preview: t.preview && closing.has(t.preview) ? null : t.preview,
					activity: t.activity.filter((id) => !closing.has(id)),
				};
			});
		},
		[patch],
	);

	const reorderTabs = useCallback(
		(threadId: string, order: string[]) =>
			patch(threadId, (t) =>
				order.length === t.order.length &&
				order.every((id) => t.order.includes(id))
					? { ...t, order }
					: t,
			),
		[patch],
	);
	const keepTab = useCallback(
		(threadId: string, tabId: string) =>
			patch(threadId, (t) =>
				t.preview === tabId ? { ...t, preview: null } : t,
			),
		[patch],
	);
	const showConversation = useCallback(
		(threadId: string) =>
			patch(threadId, (t) =>
				t.active === CONVERSATION ? t : { ...t, active: CONVERSATION },
			),
		[patch],
	);
	// Inbox links point at what an agent said, so they land on the conversation, whatever tab was open last.
	const cameFrom = useRef(route.name);
	useLayoutEffect(() => {
		if (viewing && cameFrom.current === "inbox") showConversation(viewing);
		cameFrom.current = route.name;
	}, [route.name, viewing, showConversation]);

	const patchTabs = useCallback<FilesValue["patchTabs"]>(
		(threadId, change) => patch(threadId, (t) => ({ ...t, ...change })),
		[patch],
	);

	const tabsFor = useCallback(
		(threadId: string) => tabs[threadId] ?? emptyTabs,
		[tabs],
	);
	const setEditor = useCallback((id: string) => setEditorId(id), []);
	const setPanelOpen = useCallback(
		(open: boolean) => setPanel((p) => ({ ...p, open })),
		[],
	);
	const setPanelView = useCallback(
		(view: SidebarView) => setPanel((p) => ({ ...p, view })),
		[],
	);
	const setPanelWidth = useCallback(
		(width: number) =>
			setPanel((p) => ({
				...p,
				width: Math.min(PANEL_MAX, Math.max(PANEL_MIN, Math.round(width))),
			})),
		[],
	);

	const value = useMemo<FilesValue>(
		() => ({
			editor: editors.find((e) => e.id === editorId) ?? firstEditor(),
			setEditor,
			panel,
			setPanelOpen,
			setPanelView,
			setPanelWidth,
			tabsFor,
			openFile,
			openTab,
			selectTab,
			closeTabs,
			reorderTabs,
			keepTab,
			showConversation,
			patchTabs,
			folders,
			loadFolder,
			files,
			loadFile,
			changes,
			loadChanges,
		}),
		[
			editorId,
			setEditor,
			panel,
			setPanelOpen,
			setPanelView,
			setPanelWidth,
			tabsFor,
			openFile,
			openTab,
			selectTab,
			closeTabs,
			reorderTabs,
			keepTab,
			showConversation,
			patchTabs,
			folders,
			loadFolder,
			files,
			loadFile,
			changes,
			loadChanges,
		],
	);

	return (
		<FilesContext.Provider value={value}>{children}</FilesContext.Provider>
	);
}

// eslint-disable-next-line react-refresh/only-export-components
export function useFiles() {
	const ctx = useContext(FilesContext);
	if (!ctx) throw new Error("useFiles must be used within FilesProvider");
	return ctx;
}
