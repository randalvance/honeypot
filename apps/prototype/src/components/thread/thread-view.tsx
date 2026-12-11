import { FileDiffIcon, MessageSquareIcon, PanelRightIcon } from "lucide-react"
import { useEffect } from "react"
import {
  AgentAvatar,
  Button,
  EntityIcon,
  FileTypeGlyph,
  PageHeader,
  ResizeHandle,
  Sheet,
  SheetContent,
  StatusDot,
  statusLabel,
  TabStrip,
  TabStripPanel,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  type TabStripTab,
} from "@primepaw/ui"

import { Composer } from "@/components/chat/composer"
import { MessageList } from "@/components/chat/message-list"
import { CONVERSATION, PANEL_DEFAULT, PANEL_MAX, PANEL_MIN, parseFileTab } from "@/data/files"
import { useFiles } from "@/data/files-store"
import { parseDiffTab } from "@/data/git"
import { useGit } from "@/data/git-store"
import { requestFor } from "@/data/inbox"
import { useStore } from "@/data/store"
import type { Thread } from "@/data/types"
import { href } from "@/lib/router"
import { useMediaQuery } from "@/lib/use-media-query"

import { DiffTabView } from "./diff-tab-view"
import { FileTabView } from "./file-tab-view"
import { ThreadSidebar } from "./thread-sidebar"
import { useFileActions, useThreadFiles } from "./use-file-actions"

const STRIP = "thread-tabs"

const nameOf = (path: string) => path.split("/").pop() ?? path
const folderOf = (path: string) => path.split("/").slice(0, -1)

export function ThreadView() {
  const { activeThread } = useStore()
  if (!activeThread) {
    return (
      <div className="flex h-svh flex-col">
        <PageHeader>
          <h1 className="text-sm font-medium">Thread not found</h1>
        </PageHeader>
        <p className="p-6 text-sm text-muted-foreground">
          This thread doesn't exist anymore. <a className="underline" href={href({ name: "home" })}>Start a new one</a>.
        </p>
      </div>
    )
  }
  return <ThreadScreen thread={activeThread} />
}

/**
 * A thread: its conversation and the files and diffs you have opened from it, as
 * tabs in one strip, with the sidebar (Files and Git) docked on the right. On a
 * narrow screen the sidebar is a sheet.
 */
