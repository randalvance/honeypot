import type { Meta, StoryObj } from "@storybook/react-vite"
import { MicIcon } from "lucide-react"
import { fn } from "storybook/test"

import {
  PromptInput,
  PromptInputBody,
  PromptInputButton,
  PromptInputFooter,
  PromptInputSubmit,
  PromptInputTextarea,
  PromptInputTools,
} from "@ui/components/ai-elements/prompt-input"
import { Suggestion, Suggestions } from "@ui/components/ai-elements/suggestion"
import { StatusDot } from "@ui/components/primepaw/status-dot"
import { threads } from "@ui/stories/fixtures"

function Home() {
  return (
    <div className="flex min-h-[640px] flex-col items-center justify-center px-4">
      <div className="w-full max-w-2xl space-y-6">
        <h1 className="text-center text-2xl font-semibold tracking-tight sm:text-3xl">What should we work on?</h1>
        <PromptInput className="rounded-2xl bg-card shadow-sm" onSubmit={fn()}>
          <PromptInputBody>
            <PromptInputTextarea placeholder="Ask Triage anything — it picks the workspace, agent and model" className="min-h-14 text-[15px]" />
          </PromptInputBody>
          <PromptInputFooter>
            <PromptInputTools />
            <div className="flex items-center gap-1">
              <PromptInputButton size="icon-sm" aria-label="Dictate" tooltip="Dictate" className="rounded-full">
                <MicIcon className="size-4" />
              </PromptInputButton>
              <PromptInputSubmit className="rounded-full" />
            </div>
          </PromptInputFooter>
        </PromptInput>
        <Suggestions>
          {["Fix the flaky checkout e2e test", "Add pagination to the orders endpoint", "Review the session token refactor"].map((s) => (
            <Suggestion key={s} suggestion={s} />
          ))}
        </Suggestions>
        <section className="space-y-2">
          <h2 className="text-xs font-medium text-muted-foreground">Recent threads</h2>
          <ul className="divide-y rounded-xl border bg-card">
            {threads.slice(0, 4).map((t) => (
              <li key={t.title} className="flex items-center gap-3 px-4 py-2.5 text-sm">
                <StatusDot status={t.status} />
                <span className="min-w-0 flex-1 truncate">{t.title}</span>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {t.workspace} · {t.updated}
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}

const meta = {
  title: "Patterns/Home",
  component: Home,
  parameters: { layout: "fullscreen" },
  tags: ["!autodocs"],
} satisfies Meta<typeof Home>

export default meta

export const Default: StoryObj<typeof meta> = {}
