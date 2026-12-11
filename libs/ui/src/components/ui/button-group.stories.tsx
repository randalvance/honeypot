import type { Meta, StoryObj } from "@storybook/react-vite"
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon } from "lucide-react"

import { Button } from "@ui/components/ui/button"
import { ButtonGroup, ButtonGroupSeparator, ButtonGroupText } from "@ui/components/ui/button-group"

const meta = {
  title: "Primitives/ButtonGroup",
  component: ButtonGroup,
} satisfies Meta<typeof ButtonGroup>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: (args) => (
    <ButtonGroup {...args}>
      <Button variant="outline">Plan</Button>
      <Button variant="outline">Implement</Button>
      <Button variant="outline">Review</Button>
    </ButtonGroup>
  ),
}

export const SplitButton: Story = {
  render: (args) => (
    <ButtonGroup {...args}>
      <Button>Merge</Button>
      <ButtonGroupSeparator />
      <Button size="icon" aria-label="More merge options">
        <ChevronDownIcon />
      </Button>
    </ButtonGroup>
  ),
}

export const Pager: Story = {
  render: (args) => (
    <ButtonGroup {...args}>
      <Button variant="ghost" size="icon-sm" aria-label="Previous">
        <ChevronLeftIcon />
      </Button>
      <ButtonGroupText className="border-0 bg-transparent text-xs tabular-nums">2 of 3</ButtonGroupText>
      <Button variant="ghost" size="icon-sm" aria-label="Next">
        <ChevronRightIcon />
      </Button>
    </ButtonGroup>
  ),
}
