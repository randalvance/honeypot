# Input

A single-line text field, 32px tall.

- Border `input`, fill 30% `input` in dark themes (transparent in Light Modern), placeholder `muted-foreground`, text 14px.
- Label it with `Label` or `FieldLabel` above (12px medium, `muted-foreground`), as the Workspace and Agent editors do.
- Invalid: set `aria-invalid="true"`. The border turns `destructive` with a 3px destructive halo.
- Placeholders end in an ellipsis when they invite a search ("Search threads…"). Never use them as the only label.
- Commands, URLs and env values stay as typed; never title-case them.

From `libs/ui/src/components/ui/input.tsx` in `@primepaw/ui`: `Input`.
