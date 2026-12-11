# Badge

A 20px tag for counts, labels and status, with corners at `radius-4xl` so it reads as a pill.

- `secondary` for counts (kanban column totals, tool status). `outline` for user labels (bug, ci); the app shrinks those to 11px regular. `default` for "Built-in".
- `destructive` is a tint (`destructive` text on 10–20% of itself).
- Icons are 12px. In the Tool header the status icon stays 16px and gets its own tone: success, warning or destructive.
- Use lowercase for labels a person typed and title case for system states (Completed, Running).

From `libs/ui/src/components/ui/badge.tsx` in `@primepaw/ui`: `Badge`.
