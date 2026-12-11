import {
  ChevronRightIcon,
  CircleDotIcon,
  CopyIcon,
  ExternalLinkIcon,
  GitCommitHorizontalIcon,
  GitMergeIcon,
  GitPullRequestClosedIcon,
  GitPullRequestDraftIcon,
  GitPullRequestIcon,
  InfoIcon,
  RefreshCwIcon,
} from "lucide-react"
import { useEffect, useId, useRef, useState } from "react"
import { BranchRef, Button, CheckList, cn, DiffStat, FileChangeMark, FileTypeGlyph, SheetTitle, Skeleton, toast } from "@primepaw/ui"

import type { FileRoot, ThreadFiles } from "@/data/files"
import { useFiles } from "@/data/files-store"
import { diffTabId, prKey, type DiffScope, type GitCommit, type GitFile, type GitStatus, type PullRequest, type PullRequestState } from "@/data/git"
import { prBranchFor, useGit } from "@/data/git-store"
import { useStore } from "@/data/store"
import type { Thread } from "@/data/types"
import { href } from "@/lib/router"
import { ago } from "@/lib/time"

/** How many commits show before "Show more", and how many each press adds. */
const COMMITS_STEP = 5

export interface GitPanelProps {
  thread: Thread
  files: ThreadFiles
  /** Shown in a sheet over the thread, on a narrow screen: it closes once a diff is chosen. */
  sheet?: boolean
  onPicked?: () => void
}

/**
 * What Git and GitHub say about a thread's work: its worktree, the pull requests
 * raised from its branch, what has changed and the commits. Read-only: nothing
 * here commits, pushes or merges. Give it the thread's id as its key.
 */
export function GitPanel({ thread, files, sheet, onPicked }: GitPanelProps) {
  const { roots, note } = files
  const { status, loadStatus, prs, loadPrs, sections, setSection, focus } = useGit()
  const single = roots.length === 1
  const Title = sheet ? SheetTitle : "h2"

  useEffect(() => {
    for (const root of roots) loadStatus(root.diskId)
  }, [roots, loadStatus])

  const branchOf = (root: FileRoot) => {
    const info = status[root.diskId]?.data
    return info?.repo ? prBranchFor(root.diskId, thread.worktree, info.branch) : undefined
  }

  const busy = roots.some((r) => {
    const branch = branchOf(r)
    return status[r.diskId]?.status === "loading" || (branch !== undefined && prs[prKey(r.diskId, branch)]?.status === "loading")
  })
  const refresh = () => {
    for (const root of roots) {
      loadStatus(root.diskId, true)
      const branch = branchOf(root)
      if (branch) loadPrs(root.diskId, branch, true)
    }
  }

  // A link to a pull request unfolds whatever is hiding it.
  const wanted = focus[thread.id]
  const holder =
    wanted === undefined
      ? undefined
      : roots.find((r) => {
          const branch = branchOf(r)
          const list = branch ? prs[prKey(r.diskId, branch)]?.data : undefined
          return list?.connected && list.items.some((p) => p.number === wanted)
        })
  useEffect(() => {
    if (!holder) return
    setSection(`folder:${holder.id}`, true)
    setSection("prs", true)
  }, [holder, setSection])

  // With a worktree, the folder it is a copy of is the one that matters: the others start folded.
  const startsOpen = (root: FileRoot) => thread.worktree?.state !== "active" || root.kind === "worktree"

  return (
    <div data-slot="git-panel" className="flex min-h-0 flex-1 flex-col bg-sidebar text-sidebar-foreground">
      <header className="flex h-9 shrink-0 items-center gap-2 border-b pr-2 pl-3">
        <Title className="text-[13px] font-semibold">Git</Title>
        <Button variant="ghost" size="icon-xs" className="ml-auto" aria-label="Refresh" title="Refresh" onClick={refresh}>
          <RefreshCwIcon className={cn(busy && "animate-spin")} />
        </Button>
      </header>

      {note && (
        <p className="flex shrink-0 items-start gap-2 border-b px-3 py-2 text-xs text-muted-foreground">
          <InfoIcon aria-hidden className="mt-0.5 size-3.5 shrink-0" />
          {note}
        </p>
      )}

      <div className="min-h-0 flex-1 overflow-y-auto pb-4">
        {roots.map((root) =>
          single ? (
            <Repo key={root.id} thread={thread} root={root} level={3} onPicked={onPicked} />
          ) : (
            <Section
              key={root.id}
              id={`folder:${root.id}`}
              level={3}
              open={sections[`folder:${root.id}`] ?? startsOpen(root)}
              title={root.name}
              detail={root.kind === "worktree" ? "Worktree" : "Folder"}
              className="border-b"
              strong
            >
              {/* Indented under the folder's chevron, with a guide line, so its sections read as inside it. */}
              <div className="ml-[15px] border-l pb-1">
                <Repo thread={thread} root={root} level={4} onPicked={onPicked} />
              </div>
            </Section>
          ),
        )}
      </div>
    </div>
  )
}

