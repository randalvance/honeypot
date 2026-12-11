# KanbanCard

A work item on a factory board: title, labels, ticket, last update and the agent working on it.

- `card` fill, `radius-lg`, 12px padding, `shadow-xs`. Hover turns the border to 50% `ring`. It is draggable (grab cursor; 40% opacity while dragging).
- An active card (an agent is working on it) gets a 2px `info` left rule and a pulsing `info` dot on the agent avatar.
- Labels are outline Badges at 11px. The ticket (#1436, PAW-84) is 11px mono. The time is relative and tabular (12m, 2d).
- Cards in Merge show a `success` check labelled "Ready".
- A card whose agent is stopped on a person gets a 2px `warning` left rule and a "Needs you" link to the request in Inbox. Pass the link's icon in `needsYou.icon`: the app gives the kind of request (question, approval or blocker). It is never shown as active at the same time.
- A card a person stopped says "Stopped" and stays in its column until it is moved or deleted.
- `highlighted` rings the card in `ring`, to point at it after arriving from Inbox.

From `libs/ui/src/components/primepaw/kanban.tsx` in `@primepaw/ui`: `KanbanCard`.
