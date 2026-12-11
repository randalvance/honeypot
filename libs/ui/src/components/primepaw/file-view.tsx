import { ChevronRightIcon, CopyIcon, FileQuestionMarkIcon, FileXIcon, RefreshCwIcon, TriangleAlertIcon } from "lucide-react"
import * as React from "react"
import type { BundledLanguage } from "shiki"

import { cn } from "@ui/lib/utils"
import { CodeBlockContent } from "@ui/components/ai-elements/code-block"
import { MessageResponse } from "@ui/components/ai-elements/message"
import { Button } from "@ui/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@ui/components/ui/empty"
import { Skeleton } from "@ui/components/ui/skeleton"
import type { FileChange } from "@ui/components/primepaw/file-tree"

export type FileViewContent =
  /** Source code or plain text, highlighted, with line numbers. `language` is a Shiki language id; use "text" for none. */
  | { type: "code"; code: string; language: string }
  /** Markdown, rendered, with a switch to its source. */
  | { type: "markdown"; text: string }
  | { type: "image"; src: string; alt: string; width?: number; height?: number }
  /** Nothing to show: a binary file, or one too large to load. `reason` says which. */
  | { type: "none"; reason: string }

export interface FileViewProps extends Omit<React.ComponentProps<"section">, "content"> {
  /** The path as segments from its root: `["web", "e2e", "checkout.spec.ts"]`. The last one is the file. */
  path: string[]
  change?: FileChange
  /** A short note that the file changed while open: "Tester updated this 8s ago". It is announced. */
  note?: React.ReactNode
  /** Controls at the end of the bar: an "Open in VS Code" button, a "…" menu. */
  actions?: React.ReactNode
  /** `deleted`: the file went away while it was open. */
  state?: "ready" | "loading" | "error" | "deleted"
  /** What went wrong, when `state` is `error`. */
  error?: string
  onRetry?: () => void
  content?: FileViewContent
  /** The file's size, already formatted: "2.1 KB". */
  size?: string
  /** Shown when there is no preview, as the one thing left to do with the file. */
  onCopyPath?: () => void
}

const changes: Record<FileChange, { letter: string; word: string; tone: string }> = {
  added: { letter: "A", word: "Added", tone: "text-success-foreground" },
  modified: { letter: "M", word: "Modified", tone: "text-warning-foreground" },
  deleted: { letter: "D", word: "Deleted", tone: "text-destructive-foreground" },
}

/** Read-only view of one file: where it is, whether it changed, and its contents. */
export function FileView({ path, change, note, actions, state = "ready", error, onRetry, content, size, onCopyPath, className, ...props }: FileViewProps) {
  const name = path[path.length - 1] ?? ""
  const [source, setSource] = React.useState(false)
  const ready = state === "ready" && content

  return (
    <section data-slot="file-view" data-state={state} aria-label={name} className={cn("flex min-h-0 flex-1 flex-col bg-background", className)} {...props}>
      <header className="flex h-9 shrink-0 items-center gap-3 border-b px-3 text-xs">
        <h2 className="flex min-w-0 items-center gap-1 text-muted-foreground">
          {path.map((segment, i) => (
            <React.Fragment key={i}>
              {i > 0 && <ChevronRightIcon aria-hidden className="size-3 shrink-0 opacity-70" />}
              <span className={cn(i === path.length - 1 ? "shrink-0 font-medium text-foreground" : "truncate")}>
                {segment}
                {/* Read as a path, not as run-together words. */}
                {i < path.length - 1 && <span className="sr-only">/</span>}
              </span>
            </React.Fragment>
          ))}
        </h2>
        {change && state !== "deleted" && (
          <span data-slot="file-view-change" className={cn("flex shrink-0 items-center gap-1.5 font-medium", changes[change].tone)}>
            <span aria-hidden className="font-mono text-[11px]">
              {changes[change].letter}
            </span>
            {changes[change].word}
          </span>
        )}
        <span aria-live="polite" className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
          {note && (
            <>
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-info" />
              <span className="truncate">{note}</span>
            </>
          )}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-1">
          {ready && content.type === "markdown" && (
            <div role="group" aria-label="Markdown view" className="mr-1 flex items-center gap-0.5 rounded-lg bg-muted p-0.5">
              {[
                { label: "Preview", on: !source, set: false },
                { label: "Source", on: source, set: true },
              ].map((o) => (
                <button
                  key={o.label}
                  type="button"
                  aria-pressed={o.on}
                  onClick={() => setSource(o.set)}
                  className={cn(
                    "h-5 rounded-md px-2 font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
                    o.on && "bg-background text-foreground shadow-sm",
                  )}
                >
                  {o.label}
                </button>
              ))}
            </div>
          )}
          {actions}
        </div>
      </header>

      {state === "loading" && (
        <div aria-busy="true" className="space-y-2.5 p-4">
          <span className="sr-only">Loading {name}…</span>
          {[38, 62, 54, 0, 70, 46, 58, 30, 0, 66, 42].map((w, i) => (
            <div key={i} aria-hidden className="flex h-2.5 items-center gap-4">
              <Skeleton className="h-2.5 w-5" />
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
            <EmptyTitle>This file couldn't be loaded</EmptyTitle>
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

      {state === "deleted" && (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileXIcon />
            </EmptyMedia>
            <EmptyTitle>This file was deleted</EmptyTitle>
            <EmptyDescription>{name} isn't in this folder any more. Close the tab when you are done with it.</EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      {ready && content.type === "code" && <Code code={content.code} language={content.language} />}

      {ready && content.type === "markdown" && (source ? (
        <Code code={content.text} language="markdown" />
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset" tabIndex={0}>
          <div className="mx-auto w-full max-w-3xl px-6 py-6 text-sm">
            <MessageResponse headingOffset={2}>{content.text}</MessageResponse>
          </div>
        </div>
      ))}

      {ready && content.type === "image" && (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 overflow-auto p-6">
          <img
            src={content.src}
            alt={content.alt}
            width={content.width}
            height={content.height}
            className="max-h-full min-h-0 max-w-full rounded-md border bg-[repeating-conic-gradient(var(--muted)_0_25%,transparent_0_50%)] bg-[length:16px_16px] object-contain"
          />
          <p className="shrink-0 text-xs text-muted-foreground tabular-nums">
            {[content.width && content.height ? `${content.width} × ${content.height}` : null, size].filter(Boolean).join(" · ")}
          </p>
        </div>
      )}

      {ready && content.type === "none" && (
        <Empty>
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FileQuestionMarkIcon />
            </EmptyMedia>
            <EmptyTitle>No preview for this file</EmptyTitle>
            <EmptyDescription>{[content.reason, size].filter(Boolean).join(" · ")}</EmptyDescription>
          </EmptyHeader>
          {onCopyPath && (
            <EmptyContent>
              <Button variant="outline" size="sm" onClick={onCopyPath}>
                <CopyIcon data-icon="inline-start" /> Copy path
              </Button>
            </EmptyContent>
          )}
        </Empty>
      )}
    </section>
  )
}

/** Highlighted code that fills the view and scrolls both ways. */
function Code({ code, language }: { code: string; language: string }) {
  return (
    <div
      data-slot="file-view-code"
      className="flex min-h-0 flex-1 flex-col [&_code]:text-[13px] [&_pre]:min-w-max [&_pre]:px-3 [&_pre]:py-3 [&_pre]:text-[13px] [&_pre]:leading-5 [&>div]:min-h-0 [&>div]:flex-1 [&>div]:focus-visible:ring-inset"
    >
      <CodeBlockContent code={code} language={language as BundledLanguage} showLineNumbers />
    </div>
  )
}