/* ── A section that folds ─────────────────────────────────────────────── */

function Section({
  id,
  level,
  open: openProp,
  title,
  detail,
  count,
  strong,
  className,
  children,
}: {
  /** Folding one folds it in every thread. */
  id: string
  level: 3 | 4
  /** Set to override what was remembered. */
  open?: boolean
  title: string
  detail?: string
  count?: number
  strong?: boolean
  className?: string
  children: React.ReactNode
}) {
  const { sections, setSection } = useGit()
  const open = openProp ?? sections[id] ?? true
  const bodyId = useId()
  const Heading = `h${level}` as const
  return (
    <section className={className}>
      <Heading>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setSection(id, !open)}
          className={cn(
            "flex h-7 w-full items-center gap-1 px-2 text-left text-xs outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-inset",
            strong ? "h-8 text-[13px] font-semibold" : "font-medium text-muted-foreground",
          )}
        >
          <ChevronRightIcon aria-hidden className={cn("size-3.5 shrink-0 transition-transform", open && "rotate-90")} />
          <span className="truncate">{title}</span>
          {detail && <span className="ml-1 shrink-0 font-normal text-muted-foreground">{detail}</span>}
          {count !== undefined && (
            <span className="ml-auto shrink-0 font-normal tabular-nums">
              {count}
              <span className="sr-only"> in this section</span>
            </span>
          )}
        </button>
      </Heading>
      {open && <div id={bodyId}>{children}</div>}
    </section>
  )
}

/* ── One repo ─────────────────────────────────────────────────────────── */

