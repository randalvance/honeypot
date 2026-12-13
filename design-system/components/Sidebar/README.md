# Sidebar

The app's left rail: the app mark, New thread, Factories and the thread list grouped by day, with Settings in the footer.

- 256px wide on `sidebar` with a `sidebar-border` right edge. Rows are 32px `SidebarMenuButton`s with 8px padding, `radius-md` and a 16px icon. Hover and active rows use `sidebar-accent`; active rows are also medium weight.
- Group labels are 12px medium at 70% `sidebar-foreground`.
- Thread rows are tall: a StatusDot, the title, and a 12px `muted-foreground` subtitle "Workspace · Agent".
- Badges sit at the right edge: counts in tabular numbers, a 6px dot for running or error, and "OFF" in 10px caps for a disabled factory.
- In Settings mode the same rail lists General, Workspaces, Agents, Skills and MCP servers.

From `libs/ui/src/components/ui/sidebar.tsx` in `@primepaw/ui`: `SidebarProvider`, `Sidebar`, `SidebarHeader`, `SidebarContent`, `SidebarGroup`, `SidebarMenu`, `SidebarMenuButton`, `SidebarMenuBadge`, `SidebarFooter` and the rest.
