import type { Meta, StoryObj } from "@storybook/react-vite"

import { ScrollArea, ScrollBar } from "@ui/components/ui/scroll-area"

const meta = {
  title: "Primitives/ScrollArea",
  component: ScrollArea,
} satisfies Meta<typeof ScrollArea>

export default meta
type Story = StoryObj<typeof meta>

const tools = ["search_ci_runs", "fetch_pull_request", "query_traces", "search_codebase", "list_issues", "create_branch", "run_tests", "read_file", "write_file", "comment_on_pr", "merge_pull_request", "get_deploy_status"]

export const Vertical: Story = {
  render: (args) => (
    <ScrollArea className="h-48 w-64 rounded-lg border" {...args}>
      <ul className="p-2 font-mono text-xs">
        {tools.map((t) => (
          <li key={t} className="rounded-md px-2 py-1.5 hover:bg-muted">
            {t}
          </li>
        ))}
      </ul>
    </ScrollArea>
  ),
}

export const Horizontal: Story = {
  render: (args) => (
    <ScrollArea className="w-80 rounded-lg border whitespace-nowrap" {...args}>
      <div className="flex gap-2 p-2">
        {tools.map((t) => (
          <span key={t} className="rounded-full border px-3 py-1 font-mono text-xs">
            {t}
          </span>
        ))}
      </div>
      <ScrollBar orientation="horizontal" />
    </ScrollArea>
  ),
}
