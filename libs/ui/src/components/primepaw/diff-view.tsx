import { ArrowRightIcon, ChevronRightIcon, FileDiffIcon, FileQuestionMarkIcon, RefreshCwIcon, TriangleAlertIcon, UnfoldVerticalIcon } from "lucide-react"
import * as React from "react"
import type { BundledLanguage, ThemedToken } from "shiki"

import { cn } from "@ui/lib/utils"
import { highlightCode } from "@ui/components/ai-elements/code-block"
import { Button } from "@ui/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@ui/components/ui/empty"
import { Skeleton } from "@ui/components/ui/skeleton"
import { DiffStat } from "@ui/components/primepaw/diff-stat"

/* ── The line diff ────────────────────────────────────────────────────── */

export type DiffLine =
  | { type: "same"; before: number; after: number }
  | { type: "removed"; before: number }
  | { type: "added"; after: number }

/** Above this many cells the table that finds the common lines isn't built: every line reads as replaced. */
const MAX_CELLS = 4_000_000

/** A text's lines. The newline that ends the last line doesn't start another. */
const splitLines = (text: string) => (text === "" ? [] : (text.endsWith("\n") ? text.slice(0, -1) : text).split("\n"))

/**
 * The lines two texts share, and the ones only one of them has, in reading order.
 * Line numbers are indexes into each text's lines.
 */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = splitLines(before)
  const b = splitLines(after)
  let start = 0
  while (start < a.length && start < b.length && a[start] === b[start]) start++
  let endA = a.length
  let endB = b.length
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--
    endB--
  }

  const out: DiffLine[] = []
  for (let i = 0; i < start; i++) out.push({ type: "same", before: i, after: i })

  const n = endA - start
  const m = endB - start
  if (n * m > MAX_CELLS) {
    for (let i = 0; i < n; i++) out.push({ type: "removed", before: start + i })
    for (let j = 0; j < m; j++) out.push({ type: "added", after: start + j })
  } else {
    // Longest common subsequence, filled from the end so it can be read from the start.
    const width = m + 1
    const table = new Uint32Array((n + 1) * width)
    for (let i = n - 1; i >= 0; i--) {
      for (let j = m - 1; j >= 0; j--) {
        table[i * width + j] = a[start + i] === b[start + j] ? table[(i + 1) * width + j + 1] + 1 : Math.max(table[(i + 1) * width + j], table[i * width + j + 1])
      }
    }
    let i = 0
    let j = 0
    while (i < n && j < m) {
      if (a[start + i] === b[start + j]) {
        out.push({ type: "same", before: start + i, after: start + j })
        i++
        j++
      } else if (table[(i + 1) * width + j] >= table[i * width + j + 1]) {
        out.push({ type: "removed", before: start + i++ })
      } else {
        out.push({ type: "added", after: start + j++ })
      }
    }
    while (i < n) out.push({ type: "removed", before: start + i++ })
    while (j < m) out.push({ type: "added", after: start + j++ })
  }

  for (let i = endA, j = endB; i < a.length; i++, j++) out.push({ type: "same", before: i, after: j })
  return out
}

/** How many lines a diff adds and removes. */
export function countDiff(lines: DiffLine[]) {
  let additions = 0
  let deletions = 0
  for (const line of lines) {
    if (line.type === "added") additions++
    else if (line.type === "removed") deletions++
  }
  return { additions, deletions }
}

/** Lines kept around each change. */
const CONTEXT = 3
/** A run of unchanged lines shorter than this isn't worth folding. */
const MIN_FOLD = 4

type Block = { kind: "lines"; lines: DiffLine[] } | { kind: "fold"; id: number; lines: DiffLine[] }

/** Cuts a diff into the stretches to show and the unchanged stretches to fold away. */
function blocks(lines: DiffLine[]): Block[] {
  const keep = new Uint8Array(lines.length)
  lines.forEach((line, i) => {
    if (line.type === "same") return
    for (let k = Math.max(0, i - CONTEXT); k <= Math.min(lines.length - 1, i + CONTEXT); k++) keep[k] = 1
  })
  const out: Block[] = []
  let i = 0
  while (i < lines.length) {
    const from = i
    const kept = keep[i]
    while (i < lines.length && keep[i] === kept) i++
    const run = lines.slice(from, i)
    if (!kept && run.length >= MIN_FOLD) out.push({ kind: "fold", id: from, lines: run })
    else {
      const last = out[out.length - 1]
      if (last?.kind === "lines") last.lines.push(...run)
      else out.push({ kind: "lines", lines: run })
    }
  }
  return out
}

