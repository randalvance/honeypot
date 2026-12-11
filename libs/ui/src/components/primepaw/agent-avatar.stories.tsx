import type { Meta, StoryObj } from "@storybook/react-vite"

import { entityColors } from "@ui/lib/icons"
import { agents } from "@ui/stories/fixtures"
import { AgentAvatar } from "@ui/components/primepaw/agent-avatar"

const meta = {
  title: "Primepaw/AgentAvatar",
  component: AgentAvatar,
  args: { name: "Reviewer", color: entityColors.orange, size: "md" },
  argTypes: {
    color: { control: "select", options: Object.values(entityColors) },
    size: { control: "inline-radio", options: ["sm", "md", "lg"] },
  },
  parameters: {
    docs: { description: { component: "An agent's photo, or up to two initials on a gradient from its accent to 55% black." } },
  },
} satisfies Meta<typeof AgentAvatar>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}

export const Sizes: Story = {
  render: (args) => (
    <div className="flex items-center gap-3">
      <AgentAvatar {...args} size="sm" />
      <AgentAvatar {...args} size="md" />
      <AgentAvatar {...args} size="lg" />
    </div>
  ),
}

export const Team: Story = {
  render: () => (
    <div className="grid gap-3">
      {Object.values(agents).map((a) => (
        <div key={a.name} className="flex items-center gap-3">
          <AgentAvatar name={a.name} color={a.color} />
          <div>
            <p className="text-sm font-medium">{a.name}</p>
            <p className="text-xs text-muted-foreground">{a.description}</p>
          </div>
        </div>
      ))}
    </div>
  ),
}

export const Active: Story = { args: { name: "Coder", color: entityColors.emerald, active: true } }

export const Photo: Story = {
  args: {
    photo:
      "data:image/svg+xml;utf8," +
      encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#f97316"/><circle cx="32" cy="26" r="12" fill="#ffedd5"/><rect x="12" y="42" width="40" height="30" rx="15" fill="#ffedd5"/></svg>'),
    size: "lg",
  },
}
