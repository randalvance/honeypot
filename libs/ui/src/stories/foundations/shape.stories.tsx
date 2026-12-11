import type { Meta, StoryObj } from "@storybook/react-vite"

const radii = [
  { name: "radius-sm", use: "Kbd keys" },
  { name: "radius-md", use: "Menu items, code" },
  { name: "radius-lg", use: "Controls" },
  { name: "radius-xl", use: "Cards, sections, dialogs, kanban columns" },
  { name: "radius-2xl", use: "The composer" },
  { name: "radius-4xl", use: "Badges" },
  { name: "radius-full", use: "Avatars, dots, switches, chips" },
]

const shadows = [
  { name: "shadow-xs", className: "shadow-xs", use: "Kanban cards" },
  { name: "shadow-sm", className: "shadow-sm", use: "Composer, active tab" },
  { name: "shadow-md", className: "shadow-md", use: "Menus" },
]

function Shape() {
  return (
    <div className="grid max-w-4xl gap-10 p-6">
      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Radius</h3>
          <p className="text-xs text-muted-foreground">Derived from each theme's --radius: 6px base, 4px in Darcula, 8px in Nord.</p>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {radii.map((r) => (
            <div key={r.name} className="space-y-2">
              <div
                className="h-16 border bg-card"
                style={{ borderRadius: r.name === "radius-full" ? "9999px" : `var(--${r.name})` }}
              />
              <code className="block text-xs">{r.name}</code>
              <p className="text-xs text-muted-foreground">{r.use}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Depth</h3>
          <p className="text-xs text-muted-foreground">Borders and 10% foreground rings first; shadows are light.</p>
        </div>
        <div className="grid grid-cols-3 gap-6">
          {shadows.map((s) => (
            <div key={s.name} className="space-y-2">
              <div className={`h-16 rounded-xl border bg-card ${s.className}`} />
              <code className="block text-xs">{s.name}</code>
              <p className="text-xs text-muted-foreground">{s.use}</p>
            </div>
          ))}
        </div>
      </section>
      <section className="space-y-3">
        <div>
          <h3 className="text-sm font-semibold">Control heights</h3>
          <p className="text-xs text-muted-foreground">Tailwind's 4px step. 32px is the default; 28px and 24px for dense rows.</p>
        </div>
        <div className="flex items-end gap-4">
          {[24, 28, 32, 36].map((h) => (
            <div key={h} className="space-y-2 text-center">
              <div className="w-20 rounded-lg border bg-muted" style={{ height: h }} />
              <span className="text-xs text-muted-foreground tabular-nums">{h}px</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

const meta = {
  title: "Foundations/Shape and depth",
  component: Shape,
  parameters: { layout: "fullscreen" },
  tags: ["!autodocs"],
} satisfies Meta<typeof Shape>

export default meta

export const Tokens: StoryObj<typeof meta> = {}
