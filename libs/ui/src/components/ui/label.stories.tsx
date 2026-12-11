import type { Meta, StoryObj } from "@storybook/react-vite"

import { Checkbox } from "@ui/components/ui/checkbox"
import { Label } from "@ui/components/ui/label"

const meta = {
  title: "Primitives/Label",
  component: Label,
  args: { children: "Read-only" },
} satisfies Meta<typeof Label>

export default meta
type Story = StoryObj<typeof meta>

export const WithCheckbox: Story = {
  render: (args) => (
    <div className="flex items-center gap-2">
      <Checkbox id="ro" />
      <Label htmlFor="ro" {...args} />
    </div>
  ),
}
