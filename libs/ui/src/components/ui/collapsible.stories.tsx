import type { Meta, StoryObj } from "@storybook/react-vite"
import { ChevronRightIcon } from "lucide-react"

import { Button } from "@ui/components/ui/button"
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@ui/components/ui/collapsible"

const meta = {
  title: "Primitives/Collapsible",
  component: Collapsible,
} satisfies Meta<typeof Collapsible>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: (args) => (
    <Collapsible className="w-80 space-y-2" defaultOpen {...args}>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" size="sm" className="group w-full justify-start">
          <ChevronRightIcon className="transition-transform group-data-[state=open]:rotate-90" />
          Environment variables
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-1 rounded-lg border p-3 font-mono text-xs">
        <p>GITHUB_TOKEN=••••••••</p>
        <p>GITHUB_ORG=primepaw</p>
      </CollapsibleContent>
    </Collapsible>
  ),
}
