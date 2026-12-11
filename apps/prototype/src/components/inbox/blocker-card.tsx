import { ArrowUpRightIcon, RotateCwIcon } from "lucide-react"
import type * as React from "react"
import { cn, Button, Kbd, KbdGroup, Spinner } from "@primepaw/ui"

import {
  RequestActions,
  RequestBody,
  RequestCard,
  RequestOutcome,
  RequestRecap,
  RequestStop,
  type RequestCardProps,
  type RequestLifecycleProps,
} from "@/components/inbox/request-card"

export type BlockerOutcome = "retried" | "fixed" | "stopped"

export interface BlockerCardProps extends RequestLifecycleProps, Pick<RequestCardProps, "title" | "headingLevel" | "className"> {
  /** What went wrong and what the agent needs, in a sentence or two. */
  children?: React.ReactNode
  /** The raw error or log excerpt, shown in mono. */
  error?: string
  /** What this is holding up. One failure that stops several things is one blocker. */
  blocking?: { label: React.ReactNode; href?: string }[]
  /** Attempts so far, counting the first failure. */
  attempts?: number
  /** When the last attempt failed, already formatted: "1m ago". */
  lastAttempt?: string
  /** A retry is running. */
  retrying?: boolean
  onRetry?: () => void
  /** Where the fix lives when it isn't here, such as the MCP server's page. */
  fix?: { label: string; href: string }
  /** Leave out when stopping makes no sense, as for a failure that blocks several tasks. */
  onStop?: () => void
  outcome?: BlockerOutcome
}

const summaries: Record<BlockerOutcome, (attempts?: number) => string> = {
  retried: (n) => (n ? `Retry worked on attempt ${n}` : "Retry worked"),
  fixed: () => "Fixed",
  stopped: () => "You stopped this task",
}

/**
 * Something failed and the agent can't continue without you. Retry, go to where
 * the fix lives, or stop the task. A retry that fails keeps the blocker open and
 * shows the attempt count with the latest error.
 */
export function BlockerCard({
  title,
  headingLevel,
  className,
  children,
  error,
  blocking = [],
  attempts,
  lastAttempt,
  retrying,
  onRetry,
  fix,
  onStop,
  outcome = "retried",
  state = "open",
  ...lifecycle
}: BlockerCardProps) {
  const detail = (
    <>
      {children}
      {error && (
        <pre className="rounded-md bg-destructive/10 px-3 py-2 font-mono text-xs leading-relaxed break-words whitespace-pre-wrap text-destructive-foreground">
          {error}
        </pre>
      )}
      {blocking.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-muted-foreground">Blocking {blocking.length}</p>
          <ul className="flex flex-wrap gap-1.5">
            {blocking.map((b, i) => (
              <li key={i}>
                {b.href ? (
                  <a
                    href={b.href}
                    className="inline-flex items-center rounded-md border px-2 py-0.5 text-xs outline-none hover:bg-accent focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {b.label}
                  </a>
                ) : (
                  <span className="inline-flex items-center rounded-md border px-2 py-0.5 text-xs">{b.label}</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  )

  if (state !== "open") {
    return (
      <RequestCard kind="blocker" title={title} headingLevel={headingLevel} state={state} className={className}>
        <RequestBody>
          <RequestOutcome state={state} summary={summaries[outcome](attempts)} {...lifecycle} />
          <RequestRecap label="Show what failed">{detail}</RequestRecap>
        </RequestBody>
      </RequestCard>
    )
  }

  return (
    <RequestCard kind="blocker" title={title} headingLevel={headingLevel} className={className}>
      <RequestBody>
        {detail}
        {(retrying || (attempts !== undefined && attempts > 1)) && (
          <p className="flex items-center gap-2 text-xs text-muted-foreground" aria-live="polite">
            {retrying ? (
              <>
                <Spinner aria-hidden aria-label={undefined} role={undefined} className="size-3.5" />
                Retrying{attempts ? `, attempt ${attempts + 1}` : ""}…
              </>
            ) : (
              <>
                Tried {attempts} times.{lastAttempt && ` The last attempt failed ${lastAttempt}.`}
              </>
            )}
          </p>
        )}
      </RequestBody>
      <RequestActions>
        {onStop && <RequestStop onClick={onStop} disabled={retrying} />}
        <KbdGroup className={cn("hidden sm:inline-flex", !onStop && "mr-auto")} aria-hidden>
          <Kbd>⌘</Kbd>
          <Kbd>↵</Kbd>
        </KbdGroup>
        {fix && (
          <Button asChild variant="outline" size="sm">
            <a href={fix.href}>
              {fix.label}
              <ArrowUpRightIcon />
            </a>
          </Button>
        )}
        {onRetry && (
          <Button type="button" size="sm" data-slot="request-primary" disabled={retrying} onClick={onRetry}>
            <RotateCwIcon />
            Retry
          </Button>
        )}
      </RequestActions>
    </RequestCard>
  )
}
