import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect } from "storybook/test"

import { StatusDot } from "@ui/components/primepaw/status-dot"

const statuses = ["running", "needs-input", "done", "error", "idle", "connected", "disconnected"] as const

const meta = {
  title: "Primepaw/StatusDot",
  component: StatusDot,
  args: { status: "running" },
  argTypes: { status: { control: "select", options: statuses }, size: { control: "inline-radio", options: ["default", "sm"] } },
  parameters: {
    docs: {
      description: {
        component:
          "Thread and MCP server status: `info` running (pulses), `warning` needs input, `success` done or connected, `destructive` error. Without `showLabel` the dot is an `img` with the status as its accessible name; pair it with visible text where it matters.",
      },
    },
  },
} satisfies Meta<typeof StatusDot>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ canvas }) => {
    // Without a visible label the dot is an image named by its status.
    await expect(canvas.getByRole("img", { name: "Running" })).toHaveAttribute("data-status", "running")
  },
}

export const Thread: Story = {
  render: () => (
    <div className="grid gap-2">
      {statuses.slice(0, 5).map((s) => (
        <StatusDot key={s} status={s} showLabel />
      ))}
    </div>
  ),
}

export const McpServer: Story = {
  render: () => (
    <div className="grid gap-2">
      {(["connected", "disconnected", "error"] as const).map((s) => (
        <StatusDot key={s} status={s} showLabel />
      ))}
    </div>
  ),
}

export const Small: Story = { args: { size: "sm", status: "done", showLabel: true } }
