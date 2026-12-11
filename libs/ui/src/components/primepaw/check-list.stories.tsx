import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect } from "storybook/test"

import { CheckList, CheckRow, type Check } from "@ui/components/primepaw/check-list"

const passed: Check[] = [
  { name: "typecheck", status: "passed", duration: "48s" },
  { name: "unit", status: "passed", duration: "2m 14s" },
  { name: "e2e", status: "passed", duration: "6m 02s" },
  { name: "a11y", status: "passed", duration: "1m 31s" },
  { name: "bundle size", status: "passed", duration: "22s" },
]

const meta = {
  title: "Primepaw/CheckList",
  component: CheckList,
  args: { checks: passed },
  decorators: [(Story) => <div className="w-96">{Story()}</div>],
  parameters: {
    docs: {
      description: {
        component:
          "The checks on a change, such as a CI run. The heading counts them: how many passed, or what is in the way (failed first, then running). Each `CheckRow` is a status icon, the name, then the status in words and its duration, so colour never carries it alone.",
      },
    },
  },
} satisfies Meta<typeof CheckList>

export default meta
type Story = StoryObj<typeof meta>

export const Passed: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Checks · 5 of 5 passed")).toBeVisible()
    await expect(canvas.getAllByRole("listitem")).toHaveLength(5)
  },
}

export const Running: Story = {
  args: {
    checks: [
      { name: "typecheck", status: "passed", duration: "48s" },
      { name: "unit", status: "passed", duration: "2m 14s" },
      { name: "e2e", status: "running" },
      { name: "a11y", status: "running" },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Checks · 2 of 4 running")).toBeVisible()
  },
}

/** A failure leads the count, and a check with `href` links to its log. */
export const Failed: Story = {
  args: {
    checks: [
      { name: "typecheck", status: "passed", duration: "48s" },
      { name: "unit", status: "passed", duration: "2m 14s" },
      { name: "e2e", status: "failed", duration: "5m 47s", href: "#e2e-log" },
      { name: "bundle size", status: "skipped" },
    ],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Checks · 1 of 4 failed")).toBeVisible()
    await expect(canvas.getByRole("link", { name: "e2e" })).toHaveAttribute("href", "#e2e-log")
  },
}

export const Titled: Story = { args: { title: "Required checks", checks: passed.slice(0, 2) } }

/** Rows on their own, for a list you draw yourself. */
export const Rows: Story = {
  render: () => (
    <ul className="divide-y rounded-lg border">
      <CheckRow name="deploy preview" status="running" />
      <CheckRow name="a very long check name that has to truncate before it reaches the status on the right" status="passed" duration="12m 08s" />
    </ul>
  ),
}
