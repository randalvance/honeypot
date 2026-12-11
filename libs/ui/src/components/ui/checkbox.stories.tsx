import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn } from "storybook/test"

import { Checkbox } from "@ui/components/ui/checkbox"
import { Label } from "@ui/components/ui/label"

const meta = {
  title: "Primitives/Checkbox",
  component: Checkbox,
  args: { onCheckedChange: fn(), "aria-label": "Enable" },
} satisfies Meta<typeof Checkbox>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    const box = canvas.getByRole("checkbox", { name: "Enable" })
    await expect(box).not.toBeChecked()
    await userEvent.click(box)
    await expect(box).toBeChecked()
    await expect(args.onCheckedChange).toHaveBeenCalledWith(true)
  },
}
export const Checked: Story = { args: { defaultChecked: true } }
export const Disabled: Story = { args: { disabled: true, defaultChecked: true } }

export const Checklist: Story = {
  render: () => (
    <div className="grid gap-3">
      {[
        ["github", "GitHub", true],
        ["linear", "Linear", true],
        ["sentry", "Sentry", false],
        ["postgres", "Postgres", false],
      ].map(([id, label, on]) => (
        <div key={id as string} className="flex items-center gap-2">
          <Checkbox id={id as string} defaultChecked={on as boolean} />
          <Label htmlFor={id as string}>{label}</Label>
        </div>
      ))}
    </div>
  ),
}
