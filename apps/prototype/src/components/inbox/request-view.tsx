import { Badge, MessageResponse, Tool, ToolContent, ToolHeader, ToolInput, ToolOutput } from "@primepaw/ui"

import { ApprovalCard, type ApprovalOutcome } from "@/components/inbox/approval-card"
import { BlockerCard, type BlockerOutcome } from "@/components/inbox/blocker-card"
import { MergeSummary } from "@/components/inbox/merge-summary"
import { QuestionCard } from "@/components/inbox/question-card"
import { RequestBody, RequestCard, type RequestLifecycleProps } from "@/components/inbox/request-card"
import { ToolApproval } from "@/components/inbox/tool-approval"
import { useSourceInfo } from "@/components/inbox/source"
import { UNDO_MS } from "@/data/inbox"
import { useStore } from "@/data/store"
import type { ApprovalItem, Decision, RequestItem } from "@/data/types"
import { ago } from "@/lib/time"

/**
 * One request, drawn the same way wherever it appears: in Inbox and inside the
 * thread it came from. Both read and write the same item, so acting in either
 * place resolves both.
 */
export function RequestView({
  item,
  headingLevel,
  className,
  onDecided,
}: {
  item: RequestItem
  headingLevel?: 2 | 3 | 4
  className?: string
  /** Called after a decision is made here, so the host can move on (Inbox selects the next item). */
  onDecided?: (decision: Decision) => void
}) {
  const { decide, undo, retrySend, reopen, retryBlocker, drafts, setDraft, factories } = useStore()
  const describe = useSourceInfo()
  const act = (decision: Decision) => {
    decide(item.id, decision)
    onDecided?.(decision)
  }

  const lifecycle: RequestLifecycleProps = {
    state: item.status,
    decidedAt: item.decidedAt ? ago(item.decidedAt) : undefined,
    undoMs: item.undoUntil ? Math.max(0, item.undoUntil - Date.now()) : UNDO_MS,
    onUndo: () => undo(item.id),
    sendError: item.sendError,
    onRetrySend: () => retrySend(item.id),
    onEdit: () => reopen(item.id),
    withdrawnReason: item.withdrawnReason,
  }
  const stop = () => act({ type: "stop" })
  const stopped = item.decision?.type === "stop"

  // A paused factory keeps its requests. You can still answer; the agent picks it up when the factory is on again.
  const factory = item.source.type === "card" ? factories.items.find((f) => item.source.type === "card" && f.id === item.source.factoryId) : undefined
  const paused = factory && !factory.enabled && item.status === "open"
  const pausedNote = paused && (
    <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
      {factory.name} is paused. You can answer now; the agent resumes when the factory is turned back on.
    </p>
  )

  if (item.kind === "question") {
    const decision = item.decision
    return (
      <QuestionCard
        {...lifecycle}
        title={item.title}
        headingLevel={headingLevel}
        className={className}
        questions={item.questions}
        answers={decision?.type === "answer" ? decision.answers : (drafts[item.id] ?? {})}
        onAnswersChange={(a) => setDraft(item.id, a)}
        onSubmit={(answers) => act({ type: "answer", answers })}
        onStop={stop}
        outcome={stopped ? "stopped" : "answered"}
        reply={decision?.type === "reply" ? decision.text : undefined}
      >
        {item.body && <MessageResponse>{item.body}</MessageResponse>}
        {pausedNote}
      </QuestionCard>
    )
  }

  if (item.kind === "blocker") {
    const outcome: BlockerOutcome = stopped ? "stopped" : item.decision?.type === "fixed" ? "fixed" : "retried"
    const system = item.source.type === "mcp"
    return (
      <BlockerCard
        {...lifecycle}
        title={item.title}
        headingLevel={headingLevel}
        className={className}
        error={item.error}
        attempts={item.attempts}
        lastAttempt={item.lastAttemptAt ? ago(item.lastAttemptAt) : undefined}
        retrying={item.retrying}
        onRetry={() => retryBlocker(item.id)}
        fix={item.fix}
        // One failure that stops several tasks has no single task to stop.
        onStop={system ? undefined : stop}
        outcome={outcome}
        blocking={(item.blocking ?? []).map((s) => {
          const info = describe(s)
          return { label: info.short, href: info.href }
        })}
      >
        <MessageResponse>{item.body}</MessageResponse>
        {pausedNote}
      </BlockerCard>
    )
  }

  if (item.subject.type === "tool") return <ToolRequest item={item} lifecycle={lifecycle} headingLevel={headingLevel} className={className} act={act} />

  const outcome: ApprovalOutcome = stopped ? "stopped" : item.decision?.type === "request-changes" ? "changes-requested" : "approved"
  const merge = item.subject.type === "merge"
  return (
    <ApprovalCard
      {...lifecycle}
      title={item.title}
      headingLevel={headingLevel}
      className={className}
      approveLabel={merge ? "Merge" : "Approve plan"}
      recapLabel={merge ? "Show the merge" : "Show the plan"}
      onApprove={() => act({ type: "approve" })}
      onRequestChanges={(note) => act({ type: "request-changes", note })}
      onStop={stop}
      outcome={outcome}
      changesNote={item.decision?.type === "request-changes" ? item.decision.note : undefined}
    >
      {item.subject.type === "merge" ? (
        <MergeSummary {...item.subject.merge} />
      ) : (
        <>
          {item.revision && item.revision > 1 && (
            <Badge variant="secondary" className="font-normal">
              Revision {item.revision}
            </Badge>
          )}
          <MessageResponse headingOffset={headingLevel ?? 2}>{item.subject.plan}</MessageResponse>
        </>
      )}
      {pausedNote}
    </ApprovalCard>
  )
}

/** A tool call that needs permission: the tool block itself, with Allow and Deny on it. */
function ToolRequest({
  item,
  lifecycle,
  headingLevel,
  className,
  act,
}: {
  item: ApprovalItem
  lifecycle: RequestLifecycleProps
  headingLevel?: 2 | 3 | 4
  className?: string
  act: (decision: Decision) => void
}) {
  if (item.subject.type !== "tool") return null
  const tool = item.subject
  const denied = item.decision?.type === "deny"
  const state =
    item.status === "open" || item.status === "withdrawn"
      ? "approval-requested"
      : item.status !== "answered"
        ? "approval-responded"
        : denied
          ? "output-denied"
          : tool.output !== undefined
            ? "output-available"
            : "input-available"

  return (
    <RequestCard kind="approval" title={item.title} state={item.status} headingLevel={headingLevel} className={className}>
      <RequestBody>
        <Tool defaultOpen={item.status === "open"} className="mb-0">
          <ToolHeader
            type="dynamic-tool"
            toolName={tool.name}
            title={tool.title}
            state={state}
            badge={
              item.status === "withdrawn" ? (
                <Badge variant="secondary" className="rounded-full text-xs">
                  Withdrawn
                </Badge>
              ) : undefined
            }
          />
          <ToolContent>
            <ToolInput input={tool.input} />
            <ToolOutput output={tool.output} errorText={undefined} />
          </ToolContent>
          <ToolApproval
            {...lifecycle}
            outcome={denied ? "denied" : "allowed"}
            onAllow={() => act({ type: "allow" })}
            onDeny={() => act({ type: "deny" })}
          >
            {tool.reason}
          </ToolApproval>
        </Tool>
      </RequestBody>
    </RequestCard>
  )
}
