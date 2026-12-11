import type { Meta, StoryObj } from "@storybook/react-vite"
import { MessageSquareIcon } from "lucide-react"

import { AgentAvatar } from "@ui/components/primepaw/agent-avatar"
import { agents } from "@ui/stories/fixtures"
import { Conversation, ConversationContent, ConversationEmptyState, ConversationScrollButton } from "@ui/components/ai-elements/conversation"
import { Message, MessageContent, MessageResponse } from "@ui/components/ai-elements/message"
import { Reasoning, ReasoningContent, ReasoningTrigger } from "@ui/components/ai-elements/reasoning"
import { Tool, ToolContent, ToolHeader, ToolInput, ToolOutput } from "@ui/components/ai-elements/tool"

const meta = {
  title: "AI Elements/Conversation",
  component: Conversation,
  args: { children: null },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Conversation>

export default meta
type Story = StoryObj<typeof meta>

export const Thread: Story = {
  render: (args) => (
    <div className="flex h-[640px] flex-col">
      <Conversation className="flex-1" {...args}>
        <ConversationContent className="mx-auto w-full max-w-3xl gap-6 px-4 py-6">
          <Message from="user">
            <MessageContent>
              <p>Figure out why the checkout test is flaky on CI and fix it</p>
            </MessageContent>
          </Message>
          <Message from="assistant">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <AgentAvatar {...agents.triage} size="sm" />
              Triage
            </div>
            <MessageContent className="w-full">
              <Reasoning duration={4}>
                <ReasoningTrigger />
                <ReasoningContent>
                  The request mentions a flaky checkout test on CI. The Storefront workspace owns checkout. I should look at recent CI runs first.
                </ReasoningContent>
              </Reasoning>
              <Tool>
                <ToolHeader type="dynamic-tool" toolName="search_ci_runs" title="Search CI runs" state="output-available" />
                <ToolContent>
                  <ToolInput input={{ workflow: "e2e", test: "checkout.spec.ts", status: "failed", limit: 20 }} />
                  <ToolOutput output={{ failures: 6, runs: 20, lastFailure: "2h ago" }} errorText={undefined} />
                </ToolContent>
              </Tool>
              <Tool>
                <ToolHeader type="dynamic-tool" toolName="select_workspace" title="Select workspace · Storefront" state="output-available" />
                <ToolContent>
                  <ToolInput input={{ hint: "checkout" }} />
                  <ToolOutput output={{ workspace: "Storefront" }} errorText={undefined} />
                </ToolContent>
              </Tool>
              <MessageResponse>
                {"`checkout.spec.ts` failed **6 of the last 20** runs, always waiting on the payment iframe. Routing to **Coder** in Storefront."}
              </MessageResponse>
            </MessageContent>
          </Message>
          <Message from="user">
            <MessageContent>
              <p>Thanks. Ping me when the PR is up.</p>
            </MessageContent>
          </Message>
          <Message from="assistant">
            <MessageContent>
              <MessageResponse>{"Coder opened branch `checkout-flake` and is rerunning `checkout.spec.ts` 20 times."}</MessageResponse>
            </MessageContent>
          </Message>
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>
    </div>
  ),
}

export const EmptyState: Story = {
  render: (args) => (
    <div className="flex h-80 flex-col">
      <Conversation className="flex-1" {...args}>
        <ConversationContent className="h-full">
          <ConversationEmptyState
            icon={<MessageSquareIcon className="size-8" />}
            title="No messages yet"
            description="Ask Triage anything — it picks the workspace, agent and model"
          />
        </ConversationContent>
      </Conversation>
    </div>
  ),
}
