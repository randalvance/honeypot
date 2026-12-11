import { ArrowUpRightIcon, CheckCheckIcon, ChevronLeftIcon, InboxIcon, ListFilterIcon, PartyPopperIcon } from "lucide-react"
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import {
  AgentAvatar,
  Button,
  cn,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EntityIcon,
  MessageResponse,
  PageHeader,
  PageTitle,
  Skeleton,
  Spinner,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  toast,
} from "@primepaw/ui"

import { InboxRow } from "@/components/inbox/inbox-row"
import { InboxKindIcon, inboxKinds } from "@/components/inbox/request-card"
import { RequestView } from "@/components/inbox/request-view"
import { useSourceInfo, useSourceLine } from "@/components/inbox/source"
import { decisionLabel, isRequest, needsYou, PAGE_SIZE, sourceKey, tabOf, UNDO_MS } from "@/data/inbox"
import { useStore } from "@/data/store"
import type { Decision, InboxItem, InboxTab, RequestItem, RequestKind, UpdateItem, UpdateOutcome } from "@/data/types"
import { href, navigate } from "@/lib/router"
import { ago, relativeTime } from "@/lib/time"

/** A row in the list: one request, or every update about one source. */
interface Row {
  id: string
  item: InboxItem
  /** Updates only: everything about this source, newest first. */
  group?: UpdateItem[]
}

const tabLabels: Record<InboxTab, string> = { needs: "Needs you", updates: "Updates", done: "Done" }
const requestKinds: RequestKind[] = ["question", "approval", "blocker"]
const outcomeLabels: Record<UpdateOutcome, string> = {
  finished: "Finished",
  merged: "Merged",
  recovered: "Recovered",
  drained: "Todo emptied",
  paused: "Paused",
}

// The first visit loads; after that the list is already there.
let loadedOnce = false

const narrow = "(max-width: 767px)"
const subscribeNarrow = (cb: () => void) => {
  const mql = window.matchMedia(narrow)
  mql.addEventListener("change", cb)
  return () => mql.removeEventListener("change", cb)
}
/** Below `md` the list and the detail are separate screens. */
const useNarrow = () => useSyncExternalStore(subscribeNarrow, () => window.matchMedia(narrow).matches)

const rowDomId = (id: string) => `inbox-row-${id}`

