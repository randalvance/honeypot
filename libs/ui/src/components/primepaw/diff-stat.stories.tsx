import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect } from "storybook/test"

import { DiffStat } from "@ui/components/primepaw/diff-stat"

const meta = {
  title: "Primepaw/DiffStat",
  component: DiffStat,
  args: { additions: 14, deletions: 9 },
  parameters: {
    docs: {
      description: {
        component: "The size of a change as `+14 −9`: added in `success-foreground`, removed in `destructive-foreground`. Assistive technology hears the words. Put it at the end of a file row, a commit or a summary.",
      },
    },
  },
} satisfies Meta<typeof DiffStat>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("14 lines added, 9 lines removed")).toBeInTheDocument()
  },
}

/** A side with nothing is left out. */
export const OnlyAdded: Story = { args: { additions: 1, deletions: 0 } }
export const OnlyRemoved: Story = { args: { additions: 0, deletions: 212 } }

/** A rename with no edits, or a mode change. */
export const Nothing: Story = {
  args: { additions: 0, deletions: 0 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No lines changed")).toBeInTheDocument()
  },
}

export const InRows: Story = {
  render: () => (
    <ul className="w-80 divide-y rounded-lg border text-sm">
      {[
        ["e2e/checkout.spec.ts", 14, 9],
        ["e2e/support/throttle.ts", 12, 0],
        ["src/checkout/legacy-total.ts", 0, 48],
      ].map(([path, additions, deletions]) => (
        <li key={path} className="flex items-center gap-2 px-3 py-1.5">
          <code className="min-w-0 flex-1 truncate text-xs">{path}</code>
          <DiffStat additions={additions as number} deletions={deletions as number} />
        </li>
      ))}
    </ul>
  ),
}
