import type { Meta, StoryObj } from "@storybook/react-vite"

import { Button } from "@ui/components/ui/button"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@ui/components/ui/sheet"

const meta = {
  title: "Primitives/Sheet",
  component: Sheet,
} satisfies Meta<typeof Sheet>

export default meta
type Story = StoryObj<typeof meta>

export const Right: Story = {
  render: (args) => (
    <Sheet {...args}>
      <SheetTrigger asChild>
        <Button variant="outline">Open details</Button>
      </SheetTrigger>
      <SheetContent>
        <SheetHeader>
          <SheetTitle>PAW-84</SheetTitle>
          <SheetDescription>Fix the flaky checkout e2e test</SheetDescription>
        </SheetHeader>
        <div className="px-4 text-sm text-muted-foreground">Coder is working on this in worktree checkout-flake.</div>
        <SheetFooter>
          <SheetClose asChild>
            <Button variant="outline">Close</Button>
          </SheetClose>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  ),
}

export const Left: Story = {
  render: (args) => (
    <Sheet {...args}>
      <SheetTrigger asChild>
        <Button variant="outline">Open navigation</Button>
      </SheetTrigger>
      <SheetContent side="left">
        <SheetHeader>
          <SheetTitle>Primepaw</SheetTitle>
          <SheetDescription>On narrow screens the sidebar opens as a sheet.</SheetDescription>
        </SheetHeader>
      </SheetContent>
    </Sheet>
  ),
}
