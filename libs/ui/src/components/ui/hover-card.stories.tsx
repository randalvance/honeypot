import type { Meta, StoryObj } from "@storybook/react-vite"

import { AgentAvatar } from "@ui/components/primepaw/agent-avatar"
import { agents } from "@ui/stories/fixtures"
import { Button } from "@ui/components/ui/button"
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@ui/components/ui/hover-card"

const meta = {
  title: "Primitives/HoverCard",
  component: HoverCard,
} satisfies Meta<typeof HoverCard>

export default meta
type Story = StoryObj<typeof meta>

export const AgentPreview: Story = {
  render: (args) => (
    <HoverCard openDelay={100} {...args}>
      <HoverCardTrigger asChild>
        <Button variant="link">@Reviewer</Button>
      </HoverCardTrigger>
      <HoverCardContent className="w-72">
        <div className="flex gap-3">
          <AgentAvatar {...agents.reviewer} />
          <div className="space-y-1">
            <p className="text-sm font-medium">{agents.reviewer.name}</p>
            <p className="text-xs text-muted-foreground">{agents.reviewer.description}</p>
          </div>
        </div>
      </HoverCardContent>
    </HoverCard>
  ),
}