/* ── Highlighting ─────────────────────────────────────────────────────── */

/** One text's lines as highlighted tokens. Plain until the highlighter is ready. */
function useTokens(code: string, language: string): ThemedToken[][] {
  const plain = React.useMemo(() => code.split("\n").map((line): ThemedToken[] => (line ? [{ content: line, color: "inherit" } as ThemedToken] : [])), [code])
  const [done, setDone] = React.useState<{ code: string; language: string; tokens: ThemedToken[][] } | null>(null)
  React.useEffect(() => {
    let live = true
    const result = highlightCode(code, language as BundledLanguage, (r) => live && setDone({ code, language, tokens: r.tokens }))
    if (result) setDone({ code, language, tokens: result.tokens })
    return () => {
      live = false
    }
  }, [code, language])
  return done && done.code === code && done.language === language ? done.tokens : plain
}

function Tokens({ tokens }: { tokens: ThemedToken[] | undefined }) {
  if (!tokens?.length) return <>{"\n"}</>
  return (
    <>
      {tokens.map((token, i) => (
        <span key={i} style={{ color: token.color, ...token.htmlStyle }}>
          {token.content}
        </span>
      ))}
    </>
  )
}

/* ── The view ─────────────────────────────────────────────────────────── */

export type DiffChange = "added" | "modified" | "deleted" | "renamed"
export type DiffLayout = "unified" | "split"

export interface DiffImage {
  src: string
  alt: string
  width?: number
  height?: number
  /** Already formatted: "48 KB". */
  size?: string
}

export type DiffViewContent =
  /** Two versions of a text file. `language` is a Shiki language id; use "text" for none. An added file has an empty `before`, a deleted one an empty `after`. */
  | { type: "text"; before: string; after: string; language: string }
  /** A picture that changed. Leave out `before` for a new one, `after` for a deleted one. */
  | { type: "image"; before?: DiffImage; after?: DiffImage }
  /** A binary file: there are no lines to compare. */
  | { type: "binary"; before?: string; after?: string }
  /** Too large to show without asking. `lines` is how many changed. */
  | { type: "large"; lines: number }

export interface DiffViewProps extends Omit<React.ComponentProps<"section">, "content"> {
  /** The path as segments from its root: `["web", "e2e", "checkout.spec.ts"]`. The last one is the file. */
  path: string[]
  /** For a renamed file: the path it had before, as one string. */
  previousPath?: string
  change?: DiffChange
  /** What is being compared, in a few words: "Working tree vs HEAD". */
  comparison?: React.ReactNode
  /** A short note that the diff changed while open: "Tester updated this 8s ago". It is announced. */
  note?: React.ReactNode
  /** Controls at the end of the bar: a "View file" button, a "…" menu. */
  actions?: React.ReactNode
  state?: "ready" | "loading" | "error"
  /** What went wrong, when `state` is `error`. */
  error?: string
  onRetry?: () => void
  content?: DiffViewContent
  /** `unified`: one column, removed and added lines interleaved. `split`: before on the left, after on the right. */
  layout?: DiffLayout
  /** Called by the Unified and Split switch. Without it the view keeps its own layout. */
  onLayoutChange?: (layout: DiffLayout) => void
  /** Called by "Load anyway" on a large diff. */
  onLoadLarge?: () => void
}

const changeWords: Record<DiffChange, { letter: string; word: string; tone: string }> = {
  added: { letter: "A", word: "Added", tone: "text-success-foreground" },
  modified: { letter: "M", word: "Modified", tone: "text-warning-foreground" },
  deleted: { letter: "D", word: "Deleted", tone: "text-destructive-foreground" },
  renamed: { letter: "R", word: "Renamed", tone: "text-info" },
}

