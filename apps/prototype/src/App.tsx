import { useEffect } from "react"
import { PageHeader, SidebarInset, SidebarProvider, ThemeProvider, Toaster, TooltipProvider } from "@primepaw/ui"

import { AppSidebar } from "@/components/app-sidebar"
import { Home } from "@/components/chat/home"
import { ThreadView } from "@/components/thread/thread-view"
import { FilesProvider } from "@/data/files-store"
import { GitProvider } from "@/data/git-store"
import { StoreProvider } from "@/data/store"
import { getLastAppHash, isSettingsRoute, navigate, useRoute } from "@/lib/router"
import { AgentsPage } from "@/pages/agents-page"
import { FactoriesPage } from "@/pages/factories-page"
import { GeneralSettingsPage } from "@/pages/general-settings-page"
import { InboxPage } from "@/pages/inbox-page"
import { McpPage } from "@/pages/mcp-page"
import { SkillsPage } from "@/pages/skills-page"
import { WorkspacesPage } from "@/pages/workspaces-page"

/** Toasts sit bottom right, except where the composer is: there they move to the top, clear of it. */
function Toasts() {
  const route = useRoute()
  const composing = route.name === "thread" || route.name === "home"
  return <Toaster position={composing ? "top-right" : "bottom-right"} offset={composing ? { top: 60, right: 16 } : 16} />
}

function Workspace() {
  const route = useRoute()

  const inSettings = isSettingsRoute(route)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey
      if (mod && e.key.toLowerCase() === "n") {
        e.preventDefault()
        navigate({ name: "home" })
      } else if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "i") {
        e.preventDefault()
        navigate({ name: "inbox", tab: "needs" })
      } else if (mod && e.key === ",") {
        e.preventDefault()
        navigate({ name: "settings" })
      } else if (e.key === "Escape" && inSettings && !e.defaultPrevented) {
        // Leave settings — but not while typing, or when a dialog/menu/popover is open.
        const el = document.activeElement
        const typing = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || (el as HTMLElement)?.isContentEditable
        const overlayOpen = document.querySelector('[role="dialog"], [role="menu"], [role="listbox"], [data-radix-popper-content-wrapper]')
        if (!typing && !overlayOpen) location.hash = getLastAppHash()
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [inSettings])

  return (
    <SidebarInset className="h-svh overflow-hidden">
      {route.name === "home" && (
        <div className="flex h-svh flex-col">
          <PageHeader>
            <h2 className="text-sm font-medium">New thread</h2>
          </PageHeader>
          <Home />
        </div>
      )}
      {route.name === "thread" && <ThreadView />}
      {route.name === "workspaces" && <WorkspacesPage id={route.id} />}
      {route.name === "agents" && <AgentsPage id={route.id} />}
      {route.name === "inbox" && <InboxPage tab={route.tab} id={route.id} />}
      {route.name === "factories" && <FactoriesPage id={route.id} cardId={route.cardId} />}
      {route.name === "settings" && <GeneralSettingsPage />}
      {route.name === "skills" && <SkillsPage id={route.id} />}
      {route.name === "mcp" && <McpPage id={route.id} />}
    </SidebarInset>
  )
}

export default function App() {
  return (
    <ThemeProvider>
      <TooltipProvider delayDuration={300}>
        <StoreProvider>
          <FilesProvider>
            <GitProvider>
              <SidebarProvider>
                <AppSidebar />
                <Workspace />
              </SidebarProvider>
              <Toasts />
            </GitProvider>
          </FilesProvider>
        </StoreProvider>
      </TooltipProvider>
    </ThemeProvider>
  )
}
