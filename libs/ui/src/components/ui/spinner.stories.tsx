import type { Meta, StoryObj } from "@storybook/react-vite"

import { Button } from "@ui/components/ui/button"
import { Spinner } from "@ui/components/ui/spinner"

const meta = {
  title: "Primitives/Spinner",
  component: Spinner,
} satisfies Meta<typeof Spinner>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
export const Large: Story = { args: { className: "size-6 text-muted-foreground" } }
export const InButton: Story = {
  render: () => (
    <Button disabled>
      <Spinner data-icon="inline-start" /> Connecting…
    </Button>
  ),
}
