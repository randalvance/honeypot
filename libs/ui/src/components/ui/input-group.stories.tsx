import type { Meta, StoryObj } from "@storybook/react-vite"
import { ArrowUpIcon, EyeIcon, SearchIcon } from "lucide-react"

import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput, InputGroupText, InputGroupTextarea } from "@ui/components/ui/input-group"

const meta = {
  title: "Primitives/InputGroup",
  component: InputGroup,
} satisfies Meta<typeof InputGroup>

export default meta
type Story = StoryObj<typeof meta>

export const Search: Story = {
  render: (args) => (
    <InputGroup className="w-72" {...args}>
      <InputGroupAddon>
        <SearchIcon />
      </InputGroupAddon>
      <InputGroupInput placeholder="Search threads…" />
      <InputGroupAddon align="inline-end">
        <InputGroupText>12</InputGroupText>
      </InputGroupAddon>
    </InputGroup>
  ),
}

export const Secret: Story = {
  render: (args) => (
    <InputGroup className="w-72" {...args}>
      <InputGroupAddon>
        <InputGroupText className="font-mono">GITHUB_TOKEN</InputGroupText>
      </InputGroupAddon>
      <InputGroupInput type="password" aria-label="GITHUB_TOKEN value" defaultValue="ghp_example" className="font-mono" />
      <InputGroupAddon align="inline-end">
        <InputGroupButton size="icon-xs" aria-label="Show value">
          <EyeIcon />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  ),
}

export const WithTextarea: Story = {
  render: (args) => (
    <InputGroup className="w-96" {...args}>
      <InputGroupTextarea placeholder="Describe the change…" />
      <InputGroupAddon align="block-end">
        <InputGroupText className="text-xs">Markdown supported</InputGroupText>
        <InputGroupButton variant="default" size="icon-xs" className="ml-auto rounded-full" aria-label="Send">
          <ArrowUpIcon />
        </InputGroupButton>
      </InputGroupAddon>
    </InputGroup>
  ),
}
