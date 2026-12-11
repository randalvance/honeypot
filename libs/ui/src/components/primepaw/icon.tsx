import type { LucideProps } from "lucide-react"

import { icons, type IconName } from "@ui/lib/icons"
import { cn } from "@ui/lib/utils"

export interface IconProps extends Omit<LucideProps, "ref"> {
  /** A key from the curated set (`iconNames`). Unknown names fall back to `folder`. */
  name: IconName | (string & {})
  /** Accessible name. Without one the icon is decorative (`aria-hidden`). */
  label?: string
}

/**
 * One of the 30 curated Lucide glyphs a person can pick for a workspace or
 * factory. For any other icon, import it from `lucide-react` directly.
 */
export function Icon({ name, label, className, ...props }: IconProps) {
  const Glyph = icons[name as IconName] ?? icons.folder
  return (
    <Glyph
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? "img" : undefined}
      className={cn("size-4 shrink-0", className)}
      {...props}
    />
  )
}
