import {
	Button,
	SheetClose,
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@primepaw/ui";
import { FolderTreeIcon, GitBranchIcon, XIcon } from "lucide-react";

import type { ThreadFiles } from "@/data/files";
import { type SidebarView, useFiles } from "@/data/files-store";
import { useGit } from "@/data/git-store";
import type { Thread } from "@/data/types";

import { FilesPanel } from "./files-panel";
import { GitPanel } from "./git-panel";

export interface ThreadSidebarProps {
	thread: Thread;
	files: ThreadFiles;
	/** Shown in a sheet over the thread, on a narrow screen: it gets a close button, and closes once something is opened from it. */
	sheet?: boolean;
	onPicked?: () => void;
}

/** A thread's sidebar: its files and its Git view, switched by a row of icons. The view you were on carries across threads. */
export function ThreadSidebar({
	thread,
	files,
	sheet,
	onPicked,
}: ThreadSidebarProps) {
	const { panel, setPanelView } = useFiles();
	const { unseen } = useGit();
	const news = unseen.includes(thread.id) && panel.view !== "git";
	const body = "flex min-h-0 flex-1 flex-col";
	return (
		<Tabs
			data-slot="thread-sidebar"
			value={panel.view}
			onValueChange={(view) => setPanelView(view as SidebarView)}
			className="min-h-0 flex-1 gap-0 bg-sidebar text-sidebar-foreground"
		>
			<div className="flex h-9 shrink-0 items-center border-b px-1.5">
				<TabsList variant="icon" aria-label="Sidebar views">
					<TabsTrigger value="files" aria-label="Files" title="Files">
						<FolderTreeIcon aria-hidden />
					</TabsTrigger>
					<TabsTrigger
						value="git"
						aria-label={news ? "Git: a pull request has news" : "Git"}
						title="Git"
					>
						<GitBranchIcon aria-hidden />
						{news && (
							<span
								aria-hidden
								data-slot="news-dot"
								className="absolute top-1 right-1 size-1.5 rounded-full bg-info"
							/>
						)}
					</TabsTrigger>
				</TabsList>
				{sheet && (
					<SheetClose asChild>
						<Button
							variant="ghost"
							size="icon-xs"
							className="ml-auto"
							aria-label="Close sidebar"
						>
							<XIcon />
						</Button>
					</SheetClose>
				)}
			</div>
			<TabsContent value="files" className={body}>
				<FilesPanel
					key={thread.id}
					thread={thread}
					files={files}
					sheet={sheet}
					onPicked={onPicked}
				/>
			</TabsContent>
			<TabsContent value="git" className={body}>
				<GitPanel
					key={thread.id}
					thread={thread}
					files={files}
					sheet={sheet}
					onPicked={onPicked}
				/>
			</TabsContent>
		</Tabs>
	);
}