export function InboxPage({ tab, id }: { tab: InboxTab; id?: string }) {
  const { inbox, workspaces, agents, needsYouCount, unreadCount, arrival, undo, markRead, markAllRead } = useStore()
  const sourceLine = useSourceLine()
  const isNarrow = useNarrow()

  const [loaded, setLoaded] = useState(loadedOnce)
  useEffect(() => {
    if (loaded) return
    const t = window.setTimeout(() => {
      loadedOnce = true
      setLoaded(true)
    }, 700)
    return () => clearTimeout(t)
  }, [loaded])

  const [workspaceId, setWorkspaceId] = useState("all")
  const [kinds, setKinds] = useState<RequestKind[]>([])
  const filtering = workspaceId !== "all" || kinds.length > 0
  const clearFilter = () => {
    setWorkspaceId("all")
    setKinds([])
  }

  const [shown, setShown] = useState<Record<InboxTab, number>>({ needs: Infinity, updates: PAGE_SIZE, done: PAGE_SIZE })
  const [loadingMore, setLoadingMore] = useState(false)

  const rows = useMemo<Row[]>(() => {
    const inWorkspace = (i: InboxItem) => workspaceId === "all" || i.workspaceId === workspaceId
    const ofKind = (i: InboxItem) => kinds.length === 0 || (isRequest(i) && kinds.includes(i.kind))
    if (tab === "needs") {
      // Longest-waiting first: each row is a stopped agent, and the oldest has cost the most.
      return inbox
        .filter((i) => needsYou(i) && inWorkspace(i) && ofKind(i))
        .sort((a, b) => a.createdAt - b.createdAt)
        .map((item) => ({ id: item.id, item }))
    }
    if (tab === "done") {
      return inbox
        .filter((i): i is RequestItem => isRequest(i) && !needsYou(i) && inWorkspace(i) && ofKind(i))
        .sort((a, b) => (b.decidedAt ?? 0) - (a.decidedAt ?? 0))
        .map((item) => ({ id: item.id, item }))
    }
    // Updates collapse per source, so a busy card is one row showing its latest.
    const groups = new Map<string, UpdateItem[]>()
    for (const i of inbox) {
      if (i.kind !== "update" || !inWorkspace(i)) continue
      const key = sourceKey(i.source)
      groups.set(key, [...(groups.get(key) ?? []), i])
    }
    return [...groups.values()]
      .map((g) => g.sort((a, b) => b.createdAt - a.createdAt))
      .sort((a, b) => b[0].createdAt - a[0].createdAt)
      .map((group) => ({ id: group[0].id, item: group[0], group }))
  }, [inbox, tab, workspaceId, kinds])

  // The row the id names. An update id may be an older one inside a group.
  const routed = id ? rows.find((r) => r.id === id || r.group?.some((u) => u.id === id)) : undefined
  // On a wide screen something is always open; on a narrow one the list is the page until you pick.
  const selected = routed ?? (id || isNarrow ? undefined : rows[0])
  const selectedIndex = selected ? rows.indexOf(selected) : -1
  const visible = rows.slice(0, Math.max(shown[tab], selectedIndex + 1))

  const detailRef = useRef<HTMLDivElement>(null)
  const focusDetail = useRef(false)
  const [announcement, setAnnouncement] = useState("")

  // An id that belongs to another tab goes to where it lives now, unless it was open here a
  // moment ago and settled by itself (a retry worked, the fix landed elsewhere, its source
  // went away). Then this moves on, the same as after a decision.
  const stray = id && !routed ? inbox.find((i) => i.id === id) : undefined
  const listed = useRef<string[]>([])
  useEffect(() => {
    if (!id || routed || !stray || tabOf(stray) === tab) return
    const before = listed.current
    const at = before.indexOf(id)
    if (tab !== "needs" || at === -1 || !isRequest(stray)) {
      navigate({ name: "inbox", tab: tabOf(stray), id: stray.id }, { replace: true })
      return
    }
    const still = (rowId: string) => rows.some((r) => r.id === rowId)
    const next = isNarrow ? undefined : (before.slice(at + 1).find(still) ?? before.slice(0, at).reverse().find(still))
    const outcome = stray.status === "withdrawn" ? "Withdrawn" : stray.decision ? decisionLabel(stray.decision) : "Done"
    focusDetail.current = true
    navigate({ name: "inbox", tab, id: next }, { replace: true })
    setAnnouncement(`${outcome}: ${stray.title}`)
    toast(outcome, {
      id: `settled-${stray.id}`,
      description: stray.title,
      action: { label: "View", onClick: () => navigate({ name: "inbox", tab: "done", id: stray.id }) },
    })
  }, [id, routed, stray, tab, rows, isNarrow])
  useEffect(() => {
    listed.current = rows.map((r) => r.id)
  }, [rows])

  // Opening an update reads it, along with the earlier ones collapsed under it.
  const selectedGroup = selected?.group
  useEffect(() => {
    if (loaded && selectedGroup) markRead(selectedGroup.map((u) => u.id))
  }, [loaded, selectedGroup, markRead])

  useEffect(() => {
    if (!focusDetail.current) return
    focusDetail.current = false
    detailRef.current?.focus()
  }, [selected?.id])

  const seenArrival = useRef(arrival?.id)
  useEffect(() => {
    if (!arrival || arrival.id === seenArrival.current) return
    seenArrival.current = arrival.id
    setAnnouncement(`New in Needs you: ${arrival.title}`)
  }, [arrival])

  /** After a decision the item leaves the list, the next one opens, and a toast offers Undo. */
  const onDecided = (item: RequestItem, decision: Decision) => {
    const at = rows.findIndex((r) => r.id === item.id)
    const next = isNarrow ? undefined : (rows[at + 1] ?? rows[at - 1])
    focusDetail.current = true
    navigate({ name: "inbox", tab: "needs", id: next?.id }, { replace: true })
    setAnnouncement(`${decisionLabel(decision)}: ${item.title}. Undo is available for a few seconds.`)
    toast(decisionLabel(decision), {
      id: `undo-${item.id}`,
      description: item.title,
      duration: UNDO_MS,
      action: {
        label: "Undo",
        onClick: () => {
          undo(item.id)
          focusDetail.current = true
          navigate({ name: "inbox", tab: "needs", id: item.id })
        },
      },
    })
  }

  // ↑/↓ or J/K move through the list; ⌘↵ sends or approves whatever is open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : document.body
      if (document.querySelector('[role="menu"], [role="dialog"], [role="listbox"]')) return
      if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
        // Inside a card, the card handles it.
        if (el.closest('[data-slot="request-card"]')) return
        const primary = detailRef.current?.querySelector<HTMLButtonElement>('[data-slot="request-primary"]:not(:disabled)')
        if (primary) {
          e.preventDefault()
          primary.click()
        }
        return
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el.isContentEditable
      const arrow = e.key === "ArrowDown" || e.key === "ArrowUp"
      const step = e.key === "ArrowDown" || e.key === "j" ? 1 : e.key === "ArrowUp" || e.key === "k" ? -1 : 0
      if (!step || typing) return
      // Arrows belong to whatever has focus (options, tabs) unless focus is in the list or nowhere.
      if (arrow && el !== document.body && !el.closest("[data-inbox-list]")) return
      const from = selectedIndex === -1 ? (step === 1 ? -1 : rows.length) : selectedIndex
      const next = rows[Math.min(rows.length - 1, Math.max(0, from + step))]
      if (!next || next.id === selected?.id) return
      e.preventDefault()
      setShown((s) => ({ ...s, [tab]: Math.max(s[tab], rows.indexOf(next) + 1) }))
      navigate({ name: "inbox", tab, id: next.id }, { replace: true })
      requestAnimationFrame(() => {
        const row = document.getElementById(rowDomId(next.id))
        row?.focus()
        row?.scrollIntoView({ block: "nearest" })
      })
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [rows, selected?.id, selectedIndex, tab])

  const loadOlder = () => {
    setLoadingMore(true)
    window.setTimeout(() => {
      setShown((s) => ({ ...s, [tab]: s[tab] + PAGE_SIZE }))
      setLoadingMore(false)
    }, 600)
  }

  const agentOf = (item: InboxItem) => agents.items.find((a) => a.id === item.agentId)
  const filterCount = (workspaceId === "all" ? 0 : 1) + kinds.length

  return (
    <div className="flex h-svh flex-col overflow-hidden">
      <PageHeader>
        <PageTitle>
          <InboxIcon className="size-4 text-muted-foreground" aria-hidden />
          Inbox
        </PageTitle>
        <div className="ml-auto flex items-center gap-2">
          {tab === "updates" && unreadCount > 0 && (
            <Button variant="ghost" size="sm" onClick={markAllRead}>
              <CheckCheckIcon />
              Mark all read
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">
                <ListFilterIcon />
                Filter
                {filterCount > 0 && <span className="tabular-nums">· {filterCount}</span>}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuLabel>Workspace</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={workspaceId} onValueChange={setWorkspaceId}>
                <DropdownMenuRadioItem value="all">All workspaces</DropdownMenuRadioItem>
                {workspaces.items.map((w) => (
                  <DropdownMenuRadioItem key={w.id} value={w.id}>
                    {w.name}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
              {tab !== "updates" && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel>Kind</DropdownMenuLabel>
                  {requestKinds.map((k) => (
                    <DropdownMenuCheckboxItem
                      key={k}
                      checked={kinds.includes(k)}
                      onCheckedChange={(on) => setKinds((ks) => (on ? [...ks, k] : ks.filter((x) => x !== k)))}
                      onSelect={(e) => e.preventDefault()}
                    >
                      <InboxKindIcon kind={k} />
                      {inboxKinds[k].label}s
                    </DropdownMenuCheckboxItem>
                  ))}
                </>
              )}
              {filtering && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem onClick={clearFilter}>Clear filter</DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </PageHeader>

      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>

      <div className="flex min-h-0 flex-1">
        <Tabs
          value={tab}
          onValueChange={(t) => navigate({ name: "inbox", tab: t as InboxTab })}
          className={cn("w-full shrink-0 gap-0 border-r md:w-[22rem]", id ? "hidden md:flex" : "flex")}
        >
          <TabsList className="m-2 w-auto">
            <TabsTrigger value="needs">
              Needs you
              {needsYouCount > 0 && <span className="text-xs tabular-nums">{needsYouCount}</span>}
            </TabsTrigger>
            <TabsTrigger value="updates">
              Updates
              {unreadCount > 0 && (
                <span className="flex items-center gap-1 text-xs tabular-nums">
                  <span aria-hidden className="size-1.5 rounded-full bg-info" />
                  {unreadCount}
                  <span className="sr-only">unread</span>
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="done">Done</TabsTrigger>
          </TabsList>
          <TabsContent value={tab} className="min-h-0 overflow-y-auto px-2 pb-2" aria-busy={!loaded} data-inbox-list>
            {!loaded ? (
              <ListSkeleton />
            ) : rows.length === 0 ? (
              // On a wide screen the detail pane says this, where there is room for it.
              <EmptyList tab={tab} filtering={filtering} onClear={clearFilter} className="py-12 md:hidden" />
            ) : (
              <>
                <ul className="space-y-0.5">
                  {visible.map(({ id: rowId, item, group }) => (
                    <li key={rowId}>
                      <InboxRow
                        id={rowDomId(rowId)}
                        href={href({ name: "inbox", tab, id: rowId })}
                        kind={item.kind}
                        title={item.title}
                        source={sourceLine(item)}
                        time={relativeTime(tab === "done" && isRequest(item) ? (item.decidedAt ?? item.createdAt) : item.createdAt)}
                        agent={agentOf(item)}
                        selected={selected?.id === rowId}
                        unread={group?.some((u) => !u.read)}
                        failed={isRequest(item) && item.status === "failed"}
                        note={rowNote(item, group)}
                      />
                    </li>
                  ))}
                </ul>
                {visible.length < rows.length && (
                  <div className="flex flex-col items-center gap-1 py-3">
                    <Button variant="ghost" size="sm" onClick={loadOlder} disabled={loadingMore}>
                      {loadingMore && <Spinner />}
                      {loadingMore ? "Loading…" : "Load older"}
                    </Button>
                    <p className="text-xs text-muted-foreground tabular-nums">
                      Showing {visible.length} of {rows.length}
                    </p>
                  </div>
                )}
              </>
            )}
          </TabsContent>
        </Tabs>

        <div
          ref={detailRef}
          tabIndex={-1}
          role="region"
          aria-label={selected ? "Selected item" : "Details"}
          className={cn("min-w-0 flex-1 overflow-y-auto outline-none", id ? "block" : "hidden md:block")}
        >
          {!loaded ? (
            <DetailSkeleton />
          ) : selected ? (
            <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-5 sm:px-6">
              <a
                href={href({ name: "inbox", tab })}
                className="inline-flex items-center gap-1 rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 md:hidden"
              >
                <ChevronLeftIcon className="size-4" aria-hidden />
                {tabLabels[tab]}
              </a>
              <Detail key={selected.id} row={selected} onDecided={onDecided} />
            </div>
          ) : id ? (
            <Empty className="h-full">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <InboxIcon />
                </EmptyMedia>
                <EmptyTitle>This item isn't here any more</EmptyTitle>
                <EmptyDescription>It may have been cleared. Pick another from the list.</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button asChild variant="outline" size="sm">
                  <a href={href({ name: "inbox", tab })}>Back to {tabLabels[tab]}</a>
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <EmptyList tab={tab} filtering={filtering} onClear={clearFilter} className="h-full" />
          )}
        </div>
      </div>
    </div>
  )
}

/** The short trailing note on a row: what a blocker holds up, how many updates, what you decided. */
function rowNote(item: InboxItem, group?: UpdateItem[]) {
  if (item.kind === "update") return group && group.length > 1 ? `${group.length} updates` : undefined
  if (item.status === "withdrawn") return "Withdrawn"
  if (item.status === "undo" || item.status === "sending") return "Sending"
  if (item.status === "answered" && item.decision) return decisionLabel(item.decision)
  if (item.kind === "blocker" && item.blocking?.length) return `Blocking ${item.blocking.length}`
  if (item.kind === "question" && item.questions.length > 1) return `${item.questions.length} questions`
  return undefined
}

function Detail({ row, onDecided }: { row: Row; onDecided: (item: RequestItem, decision: Decision) => void }) {
  const { workspaces, agents } = useStore()
  const describe = useSourceInfo()
  const { item, group } = row
  const ws = workspaces.items.find((w) => w.id === item.workspaceId)
  const agent = agents.items.find((a) => a.id === item.agentId)
  const source = describe(item.source, item.sourceLabel)
  // A blocker whose fix lives at its source already links there from the card.
  const sameAsFix = item.kind === "blocker" && item.fix?.href === source.href

  const meta = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-xs text-muted-foreground">
      {ws && (
        <span className="flex items-center gap-1.5">
          <EntityIcon icon={ws.icon} color={ws.color} size="sm" />
          {ws.name}
        </span>
      )}
      <span className="min-w-0 truncate">{source.short}</span>
      {agent && (
        <span className="flex items-center gap-1.5">
          <AgentAvatar name={agent.name} color={agent.color} photo={agent.photo} size="sm" />
          {agent.name}
        </span>
      )}
      <span className="tabular-nums">
        {item.kind === "update"
          ? ago(item.createdAt)
          : item.status === "open" || item.status === "failed"
            ? `Waiting ${relativeTime(item.createdAt)}`
            : `Asked ${ago(item.createdAt)}`}
      </span>
      {source.href && !sameAsFix && (
        <Button asChild variant="outline" size="sm" className="ml-auto text-foreground">
          <a href={source.href}>
            Open {source.noun}
            <ArrowUpRightIcon />
          </a>
        </Button>
      )}
    </div>
  )

  if (item.kind !== "update") {
    return (
      <>
        {meta}
        <RequestView item={item} headingLevel={2} onDecided={(d) => onDecided(item, d)} />
      </>
    )
  }

  const earlier = (group ?? []).slice(1)
  return (
    <>
      {meta}
      <article className="space-y-3 rounded-xl border bg-card px-4 py-3.5 shadow-xs">
        <header className="flex items-start gap-2.5">
          <InboxKindIcon kind="update" className="mt-0.5" />
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-xs font-medium text-muted-foreground">Update · {outcomeLabels[item.outcome]}</p>
            <h2 className="text-sm leading-snug font-medium text-pretty">{item.title}</h2>
          </div>
        </header>
        <div className="text-sm">
          <MessageResponse>{item.body}</MessageResponse>
        </div>
      </article>
      {earlier.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-xs font-medium text-muted-foreground">Earlier from the same {source.noun}</h3>
          <ol className="divide-y rounded-xl border bg-card">
            {earlier.map((u) => (
              <li key={u.id} className="space-y-1 px-4 py-3 text-sm">
                <p className="flex items-baseline justify-between gap-3">
                  <span className="font-medium">{u.title}</span>
                  <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{ago(u.createdAt)}</span>
                </p>
                <div className="text-muted-foreground">
                  <MessageResponse>{u.body}</MessageResponse>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </>
  )
}

function EmptyList({ tab, filtering, onClear, className }: { tab: InboxTab; filtering: boolean; onClear: () => void; className?: string }) {
  const copy: Record<InboxTab, [string, string]> = {
    needs: ["You're all caught up", "No agent is waiting on you. Questions, approvals and blockers land here."],
    updates: ["No updates yet", "Finished threads, merged cards and factory news show up here. None of them need you."],
    done: ["Nothing decided yet", "Requests you answer move here, with what you chose and when."],
  }
  const [title, description] = filtering ? ["Nothing matches this filter", "Clear it to see everything in this tab."] : copy[tab]
  return (
    <Empty className={className}>
      <EmptyHeader>
        <EmptyMedia variant="icon">{tab === "needs" && !filtering ? <PartyPopperIcon /> : <InboxIcon />}</EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        <EmptyDescription>{description}</EmptyDescription>
      </EmptyHeader>
      {filtering && (
        <EmptyContent>
          <Button variant="outline" size="sm" onClick={onClear}>
            Clear filter
          </Button>
        </EmptyContent>
      )}
    </Empty>
  )
}

function ListSkeleton() {
  return (
    <ul className="space-y-0.5" aria-label="Loading Inbox">
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <li key={i} className="flex items-start gap-2.5 px-2.5 py-2">
          <Skeleton className="mt-0.5 size-4 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-4" style={{ width: `${[82, 64, 90, 70, 58, 76][i]}%` }} />
            <Skeleton className="h-3 w-1/2" />
          </div>
          <Skeleton className="h-3 w-6" />
        </li>
      ))}
    </ul>
  )
}

function DetailSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-5 sm:px-6">
      <Skeleton className="h-5 w-2/3" />
      <div className="space-y-3 rounded-xl border p-4">
        <Skeleton className="h-4 w-1/4" />
        <Skeleton className="h-4 w-3/4" />
        <Skeleton className="h-20" />
        <Skeleton className="ml-auto h-7 w-24" />
      </div>
    </div>
  )
}
