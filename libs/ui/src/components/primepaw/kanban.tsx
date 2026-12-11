import { CheckCircle2Icon, CircleSlashIcon, PlusIcon, type LucideIcon } from "lucide-react"
import * as React from "react"

import { cn } from "@ui/lib/utils"
import { Badge } from "@ui/components/ui/badge"
import { Button } from "@ui/components/ui/button"
import { Input } from "@ui/components/ui/input"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/ui/tooltip"
import { AgentAvatar } from "@ui/components/primepaw/agent-avatar"

export interface KanbanCardProps extends Omit<React.ComponentProps<"article">, "title"> {
  title: React.ReactNode
  labels?: string[]
  /** Tracker id, shown in mono: `PAW-84`, `#1436`. */
  ticket?: string
  /** Relative time, already formatted: "2m", "3h". */
  updated?: string
  agent?: { name: string; color?: string; photo?: string }
  /** The agent is working on this card: `info` left edge and a pulsing dot on the avatar. */
  active?: boolean
  /** In the Merge column: a `success` check. */
  ready?: boolean
  /** Being dragged: 40% opacity. */
  dragging?: boolean
  /**
   * The agent is stopped on a person: `warning` left edge and a "Needs you" link
   * to the request. Give `href` or `onClick` to open it.
   */
  needsYou?: { icon?: React.ReactNode; label?: string; href?: string; onClick?: React.MouseEventHandler<HTMLAnchorElement> }
  /** A person stopped the task. Agents leave the card alone until it is moved. */
  stopped?: boolean
  /** Ringed, to point at the card after arriving from somewhere else. */
  highlighted?: boolean
}

/** One card on a factory board. Spread drag handlers onto it; it is `draggable` by default. */
export function KanbanCard({
  title,
  labels = [],
  ticket,
  updated,
  agent,
  active,
  ready,
  dragging,
  needsYou,
  stopped,
  highlighted,
  className,
  ...props
}: KanbanCardProps) {
  return (
    <article
      draggable
      data-slot="kanban-card"
      data-highlighted={highlighted ? "" : undefined}
      className={cn(
        "group cursor-grab space-y-2 rounded-lg border bg-card p-3 shadow-xs transition hover:border-ring/50 active:cursor-grabbing",
        dragging && "opacity-40",
        active && "border-l-2 border-l-info",
        needsYou && "border-l-2 border-l-warning",
        highlighted && "border-ring ring-3 ring-ring/50",
        className,
      )}
      {...props}
    >
      <div className="flex items-start gap-2">
        <p className="min-w-0 flex-1 text-sm leading-snug">{title}</p>
        {ready && <CheckCircle2Icon className="size-4 shrink-0 text-success" aria-label="Ready" />}
      </div>
      {needsYou && (
        <a
          href={needsYou.href}
          onClick={needsYou.onClick}
          draggable={false}
          className="-mx-1 flex w-fit items-center gap-1.5 rounded-md px-1 py-0.5 text-xs font-medium outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {needsYou.icon}
          {needsYou.label ?? "Needs you"}
        </a>
      )}
      {stopped && (
        <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <CircleSlashIcon aria-hidden className="size-3.5" />
          Stopped
        </p>
      )}
      {labels.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {labels.map((l) => (
            <Badge key={l} variant="outline" className="h-5 px-1.5 text-[11px] font-normal">
              {l}
            </Badge>
          ))}
        </div>
      )}
      {(ticket || updated || agent) && (
        <footer className="flex items-center gap-2 text-xs text-muted-foreground">
          {ticket && <code className="text-[11px]">{ticket}</code>}
          {updated && <span className="ml-auto tabular-nums">{updated}</span>}
          {agent && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className={cn("inline-flex", !updated && "ml-auto")}>
                  <AgentAvatar name={agent.name} color={agent.color} photo={agent.photo} size="sm" active={active} />
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {agent.name}
                {active ? " is working on this" : ""}
              </TooltipContent>
            </Tooltip>
          )}
        </footer>
      )}
    </article>
  )
}

export interface KanbanColumnProps extends Omit<React.ComponentProps<"section">, "title"> {
  title: string
  icon?: LucideIcon
  /** Card count badge. Defaults to the number of children. */
  count?: number
  /** Short explanation shown in a tooltip on the "?" after the count. */
  hint?: React.ReactNode
  /** Highlight while a card is dragged over. */
  dropTarget?: boolean
  /** Shown when there are no cards. */
  emptyText?: string
  /** Footer slot, usually `KanbanAddCard`. */
  footer?: React.ReactNode
}

/** A column on a factory board (Todo → Plan → Implement → Review → Test → Merge). */
export function KanbanColumn({
  title,
  icon: ColumnIcon,
  count,
  hint,
  dropTarget,
  emptyText = "No cards",
  footer,
  children,
  className,
  ...props
}: KanbanColumnProps) {
  const items = React.Children.toArray(children)
  return (
    <section
      data-slot="kanban-column"
      aria-label={title}
      className={cn(
        "flex w-72 shrink-0 flex-col rounded-xl border bg-muted/40 transition-colors",
        dropTarget && "border-primary/60 bg-primary/5",
        className,
      )}
      {...props}
    >
      <header className="flex items-center gap-2 px-3 pt-3 pb-2">
        {ColumnIcon && <ColumnIcon className="size-4 text-muted-foreground" />}
        <h2 className="text-sm font-semibold">{title}</h2>
        <Badge variant="secondary" className="h-5 px-1.5 font-normal tabular-nums">
          {count ?? items.length}
        </Badge>
        {hint && (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="ml-auto cursor-help text-xs text-muted-foreground">?</span>
            </TooltipTrigger>
            <TooltipContent className="max-w-60">{hint}</TooltipContent>
          </Tooltip>
        )}
      </header>
      <ol className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2">
        {items.length > 0 ? (
          items.map((child, i) => <li key={(React.isValidElement(child) && child.key) || i}>{child}</li>)
        ) : (
          <li className="rounded-lg border border-dashed p-4 text-center text-xs text-muted-foreground">{emptyText}</li>
        )}
      </ol>
      {footer}
    </section>
  )
}

export interface KanbanAddCardProps {
  onAdd: (title: string) => void
  placeholder?: string
}

/** "Add card" button that turns into a one-line form. */
export function KanbanAddCard({ onAdd, placeholder = "Card title" }: KanbanAddCardProps) {
  const [open, setOpen] = React.useState(false)
  const [title, setTitle] = React.useState("")
  if (!open)
    return (
      <Button variant="ghost" size="sm" className="m-2 mt-0 justify-start text-muted-foreground" onClick={() => setOpen(true)}>
        <PlusIcon /> Add card
      </Button>
    )
  return (
    <form
      className="m-2 mt-0 space-y-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (title.trim()) onAdd(title.trim())
        setTitle("")
        setOpen(false)
      }}
    >
      <Input
        autoFocus
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
        placeholder={placeholder}
        aria-label="Card title"
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={!title.trim()}>
          Add
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
