# ResizeHandle

The edge between two panels, for dragging one of them wider or narrower. The thread uses it between the conversation and the Files panel.

- A 1px `border` line with an 8px grab area and a column-resize cursor. It turns `ring` on hover, on focus and while dragging.
- It sets one panel's width in px, between `min` and `max`. `panel` says which side that panel is on.
- A double-click, or Enter, goes back to `defaultValue`.
- It takes focus. Left and Right resize by 16px, Home and End jump to the limits, and it reports its value as a separator does.
- Keep the width where the person will find it again: the Files panel keeps one width across threads, from 240px to 480px, starting at 300px.

From `libs/ui/src/components/primepaw/resize-handle.tsx` in `@primepaw/ui`: `ResizeHandle`.
