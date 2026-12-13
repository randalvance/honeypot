# Button

The app's one button, in six variants and eight sizes.

- `default` (solid `primary`) marks the one action a view exists for: Create factory, Add server, Send. Once per view.
- `outline` for the paired neutral action (Cancel, Upload photo). `secondary` for quiet filled actions; `ghost` for toolbar and row actions; `link` for inline navigation.
- `destructive` is a tint, not a solid fill: `destructive` text on 20% of itself in dark themes and 10% in Light Modern. Use it for Delete and Stop dictation only.
- Sizes: `default` 32px, `sm` 28px (12.8px label), `xs` 24px, `lg` 36px; `icon`, `icon-sm`, `icon-xs`, `icon-lg` are square. Icons are 16px (14px at sm, 12px at xs).
- Put a leading icon first and mark it `data-icon="inline-start"` (a trailing one `inline-end`); that side's padding tightens from 10px to 8px.
- Labels are sentence case and start with a verb: "Add server", "Upload photo". No trailing punctuation.
- Icon-only buttons need `aria-label`. Pair them with a Tooltip.
- Focus: border turns `ring`, plus a 3px `ring` halo at 50%. Pressed: moves 1px down. Disabled: 50% opacity, no pointer events.

From `libs/ui/src/components/ui/button.tsx` in `@primepaw/ui`: `Button`.
