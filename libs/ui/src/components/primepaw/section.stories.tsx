import type { Meta, StoryObj } from "@storybook/react-vite"
import { PlusIcon } from "lucide-react"

import { Button } from "@ui/components/ui/button"
import { Input } from "@ui/components/ui/input"
import { Textarea } from "@ui/components/ui/textarea"
import { FieldLabel, Section } from "@ui/components/primepaw/section"

const meta = {
  title: "Primepaw/Section",
  component: Section,
  args: { title: "Instructions", description: "Every agent in this workspace reads these first.", children: null },
  parameters: { docs: { description: { component: "A titled settings block in the Workspace and Agent editors." } } },
} satisfies Meta<typeof Section>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: (args) => (
    <Section {...args} className="w-[32rem]">
      <Textarea aria-label="Instructions" defaultValue="Use pnpm. Run tests in the dev container. Never force-push main." />
    </Section>
  ),
}

export const WithAction: Story = {
  args: { title: "Folders", description: "Agents can read and write inside these." },
  render: (args) => (
    <Section
      {...args}
      className="w-[32rem]"
      action={
        <Button variant="outline" size="sm">
          <PlusIcon data-icon="inline-start" /> Add folder
        </Button>
      }
    >
      <ul className="space-y-1 font-mono text-xs">
        <li>~/code/orders-api</li>
        <li>~/code/shared-config</li>
      </ul>
    </Section>
  ),
}

export const Fields: Story = {
  args: { title: "General", description: undefined },
  render: (args) => (
    <Section {...args} className="w-[32rem]">
      <div className="grid gap-4">
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="ws-name">Name</FieldLabel>
          <Input id="ws-name" defaultValue="Orders API" />
        </div>
        <div className="grid gap-1.5">
          <FieldLabel htmlFor="ws-desc">Description</FieldLabel>
          <Input id="ws-desc" defaultValue="Node service for orders, payments and refunds." />
        </div>
      </div>
    </Section>
  ),
}
