import type { Meta, StoryObj } from "@storybook/react-vite"

import { Avatar, AvatarBadge, AvatarFallback, AvatarGroup, AvatarGroupCount, AvatarImage } from "@ui/components/ui/avatar"

const meta = {
  title: "Primitives/Avatar",
  component: Avatar,
  argTypes: { size: { control: "inline-radio", options: ["sm", "default", "lg"] } },
  parameters: {
    docs: { description: { component: "Generic avatar. For agents, use the Primepaw `AgentAvatar`, which falls back to initials on the agent's accent." } },
  },
} satisfies Meta<typeof Avatar>

export default meta
type Story = StoryObj<typeof meta>

const photo =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#3b82f6"/><circle cx="32" cy="26" r="12" fill="#bfdbfe"/><rect x="12" y="42" width="40" height="30" rx="15" fill="#bfdbfe"/></svg>',
  )

export const Default: Story = {
  render: (args) => (
    <div className="flex items-center gap-3">
      <Avatar {...args}>
        <AvatarImage src={photo} alt="" />
        <AvatarFallback>RV</AvatarFallback>
      </Avatar>
      <Avatar {...args}>
        <AvatarFallback>CO</AvatarFallback>
      </Avatar>
      <Avatar {...args}>
        <AvatarFallback>TR</AvatarFallback>
        <AvatarBadge className="bg-success" />
      </Avatar>
    </div>
  ),
}

export const Group: Story = {
  render: (args) => (
    <AvatarGroup>
      {["PL", "CO", "RE"].map((i) => (
        <Avatar key={i} {...args}>
          <AvatarFallback>{i}</AvatarFallback>
        </Avatar>
      ))}
      <AvatarGroupCount>+3</AvatarGroupCount>
    </AvatarGroup>
  ),
}
