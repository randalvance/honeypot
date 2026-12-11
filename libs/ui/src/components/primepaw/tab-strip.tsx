import { CircleAlertIcon, XIcon } from "lucide-react"
import * as React from "react"

import { cn } from "@ui/lib/utils"
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@ui/components/ui/context-menu"
import { MenuActionItems, type MenuAction } from "@ui/components/primepaw/menu-actions"

/**
 * What a tab is telling you while you look at another one.
 * - `activity`: something changed in it since you last looked. Clear it when the tab is visited.
 * - `needs-you`: it holds something that is waiting on you. Keep it until that is settled.
 */
export type TabIndicator = "activity" | "needs-you"

export interface TabStripTab {
  id: string
  label: string
  icon?: React.ReactNode
  /** Dimmed text after the label, to tell apart two tabs with the same label: a file's folder. */
  hint?: string
  indicator?: TabIndicator
  /** What the indicator means, for assistive technology: "Tester is writing". Defaults to "New activity" or "Needs you". */
  indicatorLabel?: string
  /** A temporary tab, shown in italics. The next preview replaces it unless it is kept. */
  preview?: boolean
  /** Whether the tab can be closed. Defaults to true. */
  closable?: boolean
  /** Longer text shown on hover, such as a file's path. */
  title?: string
  /** Actions of your own, shown at the top of the tab's menu. */
  actions?: MenuAction[]
}

export interface TabStripProps extends Omit<React.ComponentProps<"div">, "id" | "onDrop"> {
  /** Names the tab and panel elements. Give the same id to `TabStripPanel`. */
  id: string
  tabs: TabStripTab[]
  /** The id of the selected tab. */
  value: string
  onValueChange: (id: string) => void
  /** Makes closable tabs show a close button, and adds Close to their menu. */
  onClose?: (id: string) => void
  /** Adds "Close others" to the menu. Tabs that can't be closed should stay. */
  onCloseOthers?: (id: string) => void
  /** Adds "Close all" to the menu. Tabs that can't be closed should stay. */
  onCloseAll?: () => void
  /** Makes tabs draggable, and adds "Move left" and "Move right" to the menu. Called with every tab id in the new order. */
  onReorder?: (ids: string[]) => void
  /** A preview tab was double-clicked: stop treating it as a preview. */
  onKeep?: (id: string) => void
  "aria-label": string
}

const safeId = (id: string) => id.replace(/[^a-zA-Z0-9_-]/g, (c) => `_${c.charCodeAt(0).toString(16)}`)

/** The element ids a strip gives one tab and its panel. */
// eslint-disable-next-line react-refresh/only-export-components
export function tabStripIds(stripId: string, tabId: string) {
  const key = safeId(tabId)
  return { tab: `${stripId}-tab-${key}`, panel: `${stripId}-panel-${key}` }
}

const indicatorNames: Record<TabIndicator, string> = { activity: "New activity", "needs-you": "Needs you" }

function Indicator({ tone, className }: { tone: TabIndicator; className?: string }) {
  // The two tones differ in shape as well as colour. The name is read out as part of the tab's label.
  return tone === "needs-you" ? (
    <CircleAlertIcon aria-hidden data-slot="tab-strip-indicator" data-tone={tone} className={cn("size-3.5 shrink-0 text-warning", className)} />
  ) : (
    <span aria-hidden data-slot="tab-strip-indicator" data-tone={tone} className={cn("m-[5px] size-1.5 shrink-0 rounded-full bg-info", className)} />
  )
}

/**
 * A strip of document-style tabs: closable, reorderable, with a menu on each tab and
 * an indicator for tabs that changed while you were elsewhere. It knows nothing about
 * what the tabs hold. Use `Tabs` for the two to four fixed sections of one page.
 */
