import { GitBranchIcon, InfoIcon, RefreshCwIcon, SearchIcon, XIcon } from "lucide-react"
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Button, cn, FileTree, Input, SheetTitle, Skeleton, type FileChange, type FileTreeNode } from "@primepaw/ui"

import { diskKey, parseFileTab, searchFiles, watchFiles, type FileRoot, type ThreadFiles } from "@/data/files"
import { useFiles, type FolderState } from "@/data/files-store"
import type { Thread } from "@/data/types"

import { useFileActions } from "./use-file-actions"

/* A node's id is its root and its path from there: `web:e2e/checkout.spec.ts`. A root's own path is empty. */
const nodeId = (rootId: string, path: string) => `${rootId}:${path}`
const parseNode = (id: string) => {
  const at = id.indexOf(":")
  return { rootId: id.slice(0, at), path: id.slice(at + 1) }
}

const rootBadge = (root: FileRoot) =>
  root.kind === "worktree" ? (
    <>
      <GitBranchIcon aria-hidden />
      <span className="sr-only">Worktree on </span>
      {root.branch}
    </>
  ) : (
    "Folder"
  )

interface Found {
  path: string
  change?: FileChange
}

/** The folders that hold a set of files, and nothing else: what the Changed and filtered views show. */
function narrowed(root: FileRoot, items: Found[]) {
  interface Dir {
    path: string
    dirs: Map<string, Dir>
    files: (Found & { name: string })[]
  }
  const top: Dir = { path: "", dirs: new Map(), files: [] }
  for (const item of items) {
    const parts = item.path.split("/")
    const name = parts.pop() ?? item.path
    let at = top
    for (const part of parts) {
      let next = at.dirs.get(part)
      if (!next) {
        next = { path: at.path ? `${at.path}/${part}` : part, dirs: new Map(), files: [] }
        at.dirs.set(part, next)
      }
      at = next
    }
    at.files.push({ ...item, name })
  }
  const folderIds: string[] = []
  const byName = (a: string, b: string) => a.localeCompare(b, "en", { sensitivity: "base" })
  const hasChanges = (dir: Dir): boolean => dir.files.some((f) => f.change) || [...dir.dirs.values()].some(hasChanges)
  const nodes = (dir: Dir): FileTreeNode[] => [
    ...[...dir.dirs.entries()]
      .sort(([a], [b]) => byName(a, b))
      .map(([name, sub]): FileTreeNode => {
        const id = nodeId(root.id, sub.path)
        folderIds.push(id)
        return { id, name, kind: "folder", children: nodes(sub), containsChanges: hasChanges(sub) }
      }),
    ...dir.files.sort((a, b) => byName(a.name, b.name)).map((f): FileTreeNode => ({ id: nodeId(root.id, f.path), name: f.name, kind: "file", change: f.change })),
  ]
  return { nodes: nodes(top), folderIds }
}

export interface FilesPanelProps {
  thread: Thread
  files: ThreadFiles
  /** Shown in a sheet over the thread, on a narrow screen: it closes once a file is chosen. */
  sheet?: boolean
  onPicked?: () => void
}

/**
 * The thread's files: a tree of its worktree or its workspace's folders, with a
 * filter and a switch to only what has changed. Give it the thread's id as its key.
 */
