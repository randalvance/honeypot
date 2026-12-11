import type { Meta, StoryObj } from "@storybook/react-vite"
import { ArrowUpIcon, PlusIcon, Trash2Icon, UploadIcon } from "lucide-react"
import { expect, fn } from "storybook/test"

import { Button } from "@ui/components/ui/button"

const meta = {
  title: "Primitives/Button",
  component: Button,
  args: { children: "Add server", onClick: fn() },
  argTypes: {
    variant: { control: "select", options: ["default", "outline", "secondary", "ghost", "destructive", "link"] },
    size: { control: "select", options: ["default", "xs", "sm", "lg", "icon", "icon-xs", "icon-sm", "icon-lg"] },
  },
  parameters: {
    docs: {
      description: {
        component:
          "`default` (solid primary) marks the one action a view exists for. `outline` for the paired neutral action, `secondary` for quiet filled actions, `ghost` for toolbar and row actions. `destructive` is a tint, for Delete and Stop dictation only. Labels are sentence case and start with a verb.",
      },
    },
  },
} satisfies Meta<typeof Button>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add server" }))
    await expect(args.onClick).toHaveBeenCalledOnce()
  },
}

export const Variants: Story = {
  render: (args) => (
    <div className="flex flex-wrap items-center gap-2">
      <Button {...args}>Create factory</Button>
      <Button {...args} variant="outline">
        Cancel
      </Button>
      <Button {...args} variant="secondary">
        Duplicate
      </Button>
      <Button {...args} variant="ghost">
        Edit
      </Button>
      <Button {...args} variant="destructive">
        Delete agent
      </Button>
      <Button {...args} variant="link">
        View logs
      </Button>
    </div>
  ),
}

export const Sizes: Story = {
  render: (args) => (
    <div className="flex flex-wrap items-center gap-2">
      <Button {...args} size="xs">
        Extra small
      </Button>
      <Button {...args} size="sm">
        Small
      </Button>
      <Button {...args}>Default</Button>
      <Button {...args} size="lg">
        Large
      </Button>
    </div>
  ),
}

export const WithIcon: Story = {
  render: (args) => (
    <div className="flex flex-wrap items-center gap-2">
      <Button {...args}>
        <PlusIcon data-icon="inline-start" /> Add server
      </Button>
      <Button {...args} variant="outline" size="sm">
        <UploadIcon data-icon="inline-start" /> Upload photo
      </Button>
      <Button {...args} variant="destructive">
        <Trash2Icon data-icon="inline-start" /> Delete
      </Button>
    </div>
  ),
}

export const IconOnly: Story = {
  render: (args) => (
    <div className="flex items-center gap-2">
      <Button {...args} size="icon-xs" variant="ghost" aria-label="Add">
        <PlusIcon />
      </Button>
      <Button {...args} size="icon-sm" variant="outline" aria-label="Add">
        <PlusIcon />
      </Button>
      <Button {...args} size="icon" aria-label="Send" className="rounded-full">
        <ArrowUpIcon />
      </Button>
      <Button {...args} size="icon-lg" variant="secondary" aria-label="Add">
        <PlusIcon />
      </Button>
    </div>
  ),
}

export const Disabled: Story = {
  args: { disabled: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Add server" })).toBeDisabled()
  },
}
