# Icon

Lucide line icons on a 24px grid with a 2px round stroke. They are the only icon set in Primepaw.

- `Icon` draws the curated 30 a person can pick for a workspace or factory, by data key (`iconNames`). Other UI glyphs (chevrons, mic, send arrow, status circles) come straight from Lucide: `Primepaw.Lucide.MicIcon`.
- Sizes: 16px by default; 14px inside sm buttons and code-block actions; 12px in badges and xs buttons.
- They inherit `currentColor`. Use `muted-foreground` for decorative icons beside text and `foreground` for actionable ones.
- Pass `label` when the icon carries meaning on its own (it renders `role="img"`); otherwise it is `aria-hidden`.

From `libs/ui/src/components/primepaw/icon.tsx` in `@primepaw/ui`: `Icon`, `iconNames`, and every Lucide icon as `Lucide.<Name>Icon`.