export function FilesPanel({ thread, files, sheet, onPicked }: FilesPanelProps) {
  const { roots, note } = files
  const { tabsFor, patchTabs, openFile, folders, loadFolder, changes } = useFiles()
  const tabs = tabsFor(thread.id)
  const actionsFor = useFileActions(thread.id, onPicked)
  // One folder needs no row of its own: its name goes in the header and its entries start the tree.
  const single = roots.length === 1 ? roots[0] : null

  const query = tabs.filter.trim()
  const changedOnly = tabs.changedOnly
  const narrow = changedOnly || query !== ""

  /* The full tree */

  const expanded = useMemo(() => tabs.expanded ?? (roots.length > 1 ? [nodeId(roots[0].id, "")] : []), [tabs.expanded, roots])
  const rootOf = (id: string) => roots.find((r) => r.id === id)

  // Read every open folder that hasn't been read: on first show, and after a link opened a file deep inside.
  useEffect(() => {
    for (const id of single ? [nodeId(single.id, ""), ...expanded] : expanded) {
      const { rootId, path } = parseNode(id)
      const root = roots.find((r) => r.id === rootId)
      if (root && !folders[diskKey(root.diskId, path)]) loadFolder(root.diskId, path)
    }
  }, [expanded, single, roots, folders, loadFolder])

  const tree = useMemo(() => {
    const open = new Set(expanded)
    const under = (state: FolderState | undefined) => ({ loading: state?.status === "loading", error: state?.status === "error" ? state.error : undefined })
    const entries = (root: FileRoot, path: string, ignoredAbove: boolean): FileTreeNode[] | undefined =>
      folders[diskKey(root.diskId, path)]?.entries?.map((e): FileTreeNode => {
        const id = nodeId(root.id, e.path)
        const ignored = ignoredAbove || e.ignored
        if (e.kind === "file") return { id, name: e.name, kind: "file", change: e.change, ignored }
        return {
          id,
          name: e.name,
          kind: "folder",
          ignored,
          containsChanges: e.containsChanges,
          children: open.has(id) ? entries(root, e.path, Boolean(ignored)) : undefined,
          ...under(folders[diskKey(root.diskId, e.path)]),
        }
      })
    if (single) return entries(single, "", false)
    return roots.map((root): FileTreeNode => {
      const id = nodeId(root.id, "")
      return {
        id,
        name: root.name,
        kind: "folder",
        badge: rootBadge(root),
        containsChanges: Boolean(changes[root.diskId]?.length),
        children: open.has(id) ? entries(root, "", false) : undefined,
        ...under(folders[diskKey(root.diskId, "")]),
      }
    })
  }, [expanded, single, roots, folders, changes])

  /* Filtering: a search of names and paths, kept up to date as agents write. */

  const [found, setFound] = useState<{ query: string; byRoot: Record<string, Found[]> } | null>(null)
  const [writes, setWrites] = useState(0)
  useEffect(() => watchFiles(() => setWrites((n) => n + 1)), [])
  useEffect(() => {
    if (!query || changedOnly) return
    let stale = false
    const timer = window.setTimeout(() => {
      void Promise.all(roots.map((root) => searchFiles(root.diskId, query).then((list) => [root.id, list] as const))).then((pairs) => {
        if (!stale) setFound({ query, byRoot: Object.fromEntries(pairs) })
      })
    }, 150)
    return () => {
      stale = true
      window.clearTimeout(timer)
    }
  }, [query, changedOnly, roots, writes])

  // Folders in a narrowed view start open. These are the ones you closed.
  const [closed, setClosed] = useState<string[]>([])

  const narrowedView = useMemo(() => {
    if (!narrow) return null
    const q = query.toLowerCase()
    const perRoot = roots.map((root) => {
      const items: Found[] | undefined = changedOnly ? changes[root.diskId]?.filter((c) => !q || c.path.toLowerCase().includes(q)) : found?.byRoot[root.id]
      return { root, items }
    })
    // Still asking: nothing to show yet. A newer search keeps the last results up until its own arrive.
    if (perRoot.some((r) => !r.items)) return { loading: true, nodes: [], folderIds: [] }
    const nodes: FileTreeNode[] = []
    const folderIds: string[] = []
    for (const { root, items = [] } of perRoot) {
      if (!items.length) continue
      const built = narrowed(root, items)
      folderIds.push(...built.folderIds)
      if (single) nodes.push(...built.nodes)
      else {
        const id = nodeId(root.id, "")
        folderIds.push(id)
        nodes.push({ id, name: root.name, kind: "folder", badge: rootBadge(root), children: built.nodes, containsChanges: built.nodes.some((n) => n.change || n.containsChanges) })
      }
    }
    return { loading: false, nodes, folderIds }
  }, [narrow, query, changedOnly, roots, changes, found, single])

  const changedCount = roots.every((r) => changes[r.diskId]) ? roots.reduce((n, r) => n + (changes[r.diskId]?.length ?? 0), 0) : undefined

  /* The file in the active tab is highlighted, and the folders above it open to show it. */

  const activeRef = parseFileTab(tabs.active)
  const activeId = activeRef ? nodeId(activeRef.rootId, activeRef.path) : undefined
  const reveal = useRef({ expanded, single: Boolean(single) })
  useEffect(() => {
    reveal.current = { expanded, single: Boolean(single) }
  })
  useEffect(() => {
    if (!activeId) return
    const { rootId, path } = parseNode(activeId)
    const parts = path.split("/").slice(0, -1)
    const above = parts.map((_, i) => nodeId(rootId, parts.slice(0, i + 1).join("/")))
    if (!reveal.current.single) above.unshift(nodeId(rootId, ""))
    const missing = above.filter((id) => !reveal.current.expanded.includes(id))
    if (missing.length) patchTabs(thread.id, { expanded: [...reveal.current.expanded, ...missing] })
  }, [activeId, thread.id, patchTabs])

  /* Where you had scrolled to comes back with the thread. */

  const scroller = useRef<HTMLDivElement>(null)
  const scrolledTo = useRef(tabs.scrollTop)
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop = scrolledTo.current
    return () => patchTabs(thread.id, { scrollTop: scrolledTo.current })
  }, [thread.id, patchTabs])

  const onToggle = (node: FileTreeNode, open: boolean) => {
    if (narrow) return setClosed((ids) => (open ? ids.filter((id) => id !== node.id) : [...ids, node.id]))
    patchTabs(thread.id, { expanded: open ? [...expanded, node.id] : expanded.filter((id) => id !== node.id) })
    const { rootId, path } = parseNode(node.id)
    const root = rootOf(rootId)
    // Opening a folder that failed last time tries it again.
    if (open && root && folders[diskKey(root.diskId, path)]?.status === "error") loadFolder(root.diskId, path, true)
  }

  const treeProps = {
    activeId,
    onToggle,
    onOpen: (node: FileTreeNode, how: "preview" | "keep") => {
      openFile(thread.id, parseNode(node.id), how)
      onPicked?.()
    },
    onRetry: (node: FileTreeNode) => {
      const { rootId, path } = parseNode(node.id)
      const root = rootOf(rootId)
      if (root) loadFolder(root.diskId, path, true)
    },
    actions: (node: FileTreeNode) => {
      const { rootId, path } = parseNode(node.id)
      const root = rootOf(rootId)
      return root ? actionsFor({ root, path, kind: node.kind, gone: node.change === "deleted", changed: Boolean(node.change) }) : []
    },
  }

  const singleState = single ? folders[diskKey(single.diskId, "")] : undefined
  const Title = sheet ? SheetTitle : "h2"

  return (
    <div data-slot="files-panel" className="flex min-h-0 flex-1 flex-col bg-sidebar text-sidebar-foreground">
      <header className="flex h-9 shrink-0 items-center gap-2 border-b pr-2 pl-3">
        <Title className="text-[13px] font-semibold">Files</Title>
        {single && (
          <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground" title={single.path}>
            <span className="truncate">{single.name}</span>
            {single.branch && (
              <>
                <GitBranchIcon aria-hidden className="ml-1 size-3 shrink-0" />
                <span className="sr-only">worktree on</span>
                <span className="truncate">{single.branch}</span>
              </>
            )}
          </span>
        )}
        <button
          type="button"
          aria-pressed={changedOnly}
          title="Show only the files that have changed"
          onClick={() => patchTabs(thread.id, { changedOnly: !changedOnly })}
          className={cn(
            "ml-auto flex h-6 shrink-0 items-center gap-1.5 rounded-md border px-2 text-xs font-medium text-muted-foreground outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring",
            changedOnly && "border-transparent bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground",
          )}
        >
          Changed
          {changedCount !== undefined && <span className="tabular-nums">{changedCount}</span>}
        </button>
      </header>

      <div className="relative shrink-0 border-b p-2">
        <SearchIcon aria-hidden className="pointer-events-none absolute top-1/2 left-4 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={tabs.filter}
          onChange={(e) => patchTabs(thread.id, { filter: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Escape" && tabs.filter) {
              e.stopPropagation()
              patchTabs(thread.id, { filter: "" })
            }
          }}
          aria-label="Filter files"
          placeholder="Filter files"
          spellCheck={false}
          autoComplete="off"
          className="h-7 px-7 text-[13px] md:text-[13px]"
        />
        {tabs.filter && (
          <button
            type="button"
            aria-label="Clear filter"
            onClick={() => patchTabs(thread.id, { filter: "" })}
            className="absolute top-1/2 right-3.5 grid size-5 -translate-y-1/2 place-items-center rounded-sm text-muted-foreground outline-none hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <XIcon aria-hidden className="size-3.5" />
          </button>
        )}
      </div>

      {note && (
        <p className="flex shrink-0 items-start gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
          <InfoIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {note}
        </p>
      )}

      <div
        ref={scroller}
        onScroll={(e) => {
          scrolledTo.current = e.currentTarget.scrollTop
        }}
        className="min-h-0 flex-1 overflow-y-auto"
      >
        {narrowedView ? (
          narrowedView.loading ? (
            <Rows label={changedOnly ? "Loading changed files…" : "Searching…"} />
          ) : narrowedView.nodes.length === 0 ? (
            <Nothing
              title={query ? `No ${changedOnly ? "changed " : ""}files match “${query}”` : "No changes"}
              detail={
                query
                  ? "The filter looks at file names and paths. Folders Git ignores aren't searched."
                  : "Files that agents add, edit or delete in this thread are listed here."
              }
            />
          ) : (
            <FileTree
              aria-label={changedOnly ? "Changed files" : "Files that match the filter"}
              nodes={narrowedView.nodes}
              expanded={narrowedView.folderIds.filter((id) => !closed.includes(id))}
              {...treeProps}
            />
          )
        ) : single && !tree ? (
          singleState?.status === "error" ? (
            <div className="space-y-2 p-3 text-[13px]">
              <p className="text-destructive-foreground">{singleState.error}</p>
              <Button variant="outline" size="xs" onClick={() => loadFolder(single.diskId, "", true)}>
                <RefreshCwIcon data-icon="inline-start" /> Retry
              </Button>
            </div>
          ) : (
            <Rows label={`Loading ${single.name}…`} />
          )
        ) : tree?.length === 0 ? (
          <Nothing title="This folder is empty" detail="Files appear here as soon as an agent writes one." />
        ) : (
          <FileTree aria-label="Files" nodes={tree ?? []} expanded={expanded} {...treeProps} />
        )}
      </div>
    </div>
  )
}

/** Placeholder rows while a listing is on its way. */
function Rows({ label }: { label: string }) {
  return (
    <div aria-busy="true" className="py-1">
      <span className="sr-only">{label}</span>
      {[48, 62, 40, 70, 54, 36].map((w, i) => (
        <div key={i} aria-hidden className="flex h-[26px] items-center gap-1.5 px-2">
          <Skeleton className="size-3.5 shrink-0 rounded-sm" />
          <Skeleton className="h-2.5" style={{ width: `${w}%` }} />
        </div>
      ))}
    </div>
  )
}

function Nothing({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="space-y-1 px-4 py-8 text-center text-[13px]">
      <p className="font-medium">{title}</p>
      <p className="text-xs text-pretty text-muted-foreground">{detail}</p>
    </div>
  )
}
