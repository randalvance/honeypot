# DropdownMenu

A menu of actions on a thing, opened from a ghost icon button (thread actions, agent actions).

- Panel: `popover`, `radius-lg`, 4px padding, `shadow-md` plus a 10% hairline ring, at least 128px wide.
- Items are 14px with 4px × 6px padding and a 16px leading icon. Hover is `accent` and `accent-foreground`. Shortcuts sit right in `muted-foreground`.
- Put a destructive item last, after a separator. It is `destructive` text and turns to a destructive tint on hover.
- It is a Radix menu in a portal, aligned to its `DropdownMenuTrigger`. The preview holds it open.

From `libs/ui/src/components/ui/dropdown-menu.tsx` in `@primepaw/ui`: `DropdownMenu`, `DropdownMenuTrigger`, `DropdownMenuContent`, `DropdownMenuItem`, `DropdownMenuLabel`, `DropdownMenuShortcut`, `DropdownMenuSeparator`, `DropdownMenuSub` and the rest.
