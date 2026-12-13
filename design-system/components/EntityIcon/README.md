# EntityIcon

The tinted square that identifies a workspace or factory: a Lucide glyph in an accent color on a 20% tint of that color.

- Sizes: `sm` 20px (4px radius, 12px glyph) in sidebar rows; `md` 28px (`radius-md`, 16px glyph) in lists; `lg` 48px (`radius-xl`, 24px glyph) in editor headers and the icon picker.
- The consumer provides `icon` (a key from the curated set: paw, app, globe, server, database, cloud, code, terminal, palette, layers, blocks, box, smartphone, cart, dashboard, shield, bug, flask, rocket, zap, sparkles, brain, bot, cpu, cog, wrench, hammer, factory, workflow, folder) and `color`, one of the ten `entity-*` tokens.
- A factory that is turned off uses `muted` (50% opacity, grayscale) and puts its name in `muted-foreground`.

From `libs/ui/src/components/primepaw/entity-icon.tsx` in `@primepaw/ui`: `EntityIcon`, `IconPicker`.
