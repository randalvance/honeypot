import type { Meta, StoryObj } from "@storybook/react-vite"
import { BotIcon, FactoryIcon, PlusIcon, SearchIcon, SettingsIcon } from "lucide-react"

import { AppMark } from "@ui/components/primepaw/app-mark"
import { EntityIcon } from "@ui/components/primepaw/entity-icon"
import { PageHeader, PageTitle } from "@ui/components/primepaw/page-header"
import { StatusDot } from "@ui/components/primepaw/status-dot"
import { threads, workspaces } from "@ui/stories/fixtures"
import { Kbd } from "@ui/components/ui/kbd"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupAction,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
} from "@ui/components/ui/sidebar"

const meta = {
  title: "Primitives/Sidebar",
  component: SidebarProvider,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof SidebarProvider>

export default meta
type Story = StoryObj<typeof meta>

export const AppRail: Story = {
  render: (args) => (
    <SidebarProvider className="min-h-[560px]" {...args}>
      <Sidebar collapsible="offcanvas">
        <SidebarHeader className="gap-3">
          <AppMark />
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton isActive>
                <PlusIcon /> New thread
              </SidebarMenuButton>
              <SidebarMenuBadge>
                <Kbd>⌘N</Kbd>
              </SidebarMenuBadge>
            </SidebarMenuItem>
            <SidebarMenuItem>
              <SidebarMenuButton>
                <SearchIcon /> Search
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupLabel>Factories</SidebarGroupLabel>
            <SidebarGroupAction aria-label="Create factory">
              <PlusIcon />
            </SidebarGroupAction>
            <SidebarGroupContent>
              <SidebarMenu>
                {workspaces.slice(0, 2).map((w) => (
                  <SidebarMenuItem key={w.name}>
                    <SidebarMenuButton>
                      <EntityIcon icon={w.icon} color={w.color} size="sm" />
                      {w.name}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
          <SidebarGroup>
            <SidebarGroupLabel>Threads</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {threads.map((t, i) => (
                  <SidebarMenuItem key={t.title}>
                    <SidebarMenuButton size="lg" isActive={i === 0} className="h-auto py-1.5">
                      <StatusDot status={t.status} className="mt-1.5 self-start" />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate">{t.title}</span>
                        <span className="truncate text-xs text-muted-foreground">
                          {t.workspace} · {t.updated}
                        </span>
                      </span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton>
                <SettingsIcon /> Settings
              </SidebarMenuButton>
              <SidebarMenuBadge>
                <Kbd>⌘,</Kbd>
              </SidebarMenuBadge>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarFooter>
      </Sidebar>
      <SidebarInset>
        <PageHeader>
          <FactoryIcon className="size-4 text-muted-foreground" />
          <PageTitle>Fix the flaky checkout e2e test</PageTitle>
          <span className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
            <BotIcon className="size-3.5" /> Coder
          </span>
        </PageHeader>
        <div className="p-6 text-sm text-muted-foreground">Press ⌘B or the toggle to collapse the sidebar.</div>
      </SidebarInset>
    </SidebarProvider>
  ),
}
