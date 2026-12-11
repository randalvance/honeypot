import { cn } from "@primepaw/ui"

/** A file path in a conversation that opens the file. It looks like inline code, underlined. */
export function FileLink({ className, children, ...props }: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      data-slot="file-link"
      className={cn(
        "rounded bg-muted px-1.5 py-0.5 text-left font-mono text-[0.875em] break-all underline decoration-foreground/40 decoration-dotted underline-offset-4 outline-none hover:bg-accent hover:text-accent-foreground hover:decoration-solid focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      {...props}
    >
      {children}
    </button>
  )
}
