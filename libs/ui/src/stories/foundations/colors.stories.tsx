import type { Meta, StoryObj } from "@storybook/react-vite"

import { entityColors } from "@ui/lib/icons"

const groups: { title: string; note: string; tokens: string[] }[] = [
  {
    title: "Surfaces",
    note: "background for the canvas, sidebar for the rail, card for raised blocks, popover for menus and dialogs.",
    tokens: ["background", "sidebar", "card", "popover", "muted", "secondary", "accent"],
  },
  { title: "Text", note: "On a filled control, use its *-foreground pair.", tokens: ["foreground", "muted-foreground", "primary-foreground", "secondary-foreground", "accent-foreground"] },
  { title: "Accent and lines", note: "Spend primary on one action per view, checked controls and focus.", tokens: ["primary", "ring", "border", "input"] },
  { title: "Status", note: "info running, warning needs input, success done, destructive error. Pair with a word or icon.", tokens: ["info", "warning", "success", "destructive"] },
  { title: "Charts", note: "Data series.", tokens: ["chart-1", "chart-2", "chart-3", "chart-4", "chart-5"] },
  {
    title: "Syntax",
    note: "Code blocks follow the theme through a CSS-variables Shiki theme.",
    tokens: ["syntax-background", "syntax-foreground", "syntax-token-keyword", "syntax-token-string", "syntax-token-function", "syntax-token-constant", "syntax-token-comment", "syntax-token-parameter"],
  },
]

function Swatch({ token }: { token: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="size-9 shrink-0 rounded-lg ring-1 ring-foreground/10" style={{ background: `var(--${token})` }} />
      <code className="text-xs">--{token}</code>
    </div>
  )
}

function Palette() {
  return (
    <div className="grid max-w-4xl gap-8 p-6">
      <p className="text-sm text-muted-foreground">
        Every value comes from the active theme. Switch themes in the toolbar. Use the semantic tokens only, never a theme's raw hex.
      </p>
      {groups.map((g) => (
        <section key={g.title} className="space-y-3">
          <div>
            <h3 className="text-sm font-semibold">{g.title}</h3>
            <p className="text-xs text-muted-foreground">{g.note}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {g.tokens.map((t) => (
              <Swatch key={t} token={t} />
            ))}
          </div>
        </section>
      ))}
      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Entity accents</h3>
          <p className="text-xs text-muted-foreground">
            The one place a person adds color: workspace and factory icons, agent avatars. Fixed across themes.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {Object.entries(entityColors).map(([name, hex]) => (
            <div key={name} className="flex items-center gap-3">
              <span className="size-9 shrink-0 rounded-lg" style={{ background: hex }} />
              <div className="flex flex-col">
                <code className="text-xs">entity-{name}</code>
                <span className="text-xs text-muted-foreground tabular-nums">{hex}</span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

const meta = {
  title: "Foundations/Colors",
  component: Palette,
  parameters: { layout: "fullscreen" },
  tags: ["!autodocs"],
} satisfies Meta<typeof Palette>

export default meta

export const Tokens: StoryObj<typeof meta> = {}
