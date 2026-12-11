import type { Meta, StoryObj } from "@storybook/react-vite"

import { Icon } from "@ui/components/primepaw/icon"
import { iconNames } from "@ui/lib/icons"

function IconSet() {
  return (
    <div className="max-w-3xl space-y-4 p-6">
      <p className="text-sm text-muted-foreground">
        Lucide, 24px grid, 2px round strokes, in currentColor. 16px by default, 14px in small buttons and 12px in badges. These 30 are
        the set a person picks from for a workspace or factory. No emoji and no second icon family.
      </p>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {iconNames.map((name) => (
          <div key={name} className="flex flex-col items-center gap-2 rounded-lg border bg-card p-3">
            <Icon name={name} className="size-5" />
            <code className="text-[11px] text-muted-foreground">{name}</code>
          </div>
        ))}
      </div>
    </div>
  )
}

const meta = {
  title: "Foundations/Icons",
  component: IconSet,
  parameters: { layout: "fullscreen" },
  tags: ["!autodocs"],
} satisfies Meta<typeof IconSet>

export default meta

export const CuratedSet: StoryObj<typeof meta> = {}
