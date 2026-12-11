import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, fn, screen, waitFor, within } from "storybook/test"

import { Button } from "@ui/components/ui/button"
import { Toaster, toast } from "@ui/components/ui/sonner"

const meta = {
  title: "Primitives/Toaster",
  component: Toaster,
  parameters: {
    docs: {
      description: {
        component:
          "The toast region (Sonner). Mount `Toaster` once and call `toast()` from anywhere. Use a toast for something that happened while you were looking elsewhere, or to offer Undo for a few seconds. Only interrupt for something that needs the person.",
      },
    },
  },
} satisfies Meta<typeof Toaster>

export default meta
type Story = StoryObj<typeof meta>

const onUndo = fn()

export const Undo: Story = {
  render: (args) => (
    <>
      <Button
        variant="outline"
        onClick={() =>
          toast("Approved the plan", {
            description: "Gift card balance check · #1439",
            duration: 5000,
            action: { label: "Undo", onClick: onUndo },
          })
        }
      >
        Approve plan
      </Button>
      <Toaster {...args} />
    </>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Approve plan" }))
    // Toasts render in a region outside the story's canvas.
    const region = await screen.findByRole("region", { name: /Notifications/ })
    const title = await within(region).findByText("Approved the plan")
    await waitFor(() => expect(title).toBeVisible())
    await userEvent.click(within(region).getByRole("button", { name: "Undo" }))
    await expect(onUndo).toHaveBeenCalled()
  },
}

export const NeedsYou: Story = {
  render: (args) => (
    <>
      <Button
        variant="outline"
        onClick={() =>
          toast("Coder has a question", {
            description: "Which address provider should checkout use?",
            duration: 8000,
            action: { label: "View", onClick: () => {} },
          })
        }
      >
        A question arrives
      </Button>
      <Toaster {...args} />
    </>
  ),
}
