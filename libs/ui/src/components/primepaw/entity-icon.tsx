import { CheckIcon } from "lucide-react"

import { accentColors, iconNames, icons, type IconName } from "@ui/lib/icons"
import { cn } from "@ui/lib/utils"
import { Button } from "@ui/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@ui/components/ui/popover"

const sizes = {
  sm: "size-5 rounded [&_svg]:size-3",
  md: "size-7 rounded-md [&_svg]:size-4",
  lg: "size-12 rounded-xl [&_svg]:size-6",
}

export type EntityIconSize = keyof typeof sizes

export interface EntityIconProps {
  icon: IconName | (string & {})
  /** One of the entity accents (`entityColors`), or any CSS color. */
  color: string
  size?: EntityIconSize
  /** Disabled factory: 50% opacity and grayscale. */
  muted?: boolean
  className?: string
}

/** A tinted rounded square with a Lucide glyph. Used for workspaces and factories. */
export function EntityIcon({ icon, color, size = "md", muted, className }: EntityIconProps) {
  const Glyph = icons[icon as IconName] ?? icons.folder
  return (
    <span
      aria-hidden
      data-slot="entity-icon"
      className={cn(
        "inline-flex shrink-0 items-center justify-center",
        sizes[size],
        muted && "opacity-50 grayscale",
        className,
      )}
      style={{ background: `color-mix(in oklab, ${color} 20%, transparent)`, color }}
    >
      <Glyph />
    </span>
  )
}

export interface IconPickerProps {
  icon: IconName
  color: string
  onChange: (next: { icon: IconName; color: string }) => void
  size?: EntityIconSize
}

/** Click the icon to choose a glyph and accent color. */
export function IconPicker({ icon, color, onChange, size = "lg" }: IconPickerProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" className="size-auto rounded-xl p-0.5" aria-label="Change icon">
          <EntityIcon icon={icon} color={color} size={size} />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 space-y-3" aria-label="Choose an icon and color">
        <div className="grid grid-cols-8 gap-1">
          {iconNames.map((name) => {
            const Glyph = icons[name]
            return (
              <button
                key={name}
                type="button"
                title={name}
                aria-label={name}
                aria-pressed={name === icon}
                onClick={() => onChange({ icon: name, color })}
                className={cn(
                  "flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                  name === icon && "bg-accent text-foreground ring-1 ring-ring",
                )}
              >
                <Glyph className="size-4" />
              </button>
            )
          })}
        </div>
        <div className="flex flex-wrap gap-1.5 border-t pt-3">
          {accentColors.map((c) => (
            <button
              key={c}
              type="button"
              aria-label={`Color ${c}`}
              aria-pressed={c === color}
              onClick={() => onChange({ icon, color: c })}
              className="flex size-6 items-center justify-center rounded-full ring-offset-2 ring-offset-popover focus-visible:ring-2"
              style={{ background: c }}
            >
              {c === color && <CheckIcon className="size-3.5 text-white" />}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
