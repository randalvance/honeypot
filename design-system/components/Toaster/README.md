# Toaster

A short message at the edge of the window, for something that happened while you were looking elsewhere or for a few seconds of Undo. Sonner, themed.

- Mount `Toaster` once and call `toast(title, { description, action })` from anywhere. It follows the theme's appearance and uses the `popover` surface, `border` and `radius`.
- The title is 13px medium, the description `muted-foreground`. An action is a small `primary` button: "Undo" after a decision in Inbox (five seconds), "View" when a new request arrives while you are on another page (eight seconds).
- Only a new "Needs you" item earns a toast. Updates raise the unread dot on Inbox and stay quiet.
- Toasts sit bottom right. On pages with the composer they move to the top right, clear of it.
- Don't use a toast for a decision that happens inside a thread: Undo is on the card there.

From `libs/ui/src/components/ui/sonner.tsx` in `@primepaw/ui`: `Toaster`, `toast`.
