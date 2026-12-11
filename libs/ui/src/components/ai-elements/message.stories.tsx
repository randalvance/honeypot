import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect, within } from "storybook/test"
import { CopyIcon, RefreshCcwIcon, ThumbsDownIcon, ThumbsUpIcon } from "lucide-react"

import { AgentAvatar } from "@ui/components/primepaw/agent-avatar"
import { agents } from "@ui/stories/fixtures"
import { skipA11yRules } from "@ui/stories/a11y"
import { Message, MessageAction, MessageActions, MessageContent, MessageResponse } from "@ui/components/ai-elements/message"

const meta = {
  title: "AI Elements/Message",
  component: Message,
  args: { from: "assistant" },
  argTypes: { from: { control: "inline-radio", options: ["user", "assistant"] } },
  decorators: [
    (Story) => (
      <div className="w-[42rem]">
        <Story />
      </div>
    ),
  ],
  parameters: {
    docs: { description: { component: "One turn in a thread. The user's turn sits right on a `secondary` bubble; the assistant's is unboxed, with markdown rendered by Streamdown." } },
  },
} satisfies Meta<typeof Message>

export default meta
type Story = StoryObj<typeof meta>

export const User: Story = {
  args: { from: "user" },
  render: (args) => (
    <Message {...args}>
      <MessageContent>
        <p>Figure out why the checkout test is flaky on CI and fix it</p>
      </MessageContent>
    </Message>
  ),
}

const reply = `The flake comes from a **fixed 2s wait** before the payment iframe loads. On CI the iframe sometimes takes longer.

1. Replace \`waitForTimeout(2000)\` with a locator assertion on the iframe.
2. Rerun \`checkout.spec.ts\` 20 times to confirm.

\`\`\`ts
await expect(page.frameLocator("#payment").getByText("Visa •••• 4242")).toBeVisible()
\`\`\`

Routing to **Coder** in the Storefront workspace.`

export const Assistant: Story = {
  // Streamdown renders fenced code in a scrollable div without tabindex. Upstream markup.
  parameters: skipA11yRules("scrollable-region-focusable"),
  render: (args) => (
    <Message {...args}>
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <AgentAvatar {...agents.triage} size="sm" />
        Triage
      </div>
      <MessageContent className="w-full">
        <MessageResponse>{reply}</MessageResponse>
      </MessageContent>
      <MessageActions>
        <MessageAction tooltip="Copy">
          <CopyIcon className="size-3.5" />
        </MessageAction>
        <MessageAction tooltip="Retry">
          <RefreshCcwIcon className="size-3.5" />
        </MessageAction>
        <MessageAction tooltip="Good response">
          <ThumbsUpIcon className="size-3.5" />
        </MessageAction>
        <MessageAction tooltip="Bad response">
          <ThumbsDownIcon className="size-3.5" />
        </MessageAction>
      </MessageActions>
    </Message>
  ),
}

/** A Markdown document shown inside a page section: `headingOffset` moves its headings below the page's own. */
export const EmbeddedDocument: Story = {
  render: () => (
    <section className="w-[32rem]">
      <h2 className="mb-2 text-sm font-semibold">Instructions</h2>
      <div className="rounded-lg border p-4 text-sm">
        <MessageResponse headingOffset={2}>
          {"# PR writer\n\nTitle: imperative, under 60 characters.\n\n## Body\n\nWhat changed, why, how it was tested."}
        </MessageResponse>
      </div>
    </section>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement)
    await expect(await canvas.findByRole("heading", { level: 3, name: "PR writer" })).toBeVisible()
    await expect(canvas.getByRole("heading", { level: 4, name: "Body" })).toBeVisible()
  },
}
