"use client"

import * as React from "react"
import { DataTable, DataTableBody, DataTableCell, DataTableRow } from "@workspace/ui/components/data-table"
import { IconBubble, InitialsAvatar, type Tone } from "@workspace/ui/components/icon-tile"
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row"
import { StatusPill } from "@workspace/ui/components/status-badge"
import { cn, getLocalTodayIso } from "@/lib/utils"
import { activityLook } from "@/lib/utils/activity-look"
import { formatAuditAction, formatAuditAuthor, formatAuditDateTimeFr, formatAuditDetails, formatAuditEntity, type FormattedAuditLog } from "@/lib/utils/auditFormatter"
import { splitActivity } from "@/lib/utils/dashboard-view"
import { formatDayLabel, formatTimestampTime, timestampToIsoDay } from "@/lib/utils/date-time"

export interface AuditLogItem {
  id: string
  userId?: string
  userName?: string
  action: string
  entityType: string
  entityId?: string
  details?: string
  createdAt: string
  tenant_id?: string
}

export const ACTION_TONES: Record<FormattedAuditLog["actionVariant"], Tone> = {
  success: "turquoise",
  info: "royal",
  default: "violet",
  warning: "ambre",
  destructive: "corail",
  secondary: "neutre",
  outline: "neutre",
}

/** « Paiement enregistré » et « 500 000 FCFA sur facture FAC-128 » ; sans détail, l'objet concerné. */
export function auditSentence(log: Pick<AuditLogItem, "action" | "entityType" | "details">): { title: string; detail: string } {
  const { humanText } = formatAuditDetails(log.details)
  const entity = formatAuditEntity(log.entityType)
  if (humanText === "—") return { title: formatAuditAction(log.action).label, detail: entity }
  const { title, detail } = splitActivity(humanText)
  return { title, detail: detail ?? entity }
}

/** Colonnes montrées selon la place : un titre et sa colonne se cachent ensemble. */
const WHEN = "@max-[599px]/tableau:hidden"
const ACTION = "@max-[719px]/tableau:hidden"
const COLUMNS: ReadonlyArray<{ title: string; className?: string }> = [
  { title: "Date et heure", className: WHEN },
  { title: "Événement" },
  { title: "Action", className: ACTION },
  { title: "Utilisateur" },
]

/** Le journal, du plus récent au plus ancien : le jour n'est écrit qu'une fois, l'heure à chaque ligne. */
export function AuditTable({ logs, busy, onOpen }: { logs: AuditLogItem[]; busy: boolean; onOpen: (log: AuditLogItem) => void }) {
  const today = getLocalTodayIso()
  return (
    <DataTable variant="list" aria-busy={busy} aria-label="Journal d'audit">
      <thead>
        <tr>
          {COLUMNS.map(({ title, className }) => (
            <th key={title} scope="col" className={cn("h-0 p-0", className)}>
              <span className="sr-only">{title}</span>
            </th>
          ))}
        </tr>
      </thead>
      <DataTableBody onKeyDown={moveBetweenRows}>
        {logs.map((log, index) => {
          const { icon, tone } = activityLook(log.entityType, log.action)
          const { title, detail } = auditSentence(log)
          const action = formatAuditAction(log.action)
          const author = formatAuditAuthor(log.userName)
          const isoDay = timestampToIsoDay(log.createdAt)
          const day = isoDay ? formatDayLabel(isoDay, today) : "—"
          const time = formatTimestampTime(log.createdAt, "")
          const isSameDay = index > 0 && timestampToIsoDay(logs[index - 1].createdAt) === isoDay
          return (
            <DataTableRow key={log.id}>
              <DataTableCell className={cn("w-[104px] py-1 pr-1 leading-snug whitespace-nowrap tabular-nums", WHEN)} title={formatAuditDateTimeFr(log.createdAt)}>
                <span className={isSameDay ? "sr-only" : "block font-semibold"}>{day}</span>
                <span className="block font-normal text-muted-foreground">{time}</span>
              </DataTableCell>
              <LeadCell
                media={<IconBubble icon={icon} tone={tone} className="size-10" />}
                title={title}
                titleText={title}
                subtitle={
                  <>
                    <span className="@min-[600px]/tableau:hidden">{day} {time}, </span>
                    {detail}
                  </>
                }
                onOpen={() => onOpen(log)}
                className="@min-[600px]/tableau:pl-1"
              />
              <DataTableCell className={cn("py-1", ACTION)}>
                <StatusPill tone={ACTION_TONES[action.variant]}>{action.label}</StatusPill>
              </DataTableCell>
              <DataTableCell className="w-px py-1 pr-4 whitespace-nowrap">
                <span className="flex items-center gap-2.5">
                  <InitialsAvatar name={author} className="size-8 rounded-[10px] text-xs" />
                  <span className="max-w-[150px] truncate @max-[479px]/tableau:sr-only" title={author}>{author}</span>
                </span>
              </DataTableCell>
            </DataTableRow>
          )
        })}
      </DataTableBody>
    </DataTable>
  )
}