function ThreadScreen({ thread }: { thread: Thread }) {
  const { workspaces, agents, inbox } = useStore()
  const { panel, setPanelOpen, setPanelWidth, tabsFor, selectTab, closeTabs, reorderTabs, keepTab, loadChanges, changes } = useFiles()
  const { unseen } = useGit()
  const files = useThreadFiles(thread)
  const actionsFor = useFileActions(thread.id)
  const wide = useMediaQuery("(min-width: 1024px)")

  const ws = workspaces.items.find((w) => w.id === thread.workspaceId)
  const routed = thread.routedTo.flatMap((id) => agents.items.filter((a) => a.id === id))
  // While a question is open, whatever you type here is your answer to it.
  const waiting = requestFor(inbox, { type: "thread", threadId: thread.id })

  const { roots } = files
  // There are no files to show until Triage has picked a workspace.
  const hasFiles = roots.length > 0
  const panelOpen = panel.open && hasFiles
  const tabs = tabsFor(thread.id)

  // What has changed marks the tree and the open files, so ask as soon as the thread is on screen.
  useEffect(() => {
    for (const root of roots) loadChanges(root.diskId)
  }, [roots, loadChanges])

  // The docked panel doesn't turn into a sheet over the thread when the window gets narrow.
  useEffect(() => {
    if (!wide) setPanelOpen(false)
  }, [wide, setPanelOpen])

  // A pull request moved while the sidebar was shut: the button says so.
  const news = unseen.includes(thread.id) && !panelOpen
  const toggleLabel = `${panelOpen ? "Hide" : "Show"} sidebar${news ? ": a pull request has news" : ""}`

  const openFiles = tabs.order.flatMap((id) => {
    const ref = parseFileTab(id)
    return ref ? [{ id, ref, root: roots.find((r) => r.id === ref.rootId) }] : []
  })

  /** Two open files with the same name are told apart by their folder, or by more of the path if that matches too. */
  const hintFor = (file: (typeof openFiles)[number]) => {
    const twins = openFiles.filter((o) => o.id !== file.id && nameOf(o.ref.path) === nameOf(file.ref.path))
    if (!twins.length) return undefined
    const short = (o: (typeof openFiles)[number]) => folderOf(o.ref.path).pop() ?? o.root?.name ?? o.ref.rootId
    const long = (o: (typeof openFiles)[number]) => [o.root?.name ?? o.ref.rootId, ...folderOf(o.ref.path)].join("/")
    return twins.some((o) => short(o) === short(file)) ? long(file) : short(file)
  }

  const openDiffs = tabs.order.flatMap((id) => {
    const ref = parseDiffTab(id)
    return ref ? [{ id, ...ref, root: roots.find((r) => r.id === ref.rootId) }] : []
  })
  /** What a diff tab compares, in a word or two, to tell it from the file's own tab and from its other diffs. */
  const scopeWord = (scope: string) => (scope === "work" ? "uncommitted" : scope === "branch" ? "branch" : scope.slice(2))

  const stripTabs: TabStripTab[] = tabs.order.map((id) => {
    const diff = openDiffs.find((o) => o.id === id)
    if (diff) {
      const name = nameOf(diff.path)
      return {
        id,
        label: name,
        icon: <FileDiffIcon aria-hidden />,
        hint: scopeWord(diff.scope),
        title: `Changes to ${[diff.root?.name ?? diff.rootId, diff.path].join("/")}`,
        preview: tabs.preview === id,
        indicator: tabs.activity.includes(id) ? "activity" : undefined,
        indicatorLabel: "Changed since you looked",
      }
    }
    const file = openFiles.find((o) => o.id === id)
    if (!file) {
      return {
        id,
        label: "Conversation",
        icon: <MessageSquareIcon aria-hidden />,
        closable: false,
        indicator: waiting ? "needs-you" : tabs.activity.includes(id) ? "activity" : undefined,
        indicatorLabel: waiting ? undefined : "New messages",
      }
    }
    const name = nameOf(file.ref.path)
    return {
      id,
      label: name,
      icon: <FileTypeGlyph name={name} aria-hidden />,
      hint: hintFor(file),
      title: [file.root?.name ?? file.ref.rootId, file.ref.path].join("/"),
      preview: tabs.preview === id,
      indicator: tabs.activity.includes(id) ? "activity" : undefined,
      indicatorLabel: "Changed since you looked",
      actions: file.root ? actionsFor({ root: file.root, path: file.ref.path, kind: "file", changed: changes[file.root.diskId]?.some((c) => c.path === file.ref.path) }) : undefined,
    }
  })

  return (
    <div className="flex h-svh flex-col overflow-hidden">
      <PageHeader>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <StatusDot status={thread.status} />
          <h1 className="truncate text-sm font-medium">{thread.title}</h1>
          <span className="hidden shrink-0 text-xs text-muted-foreground sm:inline">{thread.stopped ? "Stopped by you" : statusLabel(thread.status)}</span>
          <div className="ml-auto flex shrink-0 items-center gap-3">
            <div className="hidden items-center gap-3 md:flex">
              {routed.length > 0 && (
                <div className="flex -space-x-1.5">
                  {routed.map((a) => (
                    <Tooltip key={a.id}>
                      <TooltipTrigger asChild>
                        <a href={href({ name: "agents", id: a.id })} className="rounded-full ring-2 ring-background" aria-label={a.name}>
                          <AgentAvatar name={a.name} color={a.color} photo={a.photo} size="sm" />
                        </a>
                      </TooltipTrigger>
                      <TooltipContent>Routed to {a.name}</TooltipContent>
                    </Tooltip>
                  ))}
                </div>
              )}
              {ws && (
                <a
                  href={href({ name: "workspaces", id: ws.id })}
                  className="flex items-center gap-1.5 rounded-md px-1.5 py-1 text-xs text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <EntityIcon icon={ws.icon} color={ws.color} size="sm" />
                  {ws.name}
                </a>
              )}
            </div>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={toggleLabel}
                  aria-expanded={hasFiles ? panelOpen : undefined}
                  aria-disabled={!hasFiles || undefined}
                  onClick={() => hasFiles && setPanelOpen(!panel.open)}
                  className="relative aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:bg-transparent aria-expanded:bg-accent aria-expanded:text-accent-foreground"
                >
                  <PanelRightIcon aria-hidden />
                  {news && <span aria-hidden data-slot="news-dot" className="absolute top-1 right-1 size-1.5 rounded-full bg-info" />}
                </Button>
              </TooltipTrigger>
              <TooltipContent>{hasFiles ? toggleLabel : "Triage hasn't picked a workspace yet"}</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </PageHeader>

      <div className="flex min-h-0 flex-1">
        <div className="flex min-w-0 flex-1 flex-col">
          <TabStrip
            id={STRIP}
            aria-label="Conversation, open files and diffs"
            tabs={stripTabs}
            value={tabs.active}
            onValueChange={(id) => selectTab(thread.id, id)}
            onClose={(id) => closeTabs(thread.id, [id])}
            onCloseOthers={(id) => closeTabs(thread.id, tabs.order.filter((other) => other !== id))}
            onCloseAll={() => closeTabs(thread.id, tabs.order)}
            onReorder={(ids) => reorderTabs(thread.id, ids)}
            onKeep={(id) => keepTab(thread.id, id)}
          />
          {/* The conversation stays mounted behind a file, so it keeps streaming and keeps its place. */}
          <TabStripPanel stripId={STRIP} tabId={CONVERSATION} hidden={tabs.active !== CONVERSATION} className="flex min-h-0 flex-1 flex-col">
            <MessageList />
            <div className="mx-auto w-full max-w-3xl px-4 pb-4">
              <Composer
                key={thread.id}
                autoFocus={!waiting}
                placeholder={waiting?.kind === "question" ? "Answer in your own words, or pick above…" : "Reply to Triage…"}
              />
            </div>
          </TabStripPanel>
          {openFiles.map((file) => (
            <TabStripPanel key={`${thread.id}:${file.id}`} stripId={STRIP} tabId={file.id} hidden={tabs.active !== file.id} className="flex min-h-0 flex-1 flex-col">
              <FileTabView threadId={thread.id} root={file.root} path={file.ref.path} />
            </TabStripPanel>
          ))}
          {openDiffs.map((diff) => (
            <TabStripPanel key={`${thread.id}:${diff.id}`} stripId={STRIP} tabId={diff.id} hidden={tabs.active !== diff.id} className="flex min-h-0 flex-1 flex-col">
              <DiffTabView threadId={thread.id} root={diff.root} scope={diff.scope} path={diff.path} />
            </TabStripPanel>
          ))}
        </div>

        {wide && panelOpen && (
          <>
            <ResizeHandle value={panel.width} min={PANEL_MIN} max={PANEL_MAX} defaultValue={PANEL_DEFAULT} onChange={setPanelWidth} panel="right" aria-label="Resize the sidebar" />
            <div className="flex shrink-0 flex-col" style={{ width: panel.width }}>
              <ThreadSidebar thread={thread} files={files} />
            </div>
          </>
        )}
      </div>

      {!wide && (
        <Sheet open={panelOpen} onOpenChange={setPanelOpen}>
          <SheetContent
            side="right"
            showCloseButton={false}
            aria-describedby={undefined}
            className="gap-0 bg-sidebar p-0 text-sidebar-foreground data-[side=right]:w-full"
          >
            <ThreadSidebar thread={thread} files={files} sheet onPicked={() => setPanelOpen(false)} />
          </SheetContent>
        </Sheet>
      )}
    </div>
  )
}