/** Read-only view of what changed in one file: unified or side by side, with unchanged stretches folded away. */
export function DiffView({
  path,
  previousPath,
  change,
  comparison,
  note,
  actions,
  state = "ready",
  error,
  onRetry,
  content,
  layout: layoutProp,
  onLayoutChange,
  onLoadLarge,
  className,
  ...props
}: DiffViewProps) {
  const name = path[path.length - 1] ?? ""
  const [ownLayout, setOwnLayout] = React.useState<DiffLayout>("unified")
  const layout = layoutProp ?? ownLayout
  const setLayout = (next: DiffLayout) => {
    if (layoutProp === undefined) setOwnLayout(next)
    onLayoutChange?.(next)
  }
  const ready = state === "ready" && content
  const text = ready && content.type === "text" ? content : null
  const lines = React.useMemo(() => (text ? diffLines(text.before, text.after) : []), [text])
  const stat = React.useMemo(() => countDiff(lines), [lines])

  return (
    <section data-slot="diff-view" data-state={state} aria-label={`Changes to ${name}`} className={cn("flex min-h-0 flex-1 flex-col bg-background", className)} {...props}>
      <header className="flex h-9 shrink-0 items-center gap-3 border-b px-3 text-xs">
        <h2 className="flex min-w-0 items-center gap-1 text-muted-foreground">
          {path.map((segment, i) => (
            <React.Fragment key={i}>
              {i > 0 && <ChevronRightIcon aria-hidden className="size-3 shrink-0 opacity-70" />}
              <span className={cn(i === path.length - 1 ? "shrink-0 font-medium text-foreground" : "truncate")}>
                {segment}
                {i < path.length - 1 && <span className="sr-only">/</span>}
              </span>
            </React.Fragment>
          ))}
        </h2>
        {change && (
          <span data-slot="diff-view-change" className={cn("flex shrink-0 items-center gap-1.5 font-medium", changeWords[change].tone)}>
            <span aria-hidden className="font-mono text-[11px]">
              {changeWords[change].letter}
            </span>
            {changeWords[change].word}
          </span>
        )}
        {text && <DiffStat additions={stat.additions} deletions={stat.deletions} className="shrink-0" />}
        {comparison && <span className="hidden min-w-0 truncate text-muted-foreground md:inline">{comparison}</span>}
        <span aria-live="polite" className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
          {note && (
            <>
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-info" />
              <span className="truncate">{note}</span>
            </>
          )}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {text && (
            <div role="group" aria-label="Diff layout" className="mr-1 flex items-center gap-0.5 rounded-lg bg-muted p-0.5">
              {(["unified", "split"] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  aria-pressed={layout === option}
                  onClick={() => setLayout(option)}
                  className={cn(
                    "h-5 rounded-md px-2 font-medium text-muted-foreground capitalize outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                    layout === option && "bg-background text-foreground shadow-sm",
                  )}
                >
                  {option}
                </button>
              ))}
            </div>
          )}
          {actions}
        </div>
      </header>

      {previousPath && state !== "loading" && (
        <p className="flex shrink-0 items-center gap-1.5 border-b bg-muted/40 px-3 py-1.5 font-mono text-xs text-muted-foreground">
          <span className="sr-only">Renamed from </span>
          <span className="truncate">{previousPath}</span>
          <ArrowRightIcon aria-hidden className="size-3 shrink-0" />
          <span className="sr-only">to </span>
          <span className="truncate text-foreground">{path.slice(1).join("/") || name}</span>
        </p>
      )}

      {state === "loading" && (
        <div aria-busy="true" className="space-y-2.5 p-4">
          <span className="sr-only">Loading the changes to {name}…</span>
          {[38, 62, 54, 0, 70, 46, 58, 30, 0, 66, 42].map((w, i) => (
            <div key={i} aria-hidden className="flex h-2.5 items-center gap-4">
              <Skeleton className="h-2.5 w-10" />
              {w > 0 && <Skeleton className="h-2.5" style={{ width: `${w}%` }} />}
            </div>
          ))}
        </div>
      )}

      {state === "error" && (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <TriangleAlertIcon className="text-destructive" />
            </EmptyMedia>
            <EmptyTitle>These changes couldn't be loaded</EmptyTitle>
            {error && <EmptyDescription>{error}</EmptyDescription>}
          </EmptyHeader>
          {onRetry && (
            <EmptyContent>
              <Button variant="outline" size="sm" onClick={onRetry}>
                <RefreshCwIcon data-icon="inline-start" /> Retry
              </Button>
            </EmptyContent>
          )}
        </Empty>
      )}

      {text &&
        (lines.length === 0 || (stat.additions === 0 && stat.deletions === 0) ? (
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <FileDiffIcon />
              </EmptyMedia>
              <EmptyTitle>No changes to show</EmptyTitle>
              <EmptyDescription>{previousPath ? "The file was renamed and its contents are the same." : "Both versions are the same."}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <Lines name={name} lines={lines} before={text.before} after={text.after} language={text.language} layout={layout} />
        ))}

      {ready && content.type === "image" && (
        <div className="flex min-h-0 flex-1 flex-wrap items-center justify-center gap-6 overflow-auto p-6">
          {(
            [
              ["Before", content.before, "border-destructive/60"],
              ["After", content.after, "border-success/60"],
            ] as const
          ).map(
            ([label, image, edge]) =>
              image && (
                <figure key={label} className="flex max-w-full min-w-0 flex-col items-center gap-2">
                  <figcaption className="text-xs font-medium text-muted-foreground">{label}</figcaption>
                  <img
                    src={image.src}
                    alt={image.alt}
                    width={image.width}
                    height={image.height}
                    className={cn(
                      "max-h-72 w-auto max-w-full rounded-md border-2 bg-[repeating-conic-gradient(var(--muted)_0_25%,transparent_0_50%)] bg-[length:16px_16px] object-contain",
                      edge,
                    )}
                  />
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {[image.width && image.height ? `${image.width} × ${image.height}` : null, image.size].filter(Boolean).join(" · ")}
                  </p>
                </figure>
              ),
          )}
        </div>
      )}

      {ready && content.type === "binary" && (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileQuestionMarkIcon />
            </EmptyMedia>
            <EmptyTitle>Binary file changed</EmptyTitle>
            <EmptyDescription>
              {content.before && content.after ? `${content.before} before, ${content.after} now. ` : (content.after ?? content.before ?? "")}
              {content.before && content.after ? "" : " "}
              There are no lines to compare.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      {ready && content.type === "large" && (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileDiffIcon />
            </EmptyMedia>
            <EmptyTitle>Large diff not shown</EmptyTitle>
            <EmptyDescription>{content.lines.toLocaleString("en")} lines changed. Showing them may be slow.</EmptyDescription>
          </EmptyHeader>
          {onLoadLarge && (
            <EmptyContent>
              <Button variant="outline" size="sm" onClick={onLoadLarge}>
                Load anyway
              </Button>
            </EmptyContent>
          )}
        </Empty>
      )}
    </section>
  )
}

/*
 * Syntax colours are tuned for `background` and sit close to 4.5:1 on it, so the
 * code itself is never tinted. The line numbers carry the tint, and the + and −
 * carry the colour.
 */
const gutterTints = {
  added: "bg-success/15 text-foreground",
  removed: "bg-destructive/15 text-foreground",
  same: "",
} as const
const markTones = {
  added: "text-success-foreground",
  removed: "text-destructive-foreground",
  same: "",
} as const

const numberCell = "w-px border-r px-2 text-right align-top font-mono text-xs leading-5 text-muted-foreground select-none tabular-nums"
const markCell = "w-px pr-1 pl-2 text-center align-top font-mono leading-5 font-semibold select-none"
const codeCell = "pr-4 align-top font-mono leading-5 whitespace-pre"

/** The table of lines, with folds. */
function Lines({ name, lines, before, after, language, layout }: { name: string; lines: DiffLine[]; before: string; after: string; language: string; layout: DiffLayout }) {
  const beforeTokens = useTokens(before, language)
  const afterTokens = useTokens(after, language)
  const [opened, setOpened] = React.useState<number[]>([])
  const cut = React.useMemo(() => blocks(lines), [lines])
  const split = layout === "split"
  const columns = split ? 6 : 4

  const mark = (type: DiffLine["type"]) =>
    type === "added" ? (
      <>
        <span aria-hidden>+</span>
        <span className="sr-only">Added</span>
      </>
    ) : type === "removed" ? (
      <>
        <span aria-hidden>−</span>
        <span className="sr-only">Removed</span>
      </>
    ) : null

  const unifiedRow = (line: DiffLine, key: React.Key) => (
    <tr key={key} data-line={line.type}>
      <td className={cn(numberCell, gutterTints[line.type])}>{line.type !== "added" ? line.before + 1 : ""}</td>
      <td className={cn(numberCell, gutterTints[line.type])}>{line.type !== "removed" ? line.after + 1 : ""}</td>
      <td className={cn(markCell, markTones[line.type])}>{mark(line.type)}</td>
      <td className={codeCell}>
        <Tokens tokens={line.type === "added" ? afterTokens[line.after] : beforeTokens[line.before]} />
      </td>
    </tr>
  )

  /** Side by side: a removed line sits next to the added line that replaced it. */
  const splitRows = (run: DiffLine[], keyBase: string) => {
    const rows: React.ReactNode[] = []
    let i = 0
    while (i < run.length) {
      const line = run[i]
      if (line.type === "same") {
        rows.push(splitRow(line, line, `${keyBase}-${i}`))
        i++
        continue
      }
      const removed: DiffLine[] = []
      const added: DiffLine[] = []
      while (i < run.length && run[i].type !== "same") {
        if (run[i].type === "removed") removed.push(run[i])
        else added.push(run[i])
        i++
      }
      for (let k = 0; k < Math.max(removed.length, added.length); k++) rows.push(splitRow(removed[k], added[k], `${keyBase}-${i}-${k}`))
    }
    return rows
  }

  const splitRow = (left: DiffLine | undefined, right: DiffLine | undefined, key: React.Key) => {
    const leftType = left?.type === "removed" ? "removed" : "same"
    const rightType = right?.type === "added" ? "added" : "same"
    const empty = "bg-muted/40"
    return (
      <tr key={key} data-line={left?.type === "same" ? "same" : "changed"}>
        <td className={cn(numberCell, left ? gutterTints[leftType] : empty)}>{left && left.type !== "added" ? left.before + 1 : ""}</td>
        <td className={cn(markCell, left ? markTones[leftType] : empty)}>{left && mark(leftType)}</td>
        <td className={cn(codeCell, "w-1/2 border-r", !left && empty)}>{left && left.type !== "added" && <Tokens tokens={beforeTokens[left.before]} />}</td>
        <td className={cn(numberCell, right ? gutterTints[rightType] : empty)}>{right && right.type !== "removed" ? right.after + 1 : ""}</td>
        <td className={cn(markCell, right ? markTones[rightType] : empty)}>{right && mark(rightType)}</td>
        <td className={cn(codeCell, "w-1/2", !right && empty)}>{right && right.type !== "removed" && <Tokens tokens={afterTokens[right.after]} />}</td>
      </tr>
    )
  }

  const render = (run: DiffLine[], keyBase: string) => (split ? splitRows(run, keyBase) : run.map((line, i) => unifiedRow(line, `${keyBase}-${i}`)))

  return (
    <div
      data-slot="diff-view-lines"
      data-layout={layout}
      tabIndex={0}
      className="min-h-0 flex-1 overflow-auto text-[13px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
    >
      <table className="w-full min-w-max border-collapse">
        <caption className="sr-only">
          Changes to {name}, {split ? "side by side" : "unified"}
        </caption>
        <thead className="sr-only">
          {split ? (
            <tr>
              <th scope="col">Line before</th>
              <th scope="col">Change</th>
              <th scope="col">Before</th>
              <th scope="col">Line after</th>
              <th scope="col">Change</th>
              <th scope="col">After</th>
            </tr>
          ) : (
            <tr>
              <th scope="col">Line before</th>
              <th scope="col">Line after</th>
              <th scope="col">Change</th>
              <th scope="col">Code</th>
            </tr>
          )}
        </thead>
        <tbody>
          {cut.map((block, at) =>
            block.kind === "lines" || opened.includes(block.id) ? (
              <React.Fragment key={at}>{render(block.lines, String(at))}</React.Fragment>
            ) : (
              <tr key={at} data-slot="diff-view-fold" className="bg-muted/50">
                <td colSpan={columns} className="p-0">
                  <button
                    type="button"
                    onClick={() => setOpened((ids) => [...ids, block.id])}
                    className="flex w-full items-center gap-2 px-3 py-1 text-left text-xs text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  >
                    <UnfoldVerticalIcon aria-hidden className="size-3.5" />
                    Show {block.lines.length} unchanged lines
                  </button>
                </td>
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  )
}
