# TabStrip

A row of document tabs in the style of an editor: one tab per thing you have open, in an order you choose. A thread uses it for its conversation and the files opened from it. For switching between two to four fixed views of one thing, use `Tabs`.

- The strip is 36px on `sidebar`, with a hairline under it. Tabs are 13px, `muted-foreground`, each up to 256px wide with a 14px leading icon and a hairline on the right.
- The active tab sits on `background` with a 1px `primary` line across its top and no hairline under it, so it joins the panel below.
- `preview: true` sets the label in italics: a tab that the next thing you look at will replace. A double-click, or Enter, keeps it (`onKeep`).
- `indicator` marks a tab without a word. `activity` is a 6px `info` dot: something changed while you were elsewhere, so clear it when the tab is visited. `needs-you` is a `warning` alert icon: something in it waits on you, so keep it until that is settled. Both are named for assistive technology (`indicatorLabel`).
- A tab with `closable: false` has no × and is left alone by Close others and Close all. On a closable, inactive tab the indicator sits where the × goes until you point at it.
- `hint` adds dimmed text after the label, to tell two tabs with the same name apart by their folder.
- Drag a tab to reorder; a 2px `primary` line shows where it will land. The tab's menu (right-click, Shift+F10) has Close, Close others, Close all, Move left and Move right, after any `actions` of its own. Each group appears only when its handler is passed.
- Arrow keys move between tabs and select as they go. Delete closes the tab. The strip scrolls sideways when the tabs don't fit, and keeps the active one in view.

From `libs/ui/src/components/primepaw/tab-strip.tsx` in `@primepaw/ui`: `TabStrip`, `TabStripPanel`, `tabStripIds`.
