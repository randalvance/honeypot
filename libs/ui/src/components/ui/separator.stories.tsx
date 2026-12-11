import type { Meta, StoryObj } from "@storybook/react-vite"

import { Separator } from "@ui/components/ui/separator"

const meta = {
  title: "Primitives/Separator",
  component: Separator,
} satisfies Meta<typeof Separator>

export default meta
type Story = StoryObj<typeof meta>

export const Horizontal: Story = {
  render: (args) => (
    <div className="w-72 text-sm">
      <p>Workspaces</p>
      <Separator className="my-3" {...args} />
      <p className="text-muted-foreground">Agents</p>
    </div>
  ),
}

export const Vertical: Story = {
  render: (args) => (
    <div className="flex h-5 items-center gap-3 text-sm">
      <span>Orders API</span>
      <Separator orientation="vertical" {...args} />
      <span className="text-muted-foreground">Reviewer</span>
      <Separator orientation="vertical" {...args} />
      <span className="text-muted-foreground">Opus</span>
    </div>
  ),
}
