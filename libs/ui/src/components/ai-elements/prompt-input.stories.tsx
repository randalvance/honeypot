import type { Meta, StoryObj } from "@storybook/react-vite"
import { MicIcon, PaperclipIcon } from "lucide-react"
import { expect, fn } from "storybook/test"

import {
  PromptInput,
  PromptInputBody,
  PromptInputButton,
  PromptInputFooter,
  PromptInputSelect,
  PromptInputSelectContent,
  PromptInputSelectItem,
  PromptInputSelectTrigger,
  PromptInputSelectValue,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@ui/components/ai-elements/prompt-input"

const meta = {
  title: "AI Elements/PromptInput",
  component: PromptInput,
  args: { onSubmit: fn() },
  decorators: [
    (Story) => (
      <div className="w-[42rem]">
        <Story />
      </div>
    ),
  ],
  parameters: {
    docs: {
      description: {
        component:
          "The Triage composer is deliberately just a prompt, a mic and send: no workspace, agent or model pickers. Triage decides those from what you write.",
      },
    },
  },
} satisfies Meta<typeof PromptInput>

export default meta
type Story = StoryObj<typeof meta>

type ComposerProps = { status?: "ready" | "submitted" | "streaming" | "error"; listening?: boolean }

function Composer({ status = "ready", listening = false, ...args }: ComposerProps & Partial<React.ComponentProps<typeof PromptInput>>) {
  return (
    <PromptInput className="rounded-2xl bg-card shadow-sm" onSubmit={fn()} {...args}>
      <PromptInputBody>
        <PromptInputTextarea
          placeholder={listening ? "Listening…" : "Ask Triage anything — it picks the workspace, agent and model"}
          className="min-h-14 text-[15px]"
        />
      </PromptInputBody>
      <PromptInputFooter>
        <PromptInputTools>
          {listening && <span className="px-2 text-xs text-muted-foreground">Listening…</span>}
        </PromptInputTools>
        <div className="flex items-center gap-1">
          <PromptInputButton
            variant={listening ? "destructive" : "ghost"}
            size="icon-sm"
            aria-label={listening ? "Stop dictation" : "Dictate"}
            tooltip={listening ? "Stop" : "Dictate"}
            className="rounded-full"
          >
            <MicIcon className="size-4" />
          </PromptInputButton>
          <PromptInputSubmit status={status} className="rounded-full" />
        </div>
      </PromptInputFooter>
    </PromptInput>
  )
}

export const TriageComposer: Story = {
  render: (args) => <Composer {...args} />,
  play: async ({ args, canvas, userEvent }) => {
    const prompt = canvas.getByRole("textbox")
    await userEvent.type(prompt, "Fix the flaky checkout e2e test{Enter}")
    await expect(args.onSubmit).toHaveBeenCalledWith(expect.objectContaining({ text: "Fix the flaky checkout e2e test" }), expect.anything())
  },
}
export const Streaming: Story = { render: (args) => <Composer {...args} status="streaming" /> }
export const Listening: Story = { render: (args) => <Composer {...args} listening /> }

export const WithTools: Story = {
  render: (args) => (
    <PromptInput className="rounded-2xl bg-card shadow-sm" {...args}>
      <PromptInputBody>
        <PromptInputTextarea placeholder="Reply to Coder…" />
      </PromptInputBody>
      <PromptInputFooter>
        <PromptInputTools>
          <PromptInputButton tooltip="Attach files" aria-label="Attach files">
            <PaperclipIcon className="size-4" />
          </PromptInputButton>
          <PromptInputSelect defaultValue="sonnet">
            <PromptInputSelectTrigger aria-label="Model">
              <PromptInputSelectValue />
            </PromptInputSelectTrigger>
            <PromptInputSelectContent>
              <PromptInputSelectItem value="opus">Claude Opus</PromptInputSelectItem>
              <PromptInputSelectItem value="sonnet">Claude Sonnet</PromptInputSelectItem>
              <PromptInputSelectItem value="haiku">Claude Haiku</PromptInputSelectItem>
            </PromptInputSelectContent>
          </PromptInputSelect>
        </PromptInputTools>
        <PromptInputSubmit className="rounded-full" />
      </PromptInputFooter>
    </PromptInput>
  ),
}
