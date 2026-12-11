import type { Meta, StoryObj } from "@storybook/react-vite"

import { Kbd, KbdGroup } from "@ui/components/ui/kbd"

const meta = {
  title: "Primitives/Kbd",
  component: Kbd,
  args: { children: "⌘K" },
} satisfies Meta<typeof Kbd>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Shortcuts: Story = {
  render: () => (
    <div className="grid gap-2 text-sm">
      {[
        ["New thread", ["⌘", "N"]],
        ["Settings", ["⌘", ","]],
        ["Toggle sidebar", ["⌘", "B"]],
        ["Leave settings", ["Esc"]],
      ].map(([label, keys]) => (
        <div key={label as string} className="flex w-64 items-center justify-between">
          <span>{label}</span>
          <KbdGroup>
            {(keys as string[]).map((k) => (
              <Kbd key={k}>{k}</Kbd>
            ))}
          </KbdGroup>
        </div>
      ))}
    </div>
  ),
}
