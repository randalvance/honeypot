import { EllipsisIcon, ExternalLinkIcon, FileDiffIcon } from "lucide-react"
import { useEffect, useState } from "react"
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuTrigger, FileView, MenuActionItems } from "@primepaw/ui"

import { diskKey, formatBytes, type FileRoot } from "@/data/files"
import { useFiles } from "@/data/files-store"
import { useStore } from "@/data/store"

import { useFileActions } from "./use-file-actions"

/** How long "Tester updated this" stays up after a write. */
const NOTE_MS = 30_000

/** Seconds since `at`, counted while it is recent; null once it isn't. */
function useSecondsSince(at: number | undefined, forMs: number) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (at === undefined) return
    const tick = window.setInterval(() => setNow(Date.now()), 1000)
    const stop = window.setTimeout(() => window.clearInterval(tick), forMs + 1500)
    return () => {
      window.clearInterval(tick)
      window.clearTimeout(stop)
    }
  }, [at, forMs])
  if (at === undefined) return null
  const elapsed = Math.max(now, at) - at
  return elapsed < forMs ? Math.floor(elapsed / 1000) : null
}

/** One open file, as the body of its tab. `root` is missing when the folder it was in has left the workspace. */
export function FileTabView({ threadId, root, path }: { threadId: string; root: FileRoot | undefined; path: string }) {
  const { files, loadFile, changes } = useFiles()
  const { agents } = useStore()
  const actionsFor = useFileActions(threadId)

  const state = root ? files[diskKey(root.diskId, path)] : undefined
  const diskId = root?.diskId
  const known = Boolean(state)
  useEffect(() => {
    if (diskId && !known) loadFile(diskId, path)
  }, [diskId, path, known, loadFile])

  const seconds = useSecondsSince(state?.updated?.at, NOTE_MS)
  const segments = path.split("/")
  const name = segments[segments.length - 1]

  if (!root) return <FileView path={segments} state="deleted" className="h-full" />

  const change = changes[root.diskId]?.find((c) => c.path === path)?.change
  const menu = actionsFor({ root, path, kind: "file", gone: state?.status === "deleted", changed: Boolean(change) }, { view: false })
  const viewChanges = menu.find((a) => a.id === "changes")
  const openInEditor = menu.find((a) => a.id === "editor")
  const by = state?.updated ? (agents.items.find((a) => a.id === state.updated?.by)?.name ?? "An agent") : null

  return (
    <FileView
      className="h-full"
      path={[root.name, ...segments]}
      change={change}
      state={!state || state.status === "loading" ? "loading" : state.status}
      error={state?.error}
      onRetry={() => loadFile(root.diskId, path, true)}
      content={state?.data?.content}
      size={state?.data ? formatBytes(state.data.bytes) : undefined}
      onCopyPath={menu.find((a) => a.id === "copy-path")?.onSelect}
      note={
        by && seconds !== null && state?.status === "ready" ? (
          <>
            {by} updated this
            {/* The count is for the eye only, so it isn't read out again every second. */}
            <span aria-hidden> {seconds < 5 ? "just now" : `${seconds}s ago`}</span>
          </>
        ) : undefined
      }
      actions={
        <>
          {viewChanges && (
            <Button variant="ghost" size="xs" onClick={viewChanges.onSelect}>
              <FileDiffIcon data-icon="inline-start" />
              {viewChanges.label}
            </Button>
          )}
          {openInEditor && (
            <Button variant="ghost" size="xs" disabled={openInEditor.disabled} onClick={openInEditor.onSelect}>
              <ExternalLinkIcon data-icon="inline-start" />
              {openInEditor.label}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-xs" aria-label={`Actions for ${name}`}>
                <EllipsisIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <MenuActionItems actions={menu} menu="dropdown" />
            </DropdownMenuContent>
          </DropdownMenu>
        </>
      }
    />
  )
}
