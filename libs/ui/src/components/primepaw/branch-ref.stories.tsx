import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect } from "storybook/test"

import { BranchRef } from "@ui/components/primepaw/branch-ref"

const meta = {
  title: "Primepaw/BranchRef",
  component: BranchRef,
  args: { name: "fix/flaky-checkout" },
  parameters: {
    docs: {
      description: {
        component: "A branch's name as a mono chip on `muted`, after the branch icon. `into` adds the branch it merges into. A long name truncates; the pair wraps.",
      },
    },
  },
} satisfies Meta<typeof BranchRef>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Into: Story = {
  args: { into: "main" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("fix/flaky-checkout")).toBeVisible()
    await expect(canvas.getByText("into")).toBeVisible()
    await expect(canvas.getByText("main")).toBeVisible()
  },
}

export const NoIcon: Story = { args: { hideIcon: true, into: "release/2.4" } }

export const Long: Story = {
  args: { name: "chore/upgrade-react-19-3-and-every-package-that-depends-on-it", into: "main" },
  decorators: [(Story) => <div className="w-64">{Story()}</div>],
}
