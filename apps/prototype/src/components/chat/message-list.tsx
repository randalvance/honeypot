import { CopyIcon, GitPullRequestIcon, RefreshCcwIcon, ThumbsDownIcon, ThumbsUpIcon } from "lucide-react"
import {
  AgentAvatar,
  FileTypeGlyph,
  Conversation,
  ConversationContent,
  ConversationScrollButton,
  Message,
  MessageAction,
  MessageActions,
  MessageContent,
  MessageResponse,
  Reasoning,
  ReasoningContent,
  ReasoningTrigger,
  Shimmer,
  Tool,
  ToolContent,
  ToolHeader,
  ToolInput,
  ToolOutput,
} from "@primepaw/ui"

import { RequestView } from "@/components/inbox/request-view"
import { FileLink } from "@/components/thread/file-link"
import { useFileLinks, type FileLinks } from "@/components/thread/use-file-links"
import { isRequest } from "@/data/inbox"
import { useStore } from "@/data/store"
import type { ChatMessage, MessagePart, ToolPart } from "@/data/types"

const toolTitles: Record<string, (p: ToolPart, agentName: (id: string) => string) => string> = {
  route_to_agent: (p, agentName) => `Route to ${agentName(String(p.input.agent))}`,
  select_workspace: (p) => `Select workspace${p.output ? ` · ${(p.output as { workspace?: string }).workspace}` : ""}`,
  search_ci_runs: () => "Search CI runs",
  search_codebase: () => "Search codebase",
  query_traces: () => "Query traces",
  fetch_pull_request: () => "Fetch pull request",
  read_file: () => "Read file",
}

function Part({ part, streaming, links }: { part: MessagePart; streaming: boolean; links: FileLinks }) {
  const { agents, inbox } = useStore()
  const agentName = (id: string) => agents.items.find((a) => a.id === id)?.name ?? id
  switch (part.type) {
    case "request": {
      // The same card Inbox shows. Deciding in either place settles both.
      const item = inbox.find((i) => i.id === part.itemId)
      return item && isRequest(item) ? <RequestView item={item} headingLevel={2} /> : null
    }
    case "text":
      // A path the agent wrote as code opens that file, and a mention of the thread's pull request opens the Git view at it.
      return (
        <MessageResponse isAnimating={streaming} inlineCode={links.inlineCode}>
          {links.mark(part.text)}
        </MessageResponse>
      )
    case "reasoning":
      return (
        <Reasoning duration={part.duration} isStreaming={streaming && !part.duration}>
          <ReasoningTrigger />
          <ReasoningContent>{part.text}</ReasoningContent>
        </Reasoning>
      )
    case "tool": {
      // The files the call was about, so they can be opened without unfolding it.
      const files = links.refsIn(part.input)
      const pulls = part.state === "output-available" ? links.pullRequestsIn(part.input, part.output) : []
      return (
        <div className="space-y-1.5">
          <Tool defaultOpen={part.state === "output-error"} className="mb-0">
            <ToolHeader
              type="dynamic-tool"
              toolName={part.name}
              title={toolTitles[part.name]?.(part, agentName) ?? part.name}
              state={part.state}
            />
            <ToolContent>
              <ToolInput input={part.input} />
              <ToolOutput output={part.output} errorText={part.errorText} />
            </ToolContent>
          </Tool>
          {pulls.length > 0 && (
            <ul aria-label="Pull requests in this call" className="flex flex-wrap gap-1.5">
              {pulls.map((n) => (
                <li key={n}>
                  <FileLink title={`Show pull request #${n} in the Git view`} onClick={() => links.openPullRequest(n)} className="flex items-center gap-1.5 font-sans text-xs">
                    <GitPullRequestIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                    PR #{n}
                  </FileLink>
                </li>
              ))}
            </ul>
          )}
          {files.length > 0 && (
            <ul aria-label="Files in this call" className="flex flex-wrap gap-1.5">
              {files.map(({ text, ref }) => (
                <li key={`${ref.rootId}:${ref.path}`}>
                  <FileLink title={`Open ${ref.path}`} onClick={() => links.open(ref)} className="flex items-center gap-1.5 text-xs">
                    <FileTypeGlyph name={ref.path} aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                    {text}
                  </FileLink>
                </li>
              ))}
            </ul>
          )}
        </div>
      )
    }
  }
}

function AssistantMessage({ message, streaming, links }: { message: ChatMessage; streaming: boolean; links: FileLinks }) {
  const { agents } = useStore()
  const triage = agents.items.find((a) => a.id === "triage")
  const text = message.parts.flatMap((p) => (p.type === "text" ? [p.text] : [])).join("\n\n")
  return (
    <Message from="assistant">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        {triage && <AgentAvatar name={triage.name} color={triage.color} photo={triage.photo} size="sm" />}
        {triage?.name ?? "Triage"}
      </div>
      <MessageContent className="w-full">
        {message.parts.length === 0 ? (
          <Shimmer className="text-sm">Triaging your request…</Shimmer>
        ) : (
          message.parts.map((p, i) => <Part key={i} part={p} streaming={streaming && i === message.parts.length - 1} links={links} />)
        )}
      </MessageContent>
      {!streaming && text && (
        <MessageActions className="opacity-0 transition-opacity group-hover:opacity-100">
          <MessageAction tooltip="Copy" onClick={() => navigator.clipboard?.writeText(text)}>
            <CopyIcon className="size-3.5" />
          </MessageAction>
          <MessageAction tooltip="Retry">
            <RefreshCcwIcon className="size-3.5" />
          </MessageAction>
          <MessageAction tooltip="Good response">
            <ThumbsUpIcon className="size-3.5" />
          </MessageAction>
          <MessageAction tooltip="Bad response">
            <ThumbsDownIcon className="size-3.5" />
          </MessageAction>
        </MessageActions>
      )}
    </Message>
  )
}

export function MessageList() {
  const { activeThread, status } = useStore()
  const links = useFileLinks(activeThread)
  if (!activeThread) return null
  const last = activeThread.messages[activeThread.messages.length - 1]
  const busy = status === "streaming" || status === "submitted"

  return (
    <Conversation className="flex-1">
      <ConversationContent className="mx-auto w-full max-w-3xl gap-6 px-4 py-6">
        {activeThread.messages.map((m) =>
          m.role === "user" ? (
            <Message key={m.id} from="user">
              <MessageContent>
                {m.parts.map((p, i) => (p.type === "text" ? <p key={i} className="whitespace-pre-wrap">{p.text}</p> : null))}
              </MessageContent>
            </Message>
          ) : (
            <AssistantMessage key={m.id} message={m} streaming={busy && m.id === last?.id} links={links} />
          ),
        )}
        {status === "submitted" && last?.role === "user" && (
          <Message from="assistant">
            <Shimmer className="text-sm">Triaging your request…</Shimmer>
          </Message>
        )}
      </ConversationContent>
      <ConversationScrollButton />
    </Conversation>
  )
}
