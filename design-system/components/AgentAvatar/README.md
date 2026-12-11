# AgentAvatar

An agent's face: its photo, or up to two white initials on a 135° gradient from its accent color to that color mixed 55% with black.

- `sm` 20px (9px initials) on kanban cards and message authors; `md` 28px (11px) in lists; `lg` 64px (20px) in the agent editor.
- The consumer provides `name`, `color` (an `entity-*` token) and an optional `photo` URL.
- Initials are semibold and white. Every `entity-*` color is dark enough at the gradient's dark end for them to read.

From `libs/ui/src/components/primepaw/agent-avatar.tsx` in `@primepaw/ui`: `AgentAvatar`.
