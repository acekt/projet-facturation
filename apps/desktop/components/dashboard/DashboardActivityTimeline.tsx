"use client"

import { IconBubble } from "@workspace/ui/components/icon-tile"
import { CardEmpty, CardLink, SectionCard } from "@/components/features/common/SectionCard"
import type { DashboardMetricsResponse } from "@/lib/types/api"
import { activityLook } from "@/lib/utils/activity-look"
import { splitActivity } from "@/lib/utils/dashboard-view"
import { formatTimestamp, formatTimestampCompact } from "@/lib/utils/date-time"

type ActivityItem = NonNullable<DashboardMetricsResponse["activityTimeline"]>[number]

const SHOWN = 5

/** Un numéro de document (« FAC-128/ADS/2026 ») ne se coupe pas en fin de ligne. */
function withWholeNumbers(text: string) {
  return text.split(/([A-Z]{3}-\d[\w/-]*)/).map((part, index) => (index % 2 === 1 ? <span key={index} className="whitespace-nowrap">{part}</span> : part))
}

/** Les dernières actions, extraites du journal. `onOpenJournal` absent : l'utilisateur n'a pas accès au journal. */
export function DashboardActivityTimeline({
  title,
  items,
  showAuthor = true,
  onOpenJournal,
}: {
  title: string
  items: ActivityItem[]
  showAuthor?: boolean
  onOpenJournal?: () => void
}) {
  const shown = items.slice(0, SHOWN)
  return (
    <SectionCard title={title} className="pb-4" action={onOpenJournal && <CardLink onClick={onOpenJournal}>Journal</CardLink>}>
      {shown.length === 0 ? (
        <CardEmpty>Rien pour l&apos;instant. Chaque document créé, envoyé ou payé s&apos;inscrit ici.</CardEmpty>
      ) : (
        <ol>
          {shown.map((item, index) => {
            const { icon, tone } = activityLook(item.entity, item.kind)
            const { title: headline, detail } = splitActivity(item.action)
            const last = index === shown.length - 1
            return (
              <li key={item.id} className={last ? "relative flex gap-3.25" : "relative flex gap-3.25 pb-3.5"}>
                {!last && <span aria-hidden="true" className="absolute top-10.5 bottom-1 left-[calc(--spacing(4.5)-0.5px)] w-px bg-border" />}
                <IconBubble icon={icon} tone={tone} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-baseline justify-between gap-3">
                    <span className="min-w-0 text-sm font-semibold break-words text-foreground">{headline}</span>
                    <time className="shrink-0 text-xs text-muted-foreground tabular-nums" title={item.at ? formatTimestamp(item.at) : item.time}>
                      {item.at ? formatTimestampCompact(item.at) : item.time}
                    </time>
                  </p>
                  {(detail || showAuthor) && (
                    <p className="line-clamp-2 text-xs break-words text-muted-foreground">{withWholeNumbers([detail, showAuthor ? `par ${item.client}` : null].filter(Boolean).join(", "))}</p>
                  )}
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </SectionCard>
  )
}
