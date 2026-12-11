import {
  CircleDashedIcon,
  CodeIcon,
  EyeIcon,
  FactoryIcon,
  FlaskConicalIcon,
  GitMergeIcon,
  ListTodoIcon,
  PauseCircleIcon,
  PlusIcon,
  type LucideIcon,
} from "lucide-react"
import { useEffect, useRef, useState } from "react"
import {
  Button,
  cn,
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
  EntityIcon,
  IconPicker,
  Input,
  KanbanAddCard,
  KanbanCard,
  KanbanColumn,
  PageHeader,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Switch,
} from "@primepaw/ui"

import { InboxKindIcon } from "@/components/inbox/request-card"
import { ConfirmDelete } from "@/components/manage/confirm-delete"
import { cardState, inboxHref } from "@/data/inbox"
import { useStore } from "@/data/store"
import { useCreateFactory } from "@/data/use-create-factory"
import { uid } from "@/lib/id"
import { factoryColumns, type Factory, type FactoryCard, type FactoryColumn } from "@/data/types"
import { navigate } from "@/lib/router"
import { relativeTime } from "@/lib/time"

const columnMeta: Record<FactoryColumn, { label: string; icon: LucideIcon; hint: string }> = {
  todo: { label: "Todo", icon: ListTodoIcon, hint: "Pulled from the workspace's tracker" },
  plan: { label: "Plan", icon: CircleDashedIcon, hint: "Planner writes the implementation plan" },
  implement: { label: "Implement", icon: CodeIcon, hint: "Coder works in a worktree" },
  review: { label: "Review", icon: EyeIcon, hint: "Reviewer checks the diff" },
  test: { label: "Test", icon: FlaskConicalIcon, hint: "Tester runs and writes tests" },
  merge: { label: "Merge", icon: GitMergeIcon, hint: "Ready to merge" },
}

export function FactoriesPage({ id, cardId }: { id?: string; cardId?: string }) {
  const { factories } = useStore()
  const createFactory = useCreateFactory()
  const factory = factories.items.find((f) => f.id === id)

  useEffect(() => {
    if (!factory && factories.items[0]) navigate({ name: "factories", id: factories.items[0].id }, { replace: true })
  }, [factory, factories.items])

  if (!factory) {
    return (
      <div className="flex h-svh flex-col">
        <PageHeader>
          <h1 className="text-sm font-medium">Factories</h1>
        </PageHeader>
        <Empty className="flex-1">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <FactoryIcon />
            </EmptyMedia>
            <EmptyTitle>No factories yet</EmptyTitle>
            <EmptyDescription>A factory runs agents through a board of work, from Todo to Merge.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button onClick={createFactory}>
              <PlusIcon /> New factory
            </Button>
          </EmptyContent>
        </Empty>
      </div>
    )
  }

  return <FactoryView key={factory.id} factory={factory} cardId={cardId} />
}