export function TabStrip({
  id: stripId,
  tabs,
  value,
  onValueChange,
  onClose,
  onCloseOthers,
  onCloseAll,
  onReorder,
  onKeep,
  className,
  "aria-label": ariaLabel,
  ...props
}: TabStripProps) {
  const listRef = React.useRef<HTMLDivElement>(null)
  const [dragId, setDragId] = React.useState<string | null>(null)
  const [drop, setDrop] = React.useState<{ id: string; side: "before" | "after" } | null>(null)
  // Set when a key or menu action changes the tabs, so focus follows the selected tab.
  const refocus = React.useRef(false)

  const order = tabs.map((t) => t.id)
  const orderKey = order.join("\n")
  // The tab the Tab key lands on: the selected one, or the first if the selection isn't in the strip.
  const tabStop = order.includes(value) ? value : order[0]
  const tabElement = (id: string) => (listRef.current ? listRef.current.querySelector<HTMLElement>(`#${CSS.escape(tabStripIds(stripId, id).tab)}`) : null)

  React.useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`#${CSS.escape(tabStripIds(stripId, value).tab)}`)
    if (!el) return
    el.scrollIntoView({ block: "nearest", inline: "nearest" })
    if (refocus.current) el.focus({ preventScroll: true })
    refocus.current = false
  }, [stripId, value, orderKey])

  const select = (id: string, focus = false) => {
    if (focus) {
      refocus.current = true
      tabElement(id)?.focus()
    }
    if (id !== value) onValueChange(id)
  }

  const move = (id: string, by: -1 | 1) => {
    const from = order.indexOf(id)
    const to = from + by
    if (!onReorder || from < 0 || to < 0 || to >= order.length) return
    const next = [...order]
    next.splice(from, 1)
    next.splice(to, 0, id)
    refocus.current = true
    onReorder(next)
  }

  const close = (id: string) => {
    refocus.current = listRef.current?.contains(document.activeElement) ?? false
    onClose?.(id)
  }

  const closable = (t: TabStripTab) => Boolean(onClose) && t.closable !== false

  const menuFor = (tab: TabStripTab, index: number): MenuAction[] => {
    const own = tab.actions ?? []
    const closing: MenuAction[] = []
    if (closable(tab)) closing.push({ id: "close", label: "Close", onSelect: () => close(tab.id) })
    if (onCloseOthers)
      closing.push({
        id: "close-others",
        label: "Close others",
        disabled: !tabs.some((t) => t.id !== tab.id && t.closable !== false),
        onSelect: () => {
          refocus.current = true
          onCloseOthers(tab.id)
        },
      })
    if (onCloseAll)
      closing.push({
        id: "close-all",
        label: "Close all",
        disabled: !tabs.some((t) => t.closable !== false),
        onSelect: () => {
          refocus.current = true
          onCloseAll()
        },
      })
    const moving: MenuAction[] = onReorder
      ? [
          { id: "move-left", label: "Move left", disabled: index === 0, onSelect: () => move(tab.id, -1) },
          { id: "move-right", label: "Move right", disabled: index === tabs.length - 1, onSelect: () => move(tab.id, 1) },
        ]
      : []
    return [own, closing, moving]
      .filter((group) => group.length > 0)
      .flatMap((group, g) => group.map((action, i) => ({ ...action, separator: (g > 0 && i === 0) || action.separator })))
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>, tab: TabStripTab, index: number) => {
    if (e.target !== e.currentTarget) return
    const go = (to: number) => {
      e.preventDefault()
      select(order[(to + order.length) % order.length], true)
    }
    if (e.key === "ArrowRight") go(index + 1)
    else if (e.key === "ArrowLeft") go(index - 1)
    else if (e.key === "Home") go(0)
    else if (e.key === "End") go(order.length - 1)
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      select(tab.id)
      if (tab.preview && e.key === "Enter") onKeep?.(tab.id)
    } else if ((e.key === "Delete" || e.key === "Backspace") && closable(tab)) {
      e.preventDefault()
      close(tab.id)
    } else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      // Browsers on macOS don't open a context menu from the keyboard, so ask for one.
      e.preventDefault()
      const r = e.currentTarget.getBoundingClientRect()
      e.currentTarget.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: r.left + 12, clientY: r.bottom - 2 }))
    }
  }

  const dropAt = (targetId: string, side: "before" | "after") => {
    if (!dragId || !onReorder || dragId === targetId) return
    const next = order.filter((id) => id !== dragId)
    next.splice(next.indexOf(targetId) + (side === "after" ? 1 : 0), 0, dragId)
    if (next.join("\n") !== orderKey) onReorder(next)
  }
  const endDrag = () => {
    setDragId(null)
    setDrop(null)
  }

  return (
    <div data-slot="tab-strip" className={cn("flex h-9 shrink-0 bg-sidebar text-[13px]", className)} {...props}>
      <div
        ref={listRef}
        role="tablist"
        aria-label={ariaLabel}
        className="flex min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        onWheel={(e) => {
          if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) e.currentTarget.scrollLeft += e.deltaY
        }}
        onDragOver={(e) => {
          // Past the last tab: drop at the end.
          if (!dragId || e.target !== e.currentTarget) return
          e.preventDefault()
          const last = order[order.length - 1]
          if (drop?.id !== last || drop.side !== "after") setDrop({ id: last, side: "after" })
        }}
        onDrop={(e) => {
          if (!dragId) return
          e.preventDefault()
          if (drop) dropAt(drop.id, drop.side)
          endDrag()
        }}
      >
        {tabs.map((tab, index) => {
          const active = tab.id === value
          const ids = tabStripIds(stripId, tab.id)
          const canClose = closable(tab)
          const menu = menuFor(tab, index)
          const indicatorName = tab.indicator ? (tab.indicatorLabel ?? indicatorNames[tab.indicator]) : undefined
          // A closable tab shows its indicator where the close button goes, until you point at it.
          const inSlot = tab.indicator && canClose && !active
          const element = (
            <div
              key={tab.id}
              id={ids.tab}
              role="tab"
              // The text you can see, then what the indicator means.
              aria-label={[[tab.label, tab.hint].filter(Boolean).join(" "), indicatorName].filter(Boolean).join(", ")}
              aria-selected={active}
              aria-controls={ids.panel}
              tabIndex={tab.id === tabStop ? 0 : -1}
              title={tab.title}
              data-slot="tab-strip-tab"
              data-active={active ? "" : undefined}
              data-preview={tab.preview ? "" : undefined}
              draggable={Boolean(onReorder)}
              onClick={() => select(tab.id)}
              onDoubleClick={() => tab.preview && onKeep?.(tab.id)}
              onAuxClick={(e) => {
                if (e.button === 1 && canClose) close(tab.id)
              }}
              onKeyDown={(e) => onKeyDown(e, tab, index)}
              onDragStart={(e) => {
                if (!onReorder) return
                if (e.dataTransfer) {
                  e.dataTransfer.effectAllowed = "move"
                  e.dataTransfer.setData("text/plain", tab.label)
                }
                setDragId(tab.id)
              }}
              onDragOver={(e) => {
                if (!dragId) return
                e.preventDefault()
                const r = e.currentTarget.getBoundingClientRect()
                const side = e.clientX < r.left + r.width / 2 ? "before" : "after"
                if (drop?.id !== tab.id || drop.side !== side) setDrop({ id: tab.id, side })
              }}
              onDragEnd={endDrag}
              className={cn(
                "group/tab relative flex h-full max-w-64 shrink-0 cursor-default items-center gap-1.5 border-r border-b pr-2 pl-3 whitespace-nowrap text-muted-foreground outline-none select-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset [&_svg:not([class*='size-'])]:size-3.5 [&_svg]:shrink-0",
                active && "border-b-transparent bg-background text-foreground",
                !canClose && "pr-3",
                dragId === tab.id && "opacity-40",
              )}
            >
              {active && <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-px bg-primary" />}
              {drop?.id === tab.id && dragId !== tab.id && (
                <span aria-hidden className={cn("pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-primary", drop.side === "before" ? "left-0" : "right-0")} />
              )}
              {tab.icon}
              <span className={cn("truncate", tab.preview && "italic")}>{tab.label}</span>
              {/* The space keeps the label and hint apart as text, which is how the tab is named. */}
              {tab.hint && " "}
              {tab.hint && <span className="truncate text-xs text-muted-foreground">{tab.hint}</span>}
              {tab.indicator && !inSlot && <Indicator tone={tab.indicator} />}
              {canClose && (
                <span className="grid size-4 shrink-0 place-items-center">
                  {inSlot && tab.indicator && <Indicator tone={tab.indicator} className="m-0 group-hover/tab:hidden" />}
                  {/* A pointer shortcut only, so it isn't a button: keyboards close with Delete, and Close is in the menu. */}
                  <span
                    aria-hidden
                    data-slot="tab-strip-close"
                    onClick={(e) => {
                      e.stopPropagation()
                      close(tab.id)
                    }}
                    onDoubleClick={(e) => e.stopPropagation()}
                    className={cn(
                      "size-4 place-items-center rounded-sm hover:bg-foreground/10",
                      inSlot ? "hidden group-hover/tab:grid" : active ? "grid" : "invisible grid group-hover/tab:visible",
                    )}
                  >
                    <XIcon className="size-3" />
                  </span>
                </span>
              )}
            </div>
          )
          if (!menu.length) return element
          return (
            <ContextMenu key={tab.id}>
              <ContextMenuTrigger asChild>{element}</ContextMenuTrigger>
              <ContextMenuContent className="w-48">
                <MenuActionItems actions={menu} menu="context" />
              </ContextMenuContent>
            </ContextMenu>
          )
        })}
        <div aria-hidden className="min-w-4 flex-1 border-b" />
      </div>
    </div>
  )
}

export interface TabStripPanelProps extends React.ComponentProps<"div"> {
  /** The `id` of the `TabStrip` this panel belongs to. */
  stripId: string
  /** The id of the tab that shows this panel. */
  tabId: string
}

/** The content of one tab. Render the selected tab's panel, or keep others mounted with `hidden`. */
export function TabStripPanel({ stripId, tabId, className, ...props }: TabStripPanelProps) {
  const ids = tabStripIds(stripId, tabId)
  return <div role="tabpanel" id={ids.panel} aria-labelledby={ids.tab} data-slot="tab-strip-panel" className={cn("outline-none", className)} {...props} />
}
