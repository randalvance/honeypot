# PageHeader

The 48px bar at the top of every page: sidebar toggle, a 16px vertical separator, then the title or breadcrumb, with actions on the right.

- `PageTitle` takes an optional `count`. Settings pages use a breadcrumb: "Settings ›" in `muted-foreground`, the section icon, a medium title and a `muted-foreground` tabular count.
- Thread pages show the thread title only.
- Keep actions to one primary sm Button, plus ghost icons if needed.

From `libs/ui/src/components/primepaw/page-header.tsx` in `@primepaw/ui`: `PageHeader`, `PageTitle`.
