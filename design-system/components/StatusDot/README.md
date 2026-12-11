# StatusDot

An 8px status dot for threads and MCP servers. It always carries a label in `aria-label` and `title`.

- Thread: `running` is `info` and pulses; `needs-input` is `warning` ("Needs your input"); `done` is `success`; `error` is `destructive`; `idle` is 40% `muted-foreground`.
- MCP server: `connected` is `success`, `disconnected` is 50% `muted-foreground`, `error` is `destructive`.
- `sm` (6px) is for sidebar badges, such as the dot beside a running factory's count.
- Color alone never carries the meaning. Keep the label, and show the word wherever there is room.

From `libs/ui/src/components/primepaw/status-dot.tsx` in `@primepaw/ui`: `StatusDot`, `statusLabel`.
