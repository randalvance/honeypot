import type { Meta, StoryObj } from "@storybook/react-vite"
import { PanelLeftIcon } from "lucide-react"

import { Button } from "@ui/components/ui/button"
import { Kbd } from "@ui/components/ui/kbd"
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui/components/ui/tooltip"

const meta = {
  title: "Primitives/Tooltip",
  component: Tooltip,
} satisfies Meta<typeof Tooltip>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: (args) => (
    <Tooltip {...args}>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label="Toggle sidebar">
          <PanelLeftIcon />
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        Toggle sidebar <Kbd>⌘B</Kbd>
      </TooltipContent>
    </Tooltip>
  ),
}

export const Open: Story = { args: { defaultOpen: true }, render: Default.render }
