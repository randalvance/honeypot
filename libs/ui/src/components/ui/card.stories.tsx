import type { Meta, StoryObj } from "@storybook/react-vite"
import { EllipsisIcon } from "lucide-react"

import { Button } from "@ui/components/ui/button"
import { Card, CardAction, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@ui/components/ui/card"

const meta = {
  title: "Primitives/Card",
  component: Card,
  argTypes: { size: { control: "inline-radio", options: ["default", "sm"] } },
} satisfies Meta<typeof Card>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  render: (args) => (
    <Card className="w-96" {...args}>
      <CardHeader>
        <CardTitle>Orders API</CardTitle>
        <CardDescription>Node service for orders, payments and refunds.</CardDescription>
        <CardAction>
          <Button variant="ghost" size="icon-sm" aria-label="More">
            <EllipsisIcon />
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="text-muted-foreground">3 agents · 5 skills · 2 MCP servers</CardContent>
      <CardFooter className="justify-end gap-2 border-t py-3">
        <Button variant="outline" size="sm">
          Cancel
        </Button>
        <Button size="sm">Open workspace</Button>
      </CardFooter>
    </Card>
  ),
}

export const Small: Story = {
  render: (args) => (
    <Card size="sm" className="w-80" {...args}>
      <CardHeader>
        <CardTitle>Reviewer</CardTitle>
        <CardDescription>Checks the diff before it merges.</CardDescription>
      </CardHeader>
    </Card>
  ),
}
