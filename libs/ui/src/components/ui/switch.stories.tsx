import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn } from "storybook/test"

import { Label } from "@ui/components/ui/label"
import { Switch } from "@ui/components/ui/switch"

const meta = {
  title: "Primitives/Switch",
  component: Switch,
  args: { onCheckedChange: fn(), "aria-label": "Enabled" },
  argTypes: { size: { control: "inline-radio", options: ["default", "sm"] } },
} satisfies Meta<typeof Switch>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const toggle = canvas.getByRole("switch", { name: "Enabled" })
    await userEvent.click(toggle)
    await expect(toggle).toBeChecked()
    await expect(args.onCheckedChange).toHaveBeenCalledWith(true)
  },
}
export const On: Story = { args: { defaultChecked: true } }
export const Small: Story = { args: { size: "sm", defaultChecked: true } }
export const Disabled: Story = { args: { disabled: true } }

export const WithLabel: Story = {
  render: (args) => (
    <div className="flex items-center gap-2">
      <Switch id="factory-on" defaultChecked {...args} />
      <Label htmlFor="factory-on">Factory running</Label>
    </div>
  ),
}
