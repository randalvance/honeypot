import { ChevronRightIcon, EllipsisIcon, FolderIcon, FolderOpenIcon, RefreshCwIcon } from "lucide-react"
import * as React from "react"

import { cn } from "@ui/lib/utils"
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@ui/components/ui/context-menu"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@ui/components/ui/dropdown-menu"
import { Skeleton } from "@ui/components/ui/skeleton"
import { FileTypeGlyph } from "@ui/components/primepaw/file-icon"
import { MenuActionItems, type MenuAction } from "@ui/components/primepaw/menu-actions"

/** How a file differs from the point it is compared with. */
export type FileChange = "added" | "modified" | "deleted"

export interface FileTreeNode {
  id: string
  name: string
  kind: "file" | "folder"
  /** A folder's entries, once they are known. Leave it out until they have been read. */
  children?: FileTreeNode[]
  /** The folder is being read. Placeholder rows show under it until `children` arrives. */
  loading?: boolean
  /** The folder couldn't be read. Shown under it, with Retry. */
  error?: string
  change?: FileChange
  /** A folder with changed files somewhere inside it. */
  containsChanges?: boolean
  /** Ignored by Git: dimmed. */
  ignored?: boolean
  /** Dimmed text after the name, such as the folder a search result is in. */
  hint?: string
  /** A label after a top-level folder's name: "Worktree · fix/flaky-checkout", "Folder". */
  badge?: React.ReactNode
  /** Anything to show at the end of the row, before the change mark: a count, a size. Not interactive. */
  trailing?: React.ReactNode
}

export interface FileTreeProps extends Omit<React.ComponentProps<"div">, "onToggle"> {
  nodes: FileTreeNode[]
  /** Ids of the folders that are open. */
  expanded: string[]
  /** A folder was opened or closed. Read its entries here if they aren't known yet. */
  onToggle: (node: FileTreeNode, open: boolean) => void
  /** The file to highlight: the one being shown elsewhere. */
  activeId?: string
  /**
   * A file was chosen. `preview` is a look (a click, or Space); `keep` means it should
   * stay open (a double-click, or Enter).
   */
  onOpen?: (node: FileTreeNode, how: "preview" | "keep") => void
  /** Retry reading a folder that failed. */
  onRetry?: (node: FileTreeNode) => void
  /** The actions for a file or folder: its right-click menu, and its "…" button. */
  actions?: (node: FileTreeNode) => MenuAction[]
  "aria-label": string
}

/** A row under an open folder that stands in for its entries. */
interface UnderRow<T extends string> {
  type: T
  key: string
  node: FileTreeNode
  level: number
  parentId: string
}
type Row =
  | { type: "node"; key: string; node: FileTreeNode; level: number; pos: number; size: number; parentId?: string }
  | UnderRow<"loading">
  | UnderRow<"error">
  | UnderRow<"empty">

function flatten(nodes: FileTreeNode[], open: Set<string>, level = 1, parentId?: string, out: Row[] = []) {
  nodes.forEach((node, i) => {
    out.push({ type: "node", key: node.id, node, level, pos: i + 1, size: nodes.length, parentId })
    if (node.kind !== "folder" || !open.has(node.id)) return
    const under = { node, level: level + 1, parentId: node.id }
    if (node.error) out.push({ type: "error", key: `${node.id}\u0000error`, ...under })
    else if (node.children?.length) flatten(node.children, open, level + 1, node.id, out)
    else if (node.children) out.push({ type: "empty", key: `${node.id}\u0000empty`, ...under })
    else out.push({ type: "loading", key: `${node.id}\u0000loading`, ...under })
  })
  return out
}

const changes: Record<FileChange, { letter: string; label: string; name: string; mark: string }> = {
  added: { letter: "A", label: "Added", name: "text-success-foreground", mark: "text-success-foreground" },
  modified: { letter: "M", label: "Modified", name: "text-warning-foreground", mark: "text-warning-foreground" },
  deleted: { letter: "D", label: "Deleted", name: "text-muted-foreground line-through", mark: "text-destructive-foreground" },
}

