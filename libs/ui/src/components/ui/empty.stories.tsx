import type { Meta, StoryObj } from "@storybook/react-vite"
import { FactoryIcon, PlusIcon } from "lucide-react"

import { Button } from "@ui/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@ui/components/ui/empty"

const meta = {
  title: "Primitives/Empty",
  component: Empty,
} satisfies Meta<typeof Empty>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: (args) => (
    <Empty className="w-[28rem] border" {...args}>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FactoryIcon />
        </EmptyMedia>
        <EmptyTitle>No factories yet</EmptyTitle>
        <EmptyDescription>A factory moves issues from your tracker through Plan, Implement, Review and Test.</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button>
          <PlusIcon data-icon="inline-start" /> Create factory
        </Button>
      </EmptyContent>
    </Empty>
  ),
}
