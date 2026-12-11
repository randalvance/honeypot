import type { Meta, StoryObj } from "@storybook/react-vite"
import { EyeIcon, FolderTreeIcon, GitBranchIcon, PencilIcon } from "lucide-react"
import { expect } from "storybook/test"

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@ui/components/ui/tabs"

const meta = {
  title: "Primitives/Tabs",
  component: Tabs,
} satisfies Meta<typeof Tabs>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: (args) => (
    <Tabs defaultValue="edit" className="w-96" {...args}>
      <TabsList>
        <TabsTrigger value="edit">
          <PencilIcon /> Edit
        </TabsTrigger>
        <TabsTrigger value="preview">
          <EyeIcon /> Preview
        </TabsTrigger>
      </TabsList>
      <TabsContent value="edit" className="text-sm text-muted-foreground">
        Edit the SKILL.md instructions.
      </TabsContent>
      <TabsContent value="preview" className="text-sm text-muted-foreground">
        Rendered markdown preview.
      </TabsContent>
    </Tabs>
  ),
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByText("Edit the SKILL.md instructions.")).toBeVisible()
    await userEvent.click(canvas.getByRole("tab", { name: "Preview" }))
    await expect(canvas.getByRole("tab", { name: "Preview" })).toHaveAttribute("aria-selected", "true")
    await expect(canvas.getByText("Rendered markdown preview.")).toBeVisible()
  },
}

export const Line: Story = {
  render: (args) => (
    <Tabs defaultValue="general" className="w-96" {...args}>
      <TabsList variant="line">
        <TabsTrigger value="general">General</TabsTrigger>
        <TabsTrigger value="skills">Skills</TabsTrigger>
        <TabsTrigger value="mcp">MCP servers</TabsTrigger>
        <TabsTrigger value="memory">Memory</TabsTrigger>
      </TabsList>
      {["general", "skills", "mcp", "memory"].map((v) => (
        <TabsContent key={v} value={v} className="pt-2 text-sm text-muted-foreground">
          {v === "general" ? "Name, icon and instructions." : `The ${v} settings.`}
        </TabsContent>
      ))}
    </Tabs>
  ),
}

/** Square, icon-only triggers for switching the view of a panel. Each needs an `aria-label`. */
export const Icon: Story = {
  render: (args) => (
    <Tabs defaultValue="files" className="w-72" {...args}>
      <TabsList variant="icon" aria-label="Panel view">
        <TabsTrigger value="files" aria-label="Files">
          <FolderTreeIcon />
        </TabsTrigger>
        <TabsTrigger value="git" aria-label="Git">
          <GitBranchIcon />
        </TabsTrigger>
      </TabsList>
      <TabsContent value="files" className="text-sm text-muted-foreground">
        The files in this folder.
      </TabsContent>
      <TabsContent value="git" className="text-sm text-muted-foreground">
        The branch and what changed on it.
      </TabsContent>
    </Tabs>
  ),
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole("tab", { name: "Files" })).toHaveAttribute("aria-selected", "true")
    await userEvent.click(canvas.getByRole("tab", { name: "Git" }))
    await expect(canvas.getByRole("tab", { name: "Git" })).toHaveAttribute("aria-selected", "true")
    await expect(canvas.getByText("The branch and what changed on it.")).toBeVisible()
  },
}
