# Tool

A collapsible record of one tool call: a wrench, the tool name, a status badge and a chevron.

- Bordered with `radius-md`; the header has 12px padding. The status badge is `secondary` and pill-shaped: Pending, Running (the clock pulses), Awaiting Approval (`warning`), Completed (`success`), Error (`destructive`), Denied (`warning`).
- Open, it shows "PARAMETERS" and "RESULT" overlines over 12px mono payloads on 50% `muted`. Errors use 10% `destructive` with `destructive` text.
- It is collapsed by default. Open it by default when the call failed, as the message list does.
- A call that needs a yes shows "Awaiting Approval". The Allow and Deny row is the app's (`src/components/inbox/tool-approval.tsx`), placed as the last child of `Tool`, outside `ToolContent`.
- Compose `ToolHeader` (`type`, `toolName`, `title`, `state`) and a `ToolContent` with `ToolInput` (`input`) and `ToolOutput` (`output`, `errorText`).

From `libs/ui/src/components/ai-elements/tool.tsx` in `@primepaw/ui`: `Tool`, `ToolHeader`, `ToolContent`, `ToolInput`, `ToolOutput`.