function Repo({ thread, root, level, onPicked }: { thread: Thread; root: FileRoot; level: 3 | 4; onPicked?: () => void }) {
  const { status, loadStatus, prs, loadPrs } = useGit()
  const state = status[root.diskId]
  const info = state?.data
  const branch = info?.repo ? prBranchFor(root.diskId, thread.worktree, info.branch) : undefined

  useEffect(() => {
    if (branch) loadPrs(root.diskId, branch)
  }, [root.diskId, branch, loadPrs])

  if (!info) {
    return state?.status === "error" ? (
      <Problem message={state.error ?? "Git didn't answer."} onRetry={() => loadStatus(root.diskId, true)} />
    ) : (
      <Rows label={`Loading Git status for ${root.name}…`} />
    )
  }
  if (!info.repo) {
    return (
      <p className="px-3 py-2 text-xs text-pretty text-muted-foreground">
        <span className="font-medium text-foreground">Not a Git repository.</span> {root.name} has no branch, history or pull requests to show.
      </p>
    )
  }

  const pulls = branch ? prs[prKey(root.diskId, branch)] : undefined
  const pullCount = pulls?.data?.connected ? pulls.data.items.length : undefined
  const open = (scope: DiffScope, path: string) => ({ threadId: thread.id, tabId: diffTabId(root.id, scope, path), onPicked })

  return (
    <>
      <Section id="worktree" level={level} title={root.kind === "worktree" ? "Worktree" : "Repository"}>
        <Worktree root={root} info={info} removed={thread.worktree?.state === "removed" ? thread.worktree.branch : undefined} />
      </Section>

      <Section id="prs" level={level} title="Pull requests" count={pullCount}>
        {!pulls || (pulls.status === "loading" && !pulls.data) ? (
          <Rows label="Loading pull requests…" />
        ) : pulls.status === "error" ? (
          <Problem message={`Pull requests couldn't be loaded. ${pulls.error}`} onRetry={() => branch && loadPrs(root.diskId, branch, true)} />
        ) : !pulls.data ? null : !pulls.data.connected ? (
          <div className="space-y-2 px-3 py-2 text-xs">
            <p className="text-pretty text-muted-foreground">
              <span className="font-medium text-foreground">GitHub isn't connected.</span> Connect it to see the pull requests for {pulls.data.github}.
            </p>
            <Button asChild variant="outline" size="xs">
              <a href={href({ name: "mcp", id: "mcp-github" })}>Connect GitHub in Settings</a>
            </Button>
          </div>
        ) : pulls.data.items.length === 0 ? (
          <p className="px-3 py-2 text-xs text-pretty text-muted-foreground">
            No pull request has been raised from <BranchRef name={branch ?? info.branch} hideIcon /> yet.
          </p>
        ) : (
          <ul className="space-y-2 px-2 py-1.5">
            {pulls.data.items.map((pr) => (
              <li key={pr.number}>
                <PullRequestCard threadId={thread.id} pr={pr} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section id="changes" level={level} title="Changes" count={info.uncommitted.length + info.committed.length}>
        {info.uncommitted.length + info.committed.length === 0 ? (
          <p className="px-3 py-2 text-xs text-pretty text-muted-foreground">Nothing has changed{info.base ? ` since ${info.branch} left ${info.base}` : " since the last commit"}.</p>
        ) : (
          <>
            <ChangeGroup title="Uncommitted" files={info.uncommitted} empty="Everything is committed." open={(path) => open("work", path)} />
            {info.base && <ChangeGroup title="Committed on this branch" files={info.committed} empty="No commits change a file yet." open={(path) => open("branch", path)} />}
          </>
        )}
      </Section>

      <Section id="commits" level={level} title="Commits" count={info.base ? info.commits.length : undefined}>
        <Commits commits={info.commits} branch={info.branch} base={info.base} open={(sha, path) => open(`c-${sha}`, path)} />
      </Section>
    </>
  )
}

/* ── Worktree ─────────────────────────────────────────────────────────── */

const copy = (text: string, what: string) => {
  // The clipboard can refuse (an unfocused window); the toast still says what was meant to be copied.
  void navigator.clipboard?.writeText(text).catch(() => {})
  toast(`${what} copied`, { description: text })
}

function Worktree({ root, info, removed }: { root: FileRoot; info: GitStatus; removed?: string }) {
  const { editor } = useFiles()
  const term = "w-14 shrink-0 text-muted-foreground"
  const row = "flex min-h-6 items-center gap-2"
  const far = [info.ahead ? `${info.ahead} ahead` : null, info.behind ? `${info.behind} behind` : null].filter(Boolean).join(", ")
  return (
    <div className="space-y-2 px-3 pt-1 pb-3 text-xs">
      <dl className="space-y-0.5">
        <div className={row}>
          <dt className={term}>Path</dt>
          <dd className="flex min-w-0 flex-1 items-center gap-1">
            <code className="min-w-0 flex-1 truncate" title={root.path}>
              {root.path}
            </code>
            <Button variant="ghost" size="icon-xs" aria-label="Copy path" title="Copy path" onClick={() => copy(root.path, "Path")}>
              <CopyIcon />
            </Button>
          </dd>
        </div>
        <div className={row}>
          <dt className={term}>Branch</dt>
          <dd className="flex min-w-0 flex-1 items-center gap-1">
            <BranchRef name={info.branch} className="min-w-0 flex-1" />
            <Button variant="ghost" size="icon-xs" aria-label="Copy branch name" title="Copy branch name" onClick={() => copy(info.branch, "Branch name")}>
              <CopyIcon />
            </Button>
          </dd>
        </div>
        {info.base && (
          <div className={row}>
            <dt className={term}>Base</dt>
            <dd className="min-w-0 flex-1">
              <BranchRef name={info.base} hideIcon />
              <span className="ml-1.5 text-muted-foreground tabular-nums">{far || "up to date"}</span>
            </dd>
          </div>
        )}
        <div className={row}>
          <dt className={term}>State</dt>
          <dd className="min-w-0 flex-1 text-pretty">
            {root.kind === "worktree" ? "Active: an agent's own copy of the folder" : removed ? `No worktree: the one for ${removed} was removed` : "No worktree: this is the folder itself"}
          </dd>
        </div>
      </dl>
      <div className="flex flex-wrap gap-1.5">
        {/* The mock has no editor to hand the folder to, so it says what would have happened. */}
        <Button variant="outline" size="xs" onClick={() => toast(`Opened ${root.name} in ${editor.name}`)}>
          <ExternalLinkIcon data-icon="inline-start" />
          Open in {editor.name}
        </Button>
        <Button asChild variant="outline" size="xs">
          <a href={`https://github.com/${info.github}/tree/${info.branch}`} target="_blank" rel="noreferrer">
            <ExternalLinkIcon data-icon="inline-start" />
            Open on GitHub
          </a>
        </Button>
      </div>
    </div>
  )
}

/* ── Pull requests ────────────────────────────────────────────────────── */

const prStates: Record<PullRequestState, { label: string; icon: typeof GitMergeIcon; tone: string }> = {
  draft: { label: "Draft", icon: GitPullRequestDraftIcon, tone: "text-muted-foreground" },
  open: { label: "Open", icon: GitPullRequestIcon, tone: "text-success-foreground" },
  merged: { label: "Merged", icon: GitMergeIcon, tone: "text-info" },
  closed: { label: "Closed", icon: GitPullRequestClosedIcon, tone: "text-destructive-foreground" },
}

function PullRequestCard({ threadId, pr }: { threadId: string; pr: PullRequest }) {
  const { agents } = useStore()
  const { focus, clearFocus } = useGit()
  const nameOf = (who: string | undefined) => agents.items.find((a) => a.id === who)?.name ?? who ?? "Someone"
  const state = prStates[pr.state]
  const StateIcon = state.icon

  // Arriving from a link: bring the card into view and mark it for a moment.
  const card = useRef<HTMLElement>(null)
  const [marked, setMarked] = useState(false)
  const wanted = focus[threadId] === pr.number
  useEffect(() => {
    if (!wanted) return
    card.current?.scrollIntoView({ block: "nearest" })
    card.current?.focus({ preventScroll: true })
    setMarked(true)
    clearFocus(threadId)
  }, [wanted, threadId, clearFocus])
  useEffect(() => {
    if (!marked) return
    const timer = window.setTimeout(() => setMarked(false), 2400)
    return () => window.clearTimeout(timer)
  }, [marked])

  const review =
    pr.review === "approved"
      ? `Approved by ${nameOf(pr.reviewer)}`
      : pr.review === "changes-requested"
        ? `${nameOf(pr.reviewer)} asked for changes`
        : pr.review === "requested"
          ? `Waiting on review from ${nameOf(pr.reviewer)}`
          : "No review yet"
  const when = pr.state === "merged" ? `merged ${ago(pr.endedAt ?? pr.openedAt)}` : pr.state === "closed" ? `closed ${ago(pr.endedAt ?? pr.openedAt)}` : `opened ${ago(pr.openedAt)}`

  return (
    <article
      ref={card}
      tabIndex={-1}
      aria-label={`Pull request #${pr.number}: ${pr.title}`}
      data-slot="pull-request"
      className={cn("space-y-2 rounded-md border bg-background p-2.5 text-xs text-foreground outline-none transition-shadow", marked && "ring-2 ring-ring")}
    >
      <div className="flex items-center gap-1.5">
        <span className="flex items-center gap-1 font-medium">
          <StateIcon aria-hidden className={cn("size-3.5 shrink-0", state.tone)} />
          {state.label}
        </span>
        <span className="text-muted-foreground tabular-nums">#{pr.number}</span>
        <span className="ml-auto truncate text-muted-foreground">
          {nameOf(pr.by)} {when}
        </span>
      </div>
      <p className="text-[13px] font-medium text-pretty">{pr.title}</p>
      <p>
        <BranchRef name={pr.branch} into={pr.base} />
      </p>
      <p className="flex items-center gap-1.5">
        <CircleDotIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        {review}
      </p>
      <CheckList checks={pr.checks} />
      <p className="flex flex-wrap items-center gap-x-1.5 text-muted-foreground tabular-nums">
        {pr.commits} {pr.commits === 1 ? "commit" : "commits"} · {pr.files} {pr.files === 1 ? "file" : "files"} · <DiffStat additions={pr.additions} deletions={pr.deletions} />
      </p>
      {pr.closedNote && <p className="text-pretty text-muted-foreground">{pr.closedNote}</p>}
      <Button asChild variant="outline" size="xs">
        <a href={pr.url} target="_blank" rel="noreferrer">
          <ExternalLinkIcon data-icon="inline-start" />
          Open on GitHub
        </a>
      </Button>
    </article>
  )
}

/* ── Changed files ────────────────────────────────────────────────────── */

interface OpenTarget {
  threadId: string
  tabId: string
  onPicked?: () => void
}

function ChangeGroup({ title, files, empty, open }: { title: string; files: GitFile[]; empty: string; open: (path: string) => OpenTarget }) {
  const id = useId()
  return (
    <div className="pb-1.5">
      <p id={id} className="flex h-6 items-center gap-1.5 px-3 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
        {title}
        <span className="tabular-nums">{files.length}</span>
      </p>
      {files.length === 0 ? <p className="px-3 pb-1 text-xs text-muted-foreground">{empty}</p> : <FileRows labelledBy={id} files={files} open={open} />}
    </div>
  )
}

/** Changed files as a flat list: each opens its diff, in a preview tab on a click and a tab that stays on a double click. */
function FileRows({ files, open, labelledBy, label }: { files: GitFile[]; open: (path: string) => OpenTarget; labelledBy?: string; label?: string }) {
  const { tabsFor, openTab } = useFiles()
  return (
    <ul aria-labelledby={labelledBy} aria-label={label}>
      {files.map((f) => {
        const target = open(f.path)
        const name = f.path.split("/").pop() ?? f.path
        const folder = f.path.split("/").slice(0, -1).join("/")
        const pick = (how: "preview" | "keep") => {
          openTab(target.threadId, target.tabId, how)
          target.onPicked?.()
        }
        return (
          <li key={f.path}>
            <button
              type="button"
              aria-current={tabsFor(target.threadId).active === target.tabId ? "true" : undefined}
              title={f.previousPath ? `${f.previousPath} → ${f.path}` : f.path}
              onClick={() => pick("preview")}
              onDoubleClick={() => pick("keep")}
              className="flex h-[26px] w-full items-center gap-1.5 pr-2 pl-3 text-left text-[13px] outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-inset aria-[current=true]:bg-sidebar-accent aria-[current=true]:text-sidebar-accent-foreground"
            >
              <FileTypeGlyph name={name} aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
              <span className={cn("shrink-0", f.change === "deleted" && "text-muted-foreground line-through")}>{name}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{folder}</span>
              {f.additions + f.deletions > 0 && <DiffStat additions={f.additions} deletions={f.deletions} className="shrink-0 text-xs" />}
              {f.change === "renamed" ? (
                <span className="w-3 shrink-0 text-center text-xs font-medium text-info">
                  <span aria-hidden>R</span>
                  <span className="sr-only">Renamed</span>
                </span>
              ) : (
                <FileChangeMark change={f.change} />
              )}
            </button>
          </li>
        )
      })}
    </ul>
  )
}

/* ── Commits ──────────────────────────────────────────────────────────── */

function Commits({ commits, branch, base, open }: { commits: GitCommit[]; branch: string; base?: string; open: (sha: string, path: string) => OpenTarget }) {
  const { agents } = useStore()
  const [shown, setShown] = useState(COMMITS_STEP)
  const [unfolded, setUnfolded] = useState<string[]>([])
  if (commits.length === 0) {
    return <p className="px-3 py-2 text-xs text-pretty text-muted-foreground">{base ? `${branch} has no commits of its own yet.` : "No commits yet."}</p>
  }
  const rest = commits.length - shown
  return (
    <div className="pb-1">
      <ul aria-label={base ? `Commits on ${branch}` : `Latest commits on ${branch}`}>
        {commits.slice(0, shown).map((commit) => {
          const isOpen = unfolded.includes(commit.sha)
          const by = agents.items.find((a) => a.id === commit.by)?.name ?? commit.by
          return (
            <li key={commit.sha}>
              <button
                type="button"
                aria-expanded={isOpen}
                onClick={() => setUnfolded((ids) => (isOpen ? ids.filter((s) => s !== commit.sha) : [...ids, commit.sha]))}
                className="flex w-full items-start gap-1.5 py-1 pr-2 pl-3 text-left outline-none hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-inset"
              >
                <GitCommitHorizontalIcon aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px]">{commit.subject}</span>
                  <span className="block truncate text-xs text-muted-foreground">
                    <code>{commit.sha}</code> · {by} · {ago(commit.at)}
                  </span>
                </span>
                <ChevronRightIcon aria-hidden className={cn("mt-0.5 size-3.5 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-90")} />
              </button>
              {isOpen &&
                (commit.files.length ? (
                  <div className="ml-3 border-l">
                    <FileRows label={`Files in ${commit.sha}`} files={commit.files} open={(path) => open(commit.sha, path)} />
                  </div>
                ) : (
                  <p className="py-1 pr-2 pl-8 text-xs text-muted-foreground">The files this commit changed have changed again since.</p>
                ))}
            </li>
          )
        })}
      </ul>
      {rest > 0 && (
        <div className="px-3 pt-1">
          <Button variant="ghost" size="xs" onClick={() => setShown((n) => n + COMMITS_STEP)}>
            Show {Math.min(rest, COMMITS_STEP)} more
          </Button>
        </div>
      )}
    </div>
  )
}

/* ── Small states ─────────────────────────────────────────────────────── */

function Rows({ label }: { label: string }) {
  return (
    <div aria-busy="true" className="py-1">
      <span className="sr-only">{label}</span>
      {[58, 40, 66].map((w, i) => (
        <div key={i} aria-hidden className="flex h-[26px] items-center gap-1.5 px-3">
          <Skeleton className="size-3.5 shrink-0 rounded-sm" />
          <Skeleton className="h-2.5" style={{ width: `${w}%` }} />
        </div>
      ))}
    </div>
  )
}

function Problem({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="space-y-2 px-3 py-2 text-xs">
      <p className="text-pretty text-destructive-foreground">{message}</p>
      <Button variant="outline" size="xs" onClick={onRetry}>
        <RefreshCwIcon data-icon="inline-start" /> Retry
      </Button>
    </div>
  )
}