function FactoryView({ factory, cardId }: { factory: Factory; cardId?: string }) {
  const { factories, workspaces, inbox } = useStore()
  const patch = (p: Partial<Factory>) => factories.update(factory.id, p)
  const workspace = workspaces.items.find((w) => w.id === factory.workspaceId)
  const states = factory.cards.map((c) => cardState(inbox, factory.id, c))
  const active = states.filter((s) => s.active).length
  const waiting = states.filter((s) => s.request).length

  return (
    <div className="flex h-svh flex-col overflow-hidden">
      <PageHeader className="h-auto min-h-12 flex-wrap gap-y-2 py-2">
        {/* The visible title is the editable name below. */}
        <h1 className="sr-only">{factory.name || "Untitled factory"}</h1>
        <div className="flex min-w-0 items-center gap-2">
          <IconPicker icon={factory.icon} color={factory.color} onChange={patch} size="md" />
          <Input
            value={factory.name}
            onChange={(e) => patch({ name: e.target.value })}
            aria-label="Factory name"
            className="h-8 w-48 border-transparent bg-transparent px-1.5 text-sm font-medium shadow-none hover:border-input focus-visible:border-input dark:bg-transparent"
          />
        </div>

        <Select value={factory.workspaceId} onValueChange={(workspaceId) => patch({ workspaceId })}>
          <SelectTrigger size="sm" className="h-8 gap-2 border-transparent shadow-none hover:border-input" aria-label="Workspace">
            {workspace && <EntityIcon icon={workspace.icon} color={workspace.color} size="sm" />}
            <SelectValue placeholder="Choose workspace" />
          </SelectTrigger>
          <SelectContent>
            {workspaces.items.map((w) => (
              <SelectItem key={w.id} value={w.id}>
                {w.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="ml-auto flex items-center gap-3">
          <span className="hidden text-xs text-muted-foreground sm:inline tabular-nums">
            {factory.cards.length} cards · {active} in progress
            {waiting > 0 && ` · ${waiting} need you`}
          </span>
          <label className="flex items-center gap-2 rounded-full border px-2.5 py-1 text-xs font-medium">
            <span className={cn("size-1.5 rounded-full", factory.enabled ? "bg-success animate-pulse" : "bg-muted-foreground/50")} />
            {factory.enabled ? "Running" : "Paused"}
            <Switch checked={factory.enabled} onCheckedChange={(enabled) => patch({ enabled })} aria-label="Factory on/off" />
          </label>
          <ConfirmDelete
            noun="factory"
            name={factory.name}
            onConfirm={() => {
              factories.remove(factory.id)
              navigate({ name: "factories" }, { replace: true })
            }}
          />
        </div>
      </PageHeader>

      {!factory.enabled && (
        <div className="flex items-center gap-2 border-b bg-warning/10 px-4 py-2 text-xs text-foreground">
          <PauseCircleIcon className="size-4 text-warning" />
          This factory is paused. Agents won't pick up or advance cards until you turn it on.
        </div>
      )}

      <Board factory={factory} cardId={cardId} />
    </div>
  )
}

function Board({ factory, cardId }: { factory: Factory; cardId?: string }) {
  const { moveCard, factories } = useStore()
  const [dragId, setDragId] = useState<string | null>(null)
  const [target, setTarget] = useState<{ column: FactoryColumn; beforeId?: string } | null>(null)

  const drop = () => {
    if (dragId && target) moveCard(factory.id, dragId, target.column, target.beforeId)
    setDragId(null)
    setTarget(null)
  }

  const addCard = (title: string) =>
    factories.update(factory.id, (f) => ({
      cards: [...f.cards, { id: `card-${uid()}`, title, column: "todo", labels: [], updatedAt: Date.now() }],
    }))

  return (
    <div className={cn("min-h-0 flex-1 overflow-x-auto", !factory.enabled && "opacity-75 saturate-50")}>
      <div className="flex h-full min-w-max gap-3 p-3">
        {factoryColumns.map((col) => {
          const meta = columnMeta[col]
          const cards = factory.cards.filter((c) => c.column === col)
          const isTarget = target?.column === col
          return (
            <KanbanColumn
              key={col}
              title={meta.label}
              icon={meta.icon}
              hint={meta.hint}
              count={cards.length}
              dropTarget={isTarget && !!dragId}
              footer={col === "todo" && <KanbanAddCard onAdd={addCard} placeholder="What should the factory build?" />}
              onDragOver={(e) => {
                // Cards stop propagation, so this only fires over empty column space → drop at the end.
                e.preventDefault()
                if (target?.column !== col || target.beforeId) setTarget({ column: col })
              }}
              onDrop={(e) => {
                e.preventDefault()
                drop()
              }}
            >
              {cards.map((c) => (
                <div
                  key={c.id}
                  onDragOver={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    if (c.id !== dragId) setTarget({ column: col, beforeId: c.id })
                  }}
                  onDrop={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    drop()
                  }}
                >
                  {target?.beforeId === c.id && dragId && <div className="mb-2 h-0.5 rounded-full bg-primary" />}
                  <BoardCard
                    card={c}
                    factoryId={factory.id}
                    highlighted={cardId === c.id}
                    dragging={dragId === c.id}
                    onDragStart={() => setDragId(c.id)}
                    onDragEnd={() => {
                      setDragId(null)
                      setTarget(null)
                    }}
                  />
                </div>
              ))}
              {isTarget && !target?.beforeId && dragId && <div key="drop-indicator" className="h-0.5 rounded-full bg-primary" />}
            </KanbanColumn>
          )
        })}
      </div>
    </div>
  )
}

function BoardCard({
  card,
  factoryId,
  highlighted,
  dragging,
  onDragStart,
  onDragEnd,
}: {
  card: FactoryCard
  factoryId: string
  /** Arrived here from Inbox: ring the card and bring it into view. */
  highlighted: boolean
  dragging: boolean
  onDragStart: () => void
  onDragEnd: () => void
}) {
  const { agents, inbox } = useStore()
  const agent = agents.items.find((a) => a.id === card.agentId)
  const { request, active } = cardState(inbox, factoryId, card)
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    if (highlighted) ref.current?.scrollIntoView({ block: "nearest", inline: "center" })
  }, [highlighted])
  return (
    <KanbanCard
      ref={ref}
      title={card.title}
      labels={card.labels}
      ticket={card.ticket}
      updated={relativeTime(card.updatedAt)}
      agent={agent}
      active={active}
      needsYou={request && { icon: <InboxKindIcon kind={request.kind} className="size-3.5" />, href: inboxHref(request) }}
      stopped={card.stopped}
      highlighted={highlighted}
      ready={card.column === "merge" && !request && !card.stopped}
      dragging={dragging}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move"
        e.dataTransfer.setData("text/plain", card.id)
        onDragStart()
      }}
      onDragEnd={onDragEnd}
    />
  )
}
