import { CopyIcon, ExternalLinkIcon, EyeIcon, FileDiffIcon, FileSymlinkIcon } from "lucide-react"
import { useCallback, useMemo } from "react"
import { toast, type MenuAction } from "@primepaw/ui"

import { gitChanges, rootsFor, type FileRoot, type ThreadFiles } from "@/data/files"
import { useFiles } from "@/data/files-store"
import { diffTabId } from "@/data/git"
import { useStore } from "@/data/store"
import type { Thread } from "@/data/types"

/** The folders a thread's files come from. The same object until the thread's worktree or workspace changes. */
export function useThreadFiles(thread: Pick<Thread, "workspaceId" | "worktree"> | null): ThreadFiles {
  const { workspaces } = useStore()
  const workspace = thread ? workspaces.items.find((w) => w.id === thread.workspaceId) : undefined
  const worktree = thread?.worktree
  return useMemo(() => rootsFor({ worktree }, workspace), [worktree, workspace])
}

/** A file or folder the actions are for. An empty path is the root folder itself. */
export interface FileTarget {
  root: FileRoot
  path: string
  kind: "file" | "folder"
  /** Deleted: there is nothing left to open. */
  gone?: boolean
  /** Git reports a change to it, so there is a diff to see. */
  changed?: boolean
}

/**
 * What you can do with a file from the tree, a tab or the file itself: View File,
 * View Changes when it has any, Open in your editor, Copy Path and Copy Relative
 * Path. Folders have no View File.
 */
export function useFileActions(threadId: string, onView?: () => void) {
  const { editor, openFile, openTab } = useFiles()
  return useCallback(
    ({ root, path, kind, gone, changed }: FileTarget, { view = true } = {}): MenuAction[] => {
      const name = path ? (path.split("/").pop() ?? path) : root.name
      const copy = (text: string, what: string) => {
        // The clipboard can refuse (an unfocused window); the toast still says what was meant to be copied.
        void navigator.clipboard?.writeText(text).catch(() => {})
        toast(`${what} copied`, { description: text })
      }
      const actions: MenuAction[] = []
      if (kind === "file" && view) {
        actions.push({
          id: "view",
          label: "View File",
          icon: EyeIcon,
          disabled: gone,
          onSelect: () => {
            openFile(threadId, { rootId: root.id, path }, "keep")
            onView?.()
          },
        })
      }
      if (kind === "file" && changed) {
        actions.push({
          id: "changes",
          label: "View Changes",
          icon: FileDiffIcon,
          onSelect: () => {
            // What isn't committed yet, if anything; otherwise what the branch's commits did to it.
            const git = gitChanges(root.diskId)
            const scope = git.uncommitted.some((c) => c.path === path) ? "work" : "branch"
            // A file that was moved shows its changes under the name it has now.
            const now = git.committed.find((c) => c.previousPath === path)?.path ?? path
            openTab(threadId, diffTabId(root.id, scope, now), "keep")
            onView?.()
          },
        })
      }
      actions.push(
        // The mock has no editor to hand the file to, so it says what would have happened.
        { id: "editor", label: `Open in ${editor.name}`, icon: ExternalLinkIcon, disabled: gone, onSelect: () => toast(`Opened ${name} in ${editor.name}`) },
        { id: "copy-path", label: "Copy Path", icon: CopyIcon, separator: true, onSelect: () => copy(path ? `${root.path}/${path}` : root.path, "Path") },
        { id: "copy-relative-path", label: "Copy Relative Path", icon: FileSymlinkIcon, onSelect: () => copy(path || ".", "Relative path") },
      )
      return actions
    },
    [threadId, editor.name, openFile, openTab, onView],
  )
}