/** The letter and colour that mark a changed file, with the word for assistive technology. */
export function FileChangeMark({ change, className }: { change: FileChange; className?: string }) {
  const c = changes[change]
  return (
    <span data-slot="file-change-mark" data-change={change} className={cn("shrink-0 font-mono text-[11px] font-medium", c.mark, className)}>
      <span aria-hidden>{c.letter}</span>
      <span className="sr-only">{c.label}</span>
    </span>
  )
}

const indent = (level: number) => ({ paddingLeft: 8 + (level - 1) * 16 })
const rowBase =
  "group/row relative flex h-[26px] cursor-default items-center gap-1.5 pr-1.5 outline-none select-none focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-inset"

/**
 * A folder tree for looking around a set of files: folders open in place and can load
 * their entries late, changed files are marked, and each row has a menu of actions.
 * It doesn't scroll by itself; put it in a scrolling container.
 */
export function FileTree({ nodes, expanded, onToggle, activeId, onOpen, onRetry, actions, className, "aria-label": ariaLabel, ...props }: FileTreeProps) {
  const rootRef = React.useRef<HTMLDivElement>(null)
  const open = React.useMemo(() => new Set(expanded), [expanded])
  const rows = React.useMemo(() => flatten(nodes, open), [nodes, open])
  const [focusKey, setFocusKey] = React.useState<string | null>(null)
  const typed = React.useRef({ text: "", at: 0 })

  const focusable = rows.filter((r) => r.type === "node" || r.type === "error")
  // The row the Tab key lands on: where focus last was, else the highlighted file, else the first row.
  const tabStop = focusable.find((r) => r.key === focusKey)?.key ?? focusable.find((r) => r.key === activeId)?.key ?? focusable[0]?.key

  const rowElement = (key: string) => rootRef.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"]`) ?? null
  const focusRow = (key: string | undefined) => {
    if (key !== undefined) rowElement(key)?.focus()
  }

  // Bring the highlighted file into view when it changes, and when its row first shows
  // (its folder may have had to load). Focus stays where it is.
  const activeShown = Boolean(activeId) && rows.some((r) => r.key === activeId)
  React.useEffect(() => {
    if (!activeId || !activeShown) return
    rootRef.current?.querySelector<HTMLElement>(`[data-row="${CSS.escape(activeId)}"]`)?.scrollIntoView({ block: "nearest" })
  }, [activeId, activeShown])

  const openFile = (node: FileTreeNode, how: "preview" | "keep") => {
    if (node.change !== "deleted") onOpen?.(node, how)
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement
    const key = target.dataset.row
    if (key === undefined) {
      // From a button inside a row, Escape or Left goes back to the row.
      if (e.key === "Escape" || e.key === "ArrowLeft") {
        const row = target.closest<HTMLElement>("[data-row]")
        if (row && target.closest("[role='menu']") === null) {
          e.preventDefault()
          row.focus()
        }
      }
      return
    }
    const at = focusable.findIndex((r) => r.key === key)
    const row = focusable[at]
    if (!row) return
    const node = row.type === "node" ? row.node : undefined
    const isOpen = node?.kind === "folder" && open.has(node.id)
    const done = (to?: string) => {
      e.preventDefault()
      focusRow(to)
    }
    switch (e.key) {
      case "ArrowDown":
        return done(focusable[at + 1]?.key)
      case "ArrowUp":
        return done(focusable[at - 1]?.key)
      case "Home":
        return done(focusable[0]?.key)
      case "End":
        return done(focusable[focusable.length - 1]?.key)
      case "ArrowRight":
        if (node?.kind !== "folder") return
        if (!isOpen) {
          e.preventDefault()
          return onToggle(node, true)
        }
        return done(focusable[at + 1]?.parentId === node.id ? focusable[at + 1].key : undefined)
      case "ArrowLeft":
        if (isOpen && node) {
          e.preventDefault()
          return onToggle(node, false)
        }
        return done(row.parentId)
      case "Enter":
      case " ":
        if (!node) return
        e.preventDefault()
        if (node.kind === "folder") onToggle(node, !isOpen)
        else openFile(node, e.key === "Enter" ? "keep" : "preview")
        return
      case "ContextMenu":
      case "F10": {
        if (e.key === "F10" && !e.shiftKey) return
        // Browsers on macOS don't open a context menu from the keyboard, so ask for one.
        e.preventDefault()
        const r = target.getBoundingClientRect()
        target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 24, clientY: r.bottom - 2 }))
        return
      }
    }
    // Type a name to jump to it.
    if (e.key.length === 1 && e.key !== " " && !e.metaKey && !e.ctrlKey && !e.altKey) {
      const now = Date.now()
      const text = (now - typed.current.at < 600 ? typed.current.text : "") + e.key.toLowerCase()
      typed.current = { text, at: now }
      const named = focusable.filter((r) => r.type === "node")
      const from = named.findIndex((r) => r.key === key)
      // A repeated first letter steps to the next match; a longer run narrows from where you are.
      const candidates = [...named.slice(from + (text.length === 1 ? 1 : 0)), ...named.slice(0, from + (text.length === 1 ? 1 : 0))]
      const match = candidates.find((r) => r.node.name.toLowerCase().startsWith(text))
      if (match) done(match.key)
    }
  }

  return (
    <div
      ref={rootRef}
      role="treegrid"
      aria-label={ariaLabel}
      data-slot="file-tree"
      className={cn("py-1 text-[13px] text-sidebar-foreground", className)}
      onKeyDown={onKeyDown}
      {...props}
    >
      {rows.map((row) => {
        const { node, level } = row
        const stop = row.key === tabStop

        if (row.type === "loading") {
          return (
            <div key={row.key} role="row" aria-level={level} data-slot="file-tree-loading">
              <div role="gridcell">
                <span className="sr-only">Loading {node.name}…</span>
                {[56, 40, 64].map((w, i) => (
                  <div key={i} aria-hidden className="flex h-[26px] items-center gap-1.5" style={indent(level)}>
                    <span className="size-3.5 shrink-0" />
                    <Skeleton className="size-3.5 shrink-0 rounded-sm" />
                    <Skeleton className="h-2.5" style={{ width: `${w}%` }} />
                  </div>
                ))}
              </div>
            </div>
          )
        }

        if (row.type === "empty") {
          return (
            <div key={row.key} role="row" aria-level={level} data-slot="file-tree-empty">
              <div role="gridcell" className="flex h-[26px] items-center text-muted-foreground" style={indent(level)}>
                <span className="pl-10">Empty folder</span>
              </div>
            </div>
          )
        }

        if (row.type === "error") {
          return (
            <div
              key={row.key}
              role="row"
              aria-level={level}
              tabIndex={stop ? 0 : -1}
              data-row={row.key}
              data-slot="file-tree-error"
              onFocus={() => setFocusKey(row.key)}
              className={cn(rowBase, "h-auto min-h-[26px] items-start gap-2 py-1")}
              style={indent(level)}
            >
              <div role="gridcell" className="min-w-0 flex-1 pl-5 text-destructive-foreground">
                {node.error}
              </div>
              {onRetry && (
                <div role="gridcell" className="shrink-0">
                  <button
                    type="button"
                    tabIndex={stop ? 0 : -1}
                    onClick={() => onRetry(node)}
                    className="flex h-5 items-center gap-1 rounded-sm px-1.5 text-xs font-medium outline-none hover:bg-foreground/10 focus-visible:ring-2 focus-visible:ring-sidebar-ring"
                  >
                    <RefreshCwIcon aria-hidden className="size-3" />
                    Retry<span className="sr-only"> reading {node.name}</span>
                  </button>
                </div>
              )}
            </div>
          )
        }

        const folder = node.kind === "folder"
        const isOpen = folder && open.has(node.id)
        const active = node.id === activeId
        const deleted = node.change === "deleted"
        const menu = actions?.(node) ?? []
        const FolderGlyph = isOpen ? FolderOpenIcon : FolderIcon

        const element = (
          <div
            key={row.key}
            role="row"
            aria-level={level}
            aria-posinset={row.pos}
            aria-setsize={row.size}
            aria-expanded={folder ? isOpen : undefined}
            aria-selected={active}
            aria-disabled={deleted || undefined}
            aria-busy={(folder && isOpen && node.loading) || undefined}
            tabIndex={stop ? 0 : -1}
            data-row={row.key}
            data-slot="file-tree-row"
            data-kind={node.kind}
            data-active={active ? "" : undefined}
            onFocus={() => setFocusKey(row.key)}
            onClick={(e) => {
              if ((e.target as HTMLElement).closest("button")) return
              if (folder) onToggle(node, !isOpen)
              else openFile(node, "preview")
            }}
            onDoubleClick={(e) => {
              if (!folder && !(e.target as HTMLElement).closest("button")) openFile(node, "keep")
            }}
            className={cn(
              rowBase,
              "hover:bg-sidebar-accent/60",
              active && "bg-sidebar-accent text-sidebar-accent-foreground hover:bg-sidebar-accent",
              level === 1 && node.badge && "font-semibold",
            )}
            style={indent(level)}
          >
            <div role="gridcell" className="flex min-w-0 flex-1 items-center gap-1.5">
              {folder ? (
                <ChevronRightIcon aria-hidden className={cn("size-3.5 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90")} />
              ) : (
                <span aria-hidden className="size-3.5 shrink-0" />
              )}
              {folder ? (
                <FolderGlyph aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              ) : (
                <FileTypeGlyph name={node.name} className={cn("size-3.5 shrink-0", node.change ? changes[node.change].mark : "text-muted-foreground")} />
              )}
              <span className={cn("truncate", node.ignored && "text-muted-foreground", node.change && changes[node.change].name)}>{node.name}</span>
              {node.ignored && <span className="sr-only">, ignored by Git</span>}
              {node.hint && <span className="truncate text-xs font-normal text-muted-foreground">{node.hint}</span>}
              {node.badge && (
                <span className="flex shrink-0 items-center gap-1 rounded-sm border px-1 text-[11px] leading-4 font-normal text-muted-foreground [&_svg]:size-3">
                  {node.badge}
                </span>
              )}
              <span className="ml-auto flex shrink-0 items-center gap-1.5 pl-1">
                {node.trailing}
                {node.change && <FileChangeMark change={node.change} />}
                {folder && node.containsChanges && (
                  <>
                    <span aria-hidden className="size-1.5 rounded-full bg-warning" />
                    <span className="sr-only">Contains changes</span>
                  </>
                )}
              </span>
            </div>
            {menu.length > 0 && (
              <div role="gridcell" className="shrink-0">
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button
                      type="button"
                      tabIndex={stop ? 0 : -1}
                      aria-label={`Actions for ${node.name}`}
                      className="grid size-5 place-items-center rounded-sm text-muted-foreground opacity-0 outline-none group-hover/row:opacity-100 group-focus-within/row:opacity-100 hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring aria-expanded:opacity-100 pointer-coarse:opacity-100"
                    >
                      <EllipsisIcon aria-hidden className="size-3.5" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-52">
                    <MenuActionItems actions={menu} menu="dropdown" />
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            )}
          </div>
        )

        if (!menu.length) return element
        return (
          <ContextMenu key={row.key}>
            <ContextMenuTrigger asChild>{element}</ContextMenuTrigger>
            <ContextMenuContent className="w-52">
              <MenuActionItems actions={menu} menu="context" />
            </ContextMenuContent>
          </ContextMenu>
        )
      })}
    </div>
  )
}
