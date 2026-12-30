import * as React from "react"
import type { LucideIcon } from "lucide-react"
import { IconBubble, type Tone } from "@workspace/ui/components/icon-tile"
import { cn } from "@workspace/ui/lib/utils"

export interface TimelineEvent {
  id: string
  icon: LucideIcon
  tone: Tone
  title: React.ReactNode
  /** « Hier », « 12/03/2026 à 09:40 ». */
  when: React.ReactNode
  text?: React.ReactNode
}

/** Frise d'une fiche : ce qui s'est passé, le plus récent en haut. Dans une place étroite, la date passe sous le titre. */
export function Timeline({ events, className }: { events: readonly TimelineEvent[]; className?: string }) {
  return (
    <ol className={cn("px-3.5 pt-2", className)}>
      {events.map(({ id, icon, tone, title, when, text }, index) => (
        <li key={id} className="relative flex gap-3.5 pb-4">
          {index < events.length - 1 && <span aria-hidden="true" className="absolute top-10.5 bottom-1 left-[calc(--spacing(4.75)-0.5px)] w-px bg-border" />}
          <IconBubble icon={icon} tone={tone} className="size-9.5" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <p className="min-w-0 text-sm font-semibold break-words text-foreground">{title}</p>
              <p className="shrink-0 text-xs whitespace-nowrap text-muted-foreground tabular-nums">{when}</p>
            </div>
            {text && <div className="text-xs break-words text-muted-foreground tabular-nums">{text}</div>}
          </div>
        </li>
      ))}
    </ol>
  )
}
