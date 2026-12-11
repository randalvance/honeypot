import type { ToolUIPart } from "ai"
import type { IconName } from "@primepaw/ui"

/* ── Shared building blocks (used by both workspaces and agents) ───────── */

export interface Skill {
  id: string
  name: string
  /** One line. Agents read this to decide when to load the skill. */
  description: string
  /** The skill body (SKILL.md), in Markdown. */
  instructions: string
  /** Built-in skills ship with the app and can't be deleted. */
  source: "built-in" | "custom"
}

export type McpTransport = "stdio" | "http"
export type McpStatus = "connected" | "disconnected" | "error"

export interface KeyValue {
  key: string
  value: string
  /** Masked in the UI. */
  secret?: boolean
}

export interface McpTool {
  name: string
  description: string
}

export interface McpServer {
  id: string
  name: string
  description: string
  transport: McpTransport
  /** stdio: the command and its arguments. */
  command?: string
  args?: string[]
  /** http: the server URL. */
  url?: string
  /** stdio: environment variables. http: request headers. */
  env: KeyValue[]
  /** Globally disabled servers can't be used by any workspace or agent. */
  enabled: boolean
  status: McpStatus
  lastError?: string
  /** Tools the server advertised on its last connection. */
  tools: McpTool[]
}

export interface MemoryItem {
  id: string
  text: string
  createdAt: number
  /** Who added it: the user, or an agent that learned it. */
  source: "user" | "agent"
}

/** Fields both workspaces and agents carry; edited with the same components. */
export interface Capabilities {
  skillIds: string[]
  mcpServerIds: string[]
  memory: MemoryItem[]
}

export interface Model {
  id: string
  name: string
}

/* ── Workspaces ───────────────────────────────────────────────────────── */

export type TrackerKind = "github" | "jira" | "linear"

export interface TrackerLink {
  kind: TrackerKind
  /** `owner/repo` for GitHub, project key for Jira/Linear. */
  project: string
  url: string
}

export interface Workspace extends Capabilities {
  id: string
  name: string
  icon: IconName
  color: string
  folders: string[]
  instructions: string
  tracker: TrackerLink | null
}

/* ── Agents ───────────────────────────────────────────────────────────── */

export interface Agent extends Capabilities {
  id: string
  name: string
  description: string
  /** Data URL or image URL; falls back to initials. */
  photo?: string
  color: string
  modelId: string
  systemPrompt: string
  /** Built-in agents (Triage) can't be deleted. */
  builtIn?: boolean
}

/* ── Factories ────────────────────────────────────────────────────────── */

export const factoryColumns = ["todo", "plan", "implement", "review", "test", "merge"] as const
export type FactoryColumn = (typeof factoryColumns)[number]

export interface FactoryCard {
  id: string
  title: string
  column: FactoryColumn
  /** Ticket reference from the workspace's tracker, e.g. `#1412` or `PAW-88`. */
  ticket?: string
  agentId?: string
  labels: string[]
  /** Agent is actively working on it. */
  active?: boolean
  /** A person stopped the task. Agents leave the card alone until it is moved. */
  stopped?: boolean
  updatedAt: number
}

export interface Factory {
  id: string
  name: string
  icon: IconName
  color: string
  enabled: boolean
  workspaceId: string
  cards: FactoryCard[]
}

/* ── Threads (Triage chat) ────────────────────────────────────────────── */

export type TextPart = { type: "text"; text: string }
export type ReasoningPart = { type: "reasoning"; text: string; duration?: number }
export type ToolPart = {
  type: "tool"
  /** Tool name, e.g. `route_to_agent`. */
  name: string
  state: ToolUIPart["state"]
  input: Record<string, unknown>
  output?: unknown
  errorText?: string
}

/** A request the agent is stopped on, shown as a card. The item lives in Inbox; this points at it. */
export type RequestPart = { type: "request"; itemId: string }

export type MessagePart = TextPart | ReasoningPart | ToolPart | RequestPart

export interface ChatMessage {
  id: string
  role: "user" | "assistant"
  parts: MessagePart[]
  createdAt: number
}

export type ThreadStatus = "idle" | "running" | "needs-input" | "done" | "error"

export interface Thread {
  id: string
  title: string
  /** Workspace Triage chose for this thread (unset until it decides). */
  workspaceId?: string
  status: ThreadStatus
  /** Agents the Triage agent has routed work to. */
  routedTo: string[]
  updatedAt: number
  pinned?: boolean
  /** A person stopped the task from a request. */
  stopped?: boolean
  /** The worktree an agent made for this thread. The thread's Files panel shows what is in it. */
  worktree?: ThreadWorktree
  messages: ChatMessage[]
}

export interface ThreadWorktree {
  branch: string
  /** The workspace folder it is a copy of. */
  folder: string
  /** `removed` once the branch has merged and the copy was cleaned up. */
  state: "active" | "removed"
}

/** An editor on your machine that "Open in …" can hand a file to. */
export interface Editor {
  id: string
  name: string
}

/* ── Inbox ────────────────────────────────────────────────────────────── */

