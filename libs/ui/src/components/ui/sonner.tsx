import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from "lucide-react"
import { useSyncExternalStore } from "react"
import { Toaster as Sonner, toast, type ToasterProps } from "sonner"

/** Follow `data-appearance` on `<html>`, which `ThemeProvider` (or the host) keeps in step with the theme. */
function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-appearance"] })
  return () => observer.disconnect()
}
const getAppearance = () => (document.documentElement.dataset.appearance === "light" ? "light" : "dark")

/**
 * The toast region. Mount it once, then call `toast()` from anywhere. Toasts use
 * the theme's `popover` surface; an action renders as a small primary button.
 */
function Toaster({ ...props }: ToasterProps) {
  const appearance = useSyncExternalStore(subscribe, getAppearance, () => "dark" as const)

  return (
    <Sonner
      theme={appearance}
      className="toaster group"
      icons={{
        success: <CircleCheckIcon className="size-4" />,
        info: <InfoIcon className="size-4" />,
        warning: <TriangleAlertIcon className="size-4" />,
        error: <OctagonXIcon className="size-4" />,
        loading: <Loader2Icon className="size-4 animate-spin" />,
      }}
      style={
        {
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast font-sans!",
          description: "text-muted-foreground!",
          actionButton: "bg-primary! text-primary-foreground! font-medium!",
          cancelButton: "bg-muted! text-foreground!",
        },
      }}
      {...props}
    />
  )
}

export { Toaster, toast }
