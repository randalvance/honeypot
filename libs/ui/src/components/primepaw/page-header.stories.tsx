import type { Meta, StoryObj } from "@storybook/react-vite"
import { PlusIcon } from "lucide-react"

import { Button } from "@ui/components/ui/button"
import { SidebarProvider } from "@ui/components/ui/sidebar"
import { EntityIcon } from "@ui/components/primepaw/entity-icon"
import { PageHeader, PageTitle } from "@ui/components/primepaw/page-header"

const meta = {
  title: "Primepaw/PageHeader",
  component: PageHeader,
  parameters: { layout: "fullscreen", docs: { description: { component: "The 48px bar at the top of every page." } } },
  decorators: [
    (Story) => (
      <SidebarProvider className="min-h-0">
        <div className="w-full">
          <Story />
        </div>
      </SidebarProvider>
    ),
  ],
} satisfies Meta<typeof PageHeader>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  args: {
    children: (
      <>
        <PageTitle count={4}>Agents</PageTitle>
        <Button size="sm" className="ml-auto">
          <PlusIcon data-icon="inline-start" /> New agent
        </Button>
      </>
    ),
  },
}

export const Factory: Story = {
  args: {
    children: (
      <>
        <EntityIcon icon="factory" color="#f97316" size="sm" />
        <PageTitle>Bug bash</PageTitle>
      </>
    ),
  },
}

export const WithoutTrigger: Story = { args: { sidebarTrigger: false, children: <PageTitle>Settings</PageTitle> } }
