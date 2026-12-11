import type { Meta, StoryObj } from "@storybook/react-vite"
import { useState } from "react"
import { expect, fn } from "storybook/test"

import { ResizeHandle } from "@ui/components/primepaw/resize-handle"

const meta = {
  title: "Primepaw/ResizeHandle",
  component: ResizeHandle,
  args: { "aria-label": "Resize the files panel", value: 300, min: 240, max: 480, defaultValue: 300, onChange: fn() },
  parameters: {
    layout: "fullscreen",
    docs: {
      description: {
        component:
          "The edge between the content and a side panel. Drag it, or focus it and use the arrow keys, to change the panel's width. Double-click or Enter goes back to the default.",
      },
    },
  },
} satisfies Meta<typeof ResizeHandle>

export default meta
type Story = StoryObj<typeof meta>

function Demo() {
  const [width, setWidth] = useState(300)
  return (
    <div className="flex h-48 text-sm text-muted-foreground">
      <div className="min-w-0 flex-1 p-4">The conversation, or an open file.</div>
      <ResizeHandle aria-label="Resize the files panel" value={width} min={240} max={480} defaultValue={300} onChange={setWidth} />
      <div className="shrink-0 bg-sidebar p-4" style={{ width }}>
        Files, {width}px wide.
      </div>
    </div>
  )
}

export const Default: Story = {
  render: () => <Demo />,
  play: async ({ canvas, userEvent }) => {
    const handle = canvas.getByRole("separator", { name: "Resize the files panel" })
    await expect(handle).toHaveAttribute("aria-valuenow", "300")
    handle.focus()
    // The panel is on the right, so Left makes it wider.
    await userEvent.keyboard("{ArrowLeft}{ArrowLeft}")
    await expect(handle).toHaveAttribute("aria-valuenow", "332")
    await userEvent.keyboard("{End}")
    await expect(handle).toHaveAttribute("aria-valuenow", "480")
    await userEvent.keyboard("{ArrowLeft}")
    await expect(handle).toHaveAttribute("aria-valuenow", "480")
    await userEvent.keyboard("{Home}")
    await expect(handle).toHaveAttribute("aria-valuenow", "240")
    await userEvent.keyboard("{Enter}")
    await expect(canvas.getByText("Files, 300px wide.")).toBeVisible()
  },
}
