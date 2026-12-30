import * as React from "react"
import { X, type LucideIcon } from "lucide-react"
import { cn } from "@workspace/ui/lib/utils"

export type NoticeTone = "danger" | "warning" | "maintenance" | "info"

/** Couleurs pleines : le bandeau se lit aussi bien sur la photo que sur une page claire ou sombre. */
const TONES: Record<NoticeTone, string> = {
  danger: "bg-[#af2128] text-white",
  warning: "bg-[#ffdf9e] text-[#2e1e08]",
  maintenance: "bg-[#103fc6] text-white",
  info: "bg-nuit text-white shadow-[inset_0_0_0_1px_rgba(191,205,242,.24)]",
}

/** Bandeau sous la barre du haut : licence et annonces de l'éditeur. */
export function NoticeBar({
  tone,
  icon: Icon,
  children,
  onDismiss,
  dismissLabel,
  ...props
}: Omit<React.ComponentProps<"aside">, "className"> & {
  tone: NoticeTone
  icon: LucideIcon
  onDismiss?: () => void
  dismissLabel?: string
}) {
  return (
    <aside
      {...props}
      className={cn(
        "relative z-20 mx-(--page) mb-3 flex shrink-0 animate-in items-start gap-3 rounded-xl px-4 py-3 text-sm font-medium duration-200 fade-in-0 slide-in-from-top-2",
        TONES[tone]
      )}
    >
      <Icon className="mt-px size-[19px] shrink-0" aria-hidden="true" />
      {/* Le message entier reste lisible : une annonce coupée sur une ligne perdait sa date ou sa consigne. */}
      <div className="max-h-32 min-w-0 flex-1 overflow-y-auto break-words">{children}</div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label={dismissLabel}
          className="-my-1.5 -mr-2 flex size-8 shrink-0 items-center justify-center rounded-lg transition-colors hover:bg-black/12 focus-visible:outline-3 focus-visible:outline-current"
        >
          <X className="size-4" aria-hidden="true" />
        </button>
      )}
    </aside>
  )
}
