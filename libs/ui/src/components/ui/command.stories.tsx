import type { Meta, StoryObj } from "@storybook/react-vite"
import { BotIcon, MessageSquareIcon, PlusIcon, SettingsIcon } from "lucide-react"

import { skipA11yRules } from "@ui/stories/a11y"
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator, CommandShortcut } from "@ui/components/ui/command"

const meta = {
  title: "Primitives/Command",
  component: Command,
} satisfies Meta<typeof Command>

export default meta
type Story = StoryObj<typeof meta>

export const Palette: Story = {
  // cmdk puts group wrappers and separators inside its role="listbox", which axe rejects. Upstream markup.
  parameters: skipA11yRules("aria-required-children"),
  render: (args) => (
    <Command className="w-96 rounded-xl border" {...args}>
      <CommandInput placeholder="Search threads and commands…" />
      <CommandList>
        <CommandEmpty>No results.</CommandEmpty>
        <CommandGroup heading="Actions">
          <CommandItem>
            <PlusIcon /> New thread
            <CommandShortcut>⌘N</CommandShortcut>
          </CommandItem>
          <CommandItem>
            <SettingsIcon /> Settings
            <CommandShortcut>⌘,</CommandShortcut>
          </CommandItem>
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Threads">
          <CommandItem>
            <MessageSquareIcon /> Fix the flaky checkout e2e test
          </CommandItem>
          <CommandItem>
            <MessageSquareIcon /> Add pagination to the orders endpoint
          </CommandItem>
        </CommandGroup>
        <CommandGroup heading="Agents">
          <CommandItem>
            <BotIcon /> Reviewer
          </CommandItem>
        </CommandGroup>
      </CommandList>
    </Command>
  ),
}
