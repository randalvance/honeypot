import type { Meta, StoryObj } from "@storybook/react-vite"
import { expect } from "storybook/test"

import { Reasoning, ReasoningContent, ReasoningTrigger } from "@ui/components/ai-elements/reasoning"

const thoughts =
  "The request mentions a flaky checkout test on CI. Storefront owns checkout, so that is the workspace. I'll check recent CI runs for `checkout.spec.ts` before routing to Coder."

const meta = {
  title: "AI Elements/Reasoning",
  component: Reasoning,
  decorators: [
    (Story) => (
      <div className="w-[36rem]">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof Reasoning>

export default meta
type Story = StoryObj<typeof meta>

export const Finished: Story = {
  args: { duration: 4 },
  render: (args) => (
    <Reasoning {...args}>
      <ReasoningTrigger />
      <ReasoningContent>{thoughts}</ReasoningContent>
    </Reasoning>
  ),
}

export const Toggle: Story = {
  args: { duration: 4 },
  render: Finished.render,
  play: async ({ canvas, userEvent }) => {
    const trigger = canvas.getByRole("button", { name: /Thought for 4 seconds/ })
    await expect(trigger).toHaveAttribute("aria-expanded", "false")
    await userEvent.click(trigger)
    await expect(trigger).toHaveAttribute("aria-expanded", "true")
    await expect(canvas.getByText(/Storefront owns checkout/)).toBeVisible()
  },
}

export const Open: Story = { args: { duration: 4, defaultOpen: true }, render: Finished.render }
export const Streaming: Story = { args: { isStreaming: true }, render: Finished.render }
