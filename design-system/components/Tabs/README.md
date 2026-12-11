# Tabs

Switches between views of one thing: Edit and Preview for a skill, or Tools, Environment and mcp.json for a server.

- `default`: a 32px `muted` track with a 3px inset. The active trigger gets the field fill, an `input` border and `shadow-sm` (`background` in Light Modern).
- `line`: no track. The active trigger gets a 2px `foreground` underline 5px below.
- `icon`: no track, and each trigger is a 28px square holding one icon. The active one gets the `accent` fill. It switches the view of a panel, such as Files and Git in a sidebar. Give each trigger an `aria-label`, and a tooltip where there is room.
- Triggers are 14px medium. Inactive triggers are `muted-foreground` (60% `foreground` in Light Modern).
- Keep it to two to four short, title-case nouns.

From `libs/ui/src/components/ui/tabs.tsx` in `@primepaw/ui`: `Tabs`, `TabsList`, `TabsTrigger`, `TabsContent`.
