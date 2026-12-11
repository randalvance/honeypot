import type { Meta, StoryObj } from "@storybook/react-vite"
import { CopyIcon, EyeIcon, SquareArrowOutUpRightIcon } from "lucide-react"
import { expect, screen, waitFor, within } from "storybook/test"

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "@ui/components/ui/context-menu"

const meta = {
  title: "Primitives/ContextMenu",
  component: ContextMenu,
  parameters: {
    docs: {
      description: {
        component:
          "A menu that opens where you right-click, or long-press on touch. Everything in it must also be reachable another way, such as a “…” button on the same row, because a right-click can't be discovered.",
      },
    },
  },
} satisfies Meta<typeof ContextMenu>

export default meta
type Story = StoryObj<typeof meta>

export const FileActions: Story = {
  render: (args) => (
    <ContextMenu {...args}>
      <ContextMenuTrigger asChild>
        <button
          type="button"
          className="rounded-lg border border-dashed px-6 py-8 text-sm text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Right-click checkout.spec.ts
        </button>
      </ContextMenuTrigger>
      <ContextMenuContent className="w-52">
        <ContextMenuItem>
          <EyeIcon /> View File
        </ContextMenuItem>
        <ContextMenuItem>
          <SquareArrowOutUpRightIcon /> Open in VS Code
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem>
          <CopyIcon /> Copy Path
        </ContextMenuItem>
        <ContextMenuItem>
          <CopyIcon /> Copy Relative Path
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.pointer({ keys: "[MouseRight]", target: canvas.getByRole("button", { name: /Right-click/ }) })
    const menu = await screen.findByRole("menu")
    // The menu fades in, so wait for the animation before checking visibility.
    await waitFor(() => expect(within(menu).getByRole("menuitem", { name: "View File" })).toBeVisible())
    await expect(within(menu).getAllByRole("menuitem")).toHaveLength(4)
    await userEvent.keyboard("{Escape}")
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull())
  },
}
