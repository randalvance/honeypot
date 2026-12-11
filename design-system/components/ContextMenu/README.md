# ContextMenu

The menu a right-click opens on a row or a tab. It looks and reads like `DropdownMenu`, and opens where the pointer is.

- Panel: `popover`, `radius-lg`, 4px padding, `shadow-md` plus a 10% hairline ring.
- Items are 14px with a 16px leading icon. Hover is `accent` and `accent-foreground`. A destructive item goes last, after a separator.
- A right-click menu is easy to miss and has no touch equivalent, so give the same actions a visible home too: a "…" button on the row. `MenuActionItems` renders one list of actions into either menu.
- From the keyboard it opens with Shift+F10 or the Menu key. `FileTree` and `TabStrip` send that as a `contextmenu` event, because browsers on macOS don't.

From `libs/ui/src/components/ui/context-menu.tsx` in `@primepaw/ui`: `ContextMenu`, `ContextMenuTrigger`, `ContextMenuContent`, `ContextMenuItem`, `ContextMenuSeparator` and the rest. `MenuActionItems` is in `primepaw/menu-actions.tsx`.