/** The three things an agent can stop on. */
export type RequestKind = "question" | "approval" | "blocker"

/** Everything Inbox lists: the three requests, plus updates that need no action. */
export type InboxKind = RequestKind | "update"

/**
 * Where a request is in its life.
 * - `open`: waiting on you.
 * - `undo`: you decided; it is held back for a few seconds so you can take it back.
 * - `sending`: on its way to the agent.
 * - `failed`: it didn't reach the agent. Your decision is kept.
 * - `answered`: the agent has it. The card is a read-only record.
 * - `withdrawn`: the thing it was about went away before you decided.
 */
export type RequestState = "open" | "undo" | "sending" | "failed" | "answered" | "withdrawn"

export interface RequestOption {
  id: string
  label: string
  /** One line on what picking this means: the trade-off the agent should spell out. */
  description?: string
}

export interface RequestQuestion {
  id: string
  prompt: string
  /** `single`: pick one. `multi`: pick any. `text`: free text only. */
  type: "single" | "multi" | "text"
  /** For `single` and `multi`. */
  options?: RequestOption[]
}

/** One question's answer. With options picked, `text` is extra context; with none, it is the answer. */
export interface RequestAnswer {
  optionIds: string[]
  text: string
}

/** Answers by question id. */
export type RequestAnswers = Record<string, RequestAnswer>

export type CheckStatus = "passed" | "failed" | "running" | "skipped"

export interface MergeCheck {
  name: string
  status: CheckStatus
  /** Already formatted: "2m 14s". */
  duration?: string
}

/** What a merge would land. */
export interface MergeInfo {
  /** The branch being merged. */
  branch: string
  /** The branch it merges into. */
  base?: string
  commits?: number
  files: number
  additions: number
  deletions: number
  checks?: MergeCheck[]
  /** The files that changed most, largest first. */
  changes?: { path: string; additions: number; deletions: number }[]
}

/** Where an Inbox item came from. */
export type InboxSource =
  | { type: "thread"; threadId: string }
  | { type: "card"; factoryId: string; cardId: string }
  | { type: "factory"; factoryId: string }
  | { type: "mcp"; mcpServerId: string }

/** What you decided on a request. */
export type Decision =
  | { type: "answer"; answers: RequestAnswers }
  /** Typed into the thread's composer instead of the card. */
  | { type: "reply"; text: string }
  | { type: "approve" }
  | { type: "request-changes"; note: string }
  | { type: "allow" }
  | { type: "deny" }
  /** A retry got through, on this attempt. */
  | { type: "retried"; attempts: number }
  /** Fixed where the problem lives, such as the MCP server's page. */
  | { type: "fixed" }
  | { type: "stop" }

interface InboxBase {
  id: string
  /** The ask, or the outcome, in one line. */
  title: string
  source: InboxSource
  workspaceId?: string
  agentId?: string
  /** Names the source when it can't be looked up any more, such as a merged card: "PAW-79". */
  sourceLabel?: string
  createdAt: number
}

interface RequestBase extends InboxBase {
  status: RequestState
  decision?: Decision
  decidedAt?: number
  /** While `undo`: when the decision is sent. */
  undoUntil?: number
  sendError?: string
  withdrawnReason?: string
  /** Mock-only: scripted failures, so the failure states can be seen. */
  script?: { failFirstSend?: boolean; failNextRetry?: boolean; retryError?: string }
}

export interface QuestionItem extends RequestBase {
  kind: "question"
  /** Context shown above the questions, in Markdown. */
  body?: string
  questions: RequestQuestion[]
}

export type ApprovalSubject =
  | { type: "plan"; plan: string }
  | { type: "merge"; merge: MergeInfo }
  | {
      type: "tool"
      name: string
      title: string
      input: Record<string, unknown>
      /** Who is asking and why, shown next to Allow and Deny. */
      reason: string
      /** Set once an allowed call has run. */
      output?: unknown
    }

export interface ApprovalItem extends RequestBase {
  kind: "approval"
  subject: ApprovalSubject
  /** 2 and up when the agent revised after "Request changes". */
  revision?: number
}

export interface BlockerItem extends RequestBase {
  kind: "blocker"
  /** What went wrong, in a sentence or two. */
  body: string
  error?: string
  /** Everything this one failure is holding up. */
  blocking?: InboxSource[]
  /** Attempts so far, counting the first failure. */
  attempts: number
  lastAttemptAt?: number
  retrying?: boolean
  /** Where the fix lives when it isn't in Inbox. */
  fix?: { label: string; href: string }
}

export type UpdateOutcome = "finished" | "merged" | "recovered" | "drained" | "paused"

export interface UpdateItem extends InboxBase {
  kind: "update"
  outcome: UpdateOutcome
  body: string
  read: boolean
}

export type RequestItem = QuestionItem | ApprovalItem | BlockerItem
export type InboxItem = RequestItem | UpdateItem

export const inboxTabs = ["needs", "updates", "done"] as const
export type InboxTab = (typeof inboxTabs)[number]
