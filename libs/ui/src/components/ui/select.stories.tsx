import type { Meta, StoryObj } from "@storybook/react-vite"

import { EntityIcon } from "@ui/components/primepaw/entity-icon"
import { workspaces } from "@ui/stories/fixtures"
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectSeparator, SelectTrigger, SelectValue } from "@ui/components/ui/select"

const meta = {
  title: "Primitives/Select",
  component: Select,
} satisfies Meta<typeof Select>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: (args) => (
    <Select defaultValue="opus" {...args}>
      <SelectTrigger className="w-56" aria-label="Model">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>Anthropic</SelectLabel>
          <SelectItem value="opus">Claude Opus</SelectItem>
          <SelectItem value="sonnet">Claude Sonnet</SelectItem>
          <SelectItem value="haiku">Claude Haiku</SelectItem>
        </SelectGroup>
        <SelectSeparator />
        <SelectGroup>
          <SelectLabel>Local</SelectLabel>
          <SelectItem value="qwen">Qwen Coder</SelectItem>
        </SelectGroup>
      </SelectContent>
    </Select>
  ),
}

export const WithIcons: Story = {
  render: (args) => (
    <Select defaultValue="Orders API" {...args}>
      <SelectTrigger size="sm" className="w-56" aria-label="Workspace">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {workspaces.map((w) => (
          <SelectItem key={w.name} value={w.name}>
            <EntityIcon icon={w.icon} color={w.color} size="sm" />
            {w.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  ),
}

export const Placeholder: Story = {
  render: (args) => (
    <Select {...args}>
      <SelectTrigger className="w-56" aria-label="Tracker">
        <SelectValue placeholder="Link a tracker" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="github">GitHub Issues</SelectItem>
        <SelectItem value="jira">Jira</SelectItem>
        <SelectItem value="linear">Linear</SelectItem>
      </SelectContent>
    </Select>
  ),
}
