# Switch

An on/off toggle that takes effect immediately: turning a factory or MCP server on or off.

- Default is 32×18.4px with a 16px thumb; `sm` is 24×14px.
- On: `primary` track. Off: 80% `input` track in dark themes, `input` in Light Modern.
- The thumb is `primary-foreground` when on and `foreground` when off (dark themes); it is `background` in Light Modern.
- Always give it a visible label or `aria-label`. Use a Checkbox in forms that are saved later.

From `libs/ui/src/components/ui/switch.tsx` in `@primepaw/ui`: `Switch`.
