import { cn } from "@ui/lib/utils"

const sizes = { sm: "size-5 text-[9px]", md: "size-7 text-[11px]", lg: "size-16 text-xl" }

export type AgentAvatarSize = keyof typeof sizes

export interface AgentAvatarProps {
  name: string
  /** Entity accent. The fallback is a gradient from it to 55% black. */
  color?: string
  /** Photo URL. Without one the avatar shows up to two initials. */
  photo?: string
  size?: AgentAvatarSize
  /** Small pulsing `info` dot at the bottom right, for an agent that is working. */
  active?: boolean
  className?: string
}

export function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .map((w) => w[0])
      .join("")
      .slice(0, 2)
      .toUpperCase() || "?"
  )
}

/** An agent's photo, or its initials on its accent color. */
export function AgentAvatar({ name, color = "#64748b", photo, size = "md", active, className }: AgentAvatarProps) {
  const avatar = photo ? (
    <img src={photo} alt="" className={cn("shrink-0 rounded-full object-cover", sizes[size], !active && className)} />
  ) : (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white select-none",
        sizes[size],
        !active && className,
      )}
      style={{ background: `linear-gradient(135deg, ${color}, color-mix(in oklab, ${color} 55%, black))` }}
    >
      {initials(name)}
    </span>
  )
  if (!active) return avatar
  return (
    <span data-slot="agent-avatar" className={cn("relative inline-flex shrink-0", className)}>
      {avatar}
      <span className="absolute -right-0.5 -bottom-0.5 size-2 animate-pulse rounded-full bg-info ring-2 ring-card" />
    </span>
  )
}
