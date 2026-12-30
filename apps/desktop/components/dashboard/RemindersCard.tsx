"use client"

import * as React from "react"
import { CircleCheck, ClockAlert, Hourglass } from "lucide-react"
import { Badge } from "@workspace/ui/components/badge"
import { Button } from "@workspace/ui/components/button"
import { IconBubble, InitialsAvatar } from "@workspace/ui/components/icon-tile"
import { CardEmpty, CardLink, SectionCard } from "@/components/features/common/SectionCard"
import { ShareDocumentModal } from "@/components/features/share/ShareDocumentModal"
import { dispatchCommandNavigation } from "@/lib/command-navigation"
import type { Invoice } from "@/lib/store"
import { cn, formatNumberOnly } from "@/lib/utils"
import type { Reminder } from "@/lib/utils/dashboard-view"
import { displayDocumentNumber, stripTechnicalSuffix } from "@/lib/utils/document-number"

const SHOWN = 4
/** Au-delà d'un mois de retard, la facture passe en rouge. */
const LONG_DELAY_DAYS = 30

function DelayBadge({ days, className }: { days: number; className?: string }) {
  const long = days > LONG_DELAY_DAYS
  const Icon = long ? ClockAlert : Hourglass
  return (
    <Badge variant={long ? "destructive" : "warning"} className={className}>
      <Icon aria-hidden="true" />
      {days === 0 ? "Échue" : `${days} jour${days > 1 ? "s" : ""}`}
    </Badge>
  )
}

/** Factures échues à relancer. « Relancer » ouvre l'envoi, où le message se relit avant de partir. */
export function RemindersCard({ id, reminders, onNavigate }: { id: string; reminders: Reminder[]; onNavigate: (page: string) => void }) {
  const [sharing, setSharing] = React.useState<Invoice | null>(null)
  const shown = reminders.slice(0, SHOWN)
  const cell = "border-t border-border py-2.5"

  return (
    <SectionCard
      id={id}
      className="@container/relances scroll-mt-6 pb-2.5"
      title="À relancer en priorité"
      action={
        <CardLink onClick={() => (reminders.length > SHOWN ? dispatchCommandNavigation(onNavigate, "invoices", "", "overdue") : onNavigate("invoices"))}>
          {reminders.length > SHOWN ? `Les ${reminders.length} factures en retard` : "Toutes les factures"}
        </CardLink>
      }
    >
      {shown.length === 0 ? (
        <div className="pb-2.5">
          <CardEmpty icon={<IconBubble icon={CircleCheck} tone="turquoise" />}>Aucune facture en retard. Les prochaines échéances dépassées apparaîtront ici, la plus grosse d&apos;abord.</CardEmpty>
        </div>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs whitespace-nowrap text-muted-foreground">
            <tr>
              <th scope="col" className="pb-2.5 font-medium">
                Client
              </th>
              <th scope="col" className="hidden pb-2.5 pl-6 font-medium @min-[500px]/relances:table-cell">
                Retard
              </th>
              <th scope="col" className="pb-2.5 pl-3 text-right font-medium @min-[580px]/relances:pl-12">
                Reste à payer
              </th>
              <th scope="col" className="w-px pb-2.5 pl-5">
                <span className="sr-only">Action</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {shown.map(({ invoice, remaining, received, daysLate }) => {
              const number = displayDocumentNumber(invoice.number)
              const client = invoice.clientName || "Client"
              return (
                <tr key={invoice.id}>
                  <th scope="row" className={cn(cell, "w-full max-w-0 font-normal")}>
                    <span className="flex items-center gap-3">
                      <InitialsAvatar name={client} />
                      <span className="min-w-0">
                        <button
                          type="button"
                          title={client}
                          onClick={() => dispatchCommandNavigation(onNavigate, "invoices", stripTechnicalSuffix(invoice.number) || client, "all")}
                          className="block max-w-full cursor-pointer truncate rounded-sm font-semibold text-foreground hover:text-primary hover:underline focus-visible:outline-3 focus-visible:outline-ring"
                        >
                          {client}
                        </button>
                        <span className="block truncate text-xs text-muted-foreground tabular-nums">
                          {number}
                          {received > 0 && `, ${formatNumberOnly(received)} déjà reçus`}
                        </span>
                        <DelayBadge days={daysLate} className="mt-1 @min-[500px]/relances:hidden" />
                      </span>
                    </span>
                  </th>
                  <td className={cn(cell, "hidden pl-6 @min-[500px]/relances:table-cell")}>
                    <DelayBadge days={daysLate} />
                  </td>
                  <td className={cn(cell, "pl-3 text-right text-base font-bold whitespace-nowrap tabular-nums @min-[580px]/relances:pl-12")}>{formatNumberOnly(remaining)}</td>
                  <td className={cn(cell, "pl-5 text-right @min-[580px]/relances:pl-9")}>
                    <Button variant="soft" aria-label={`Relancer ${client} pour ${number}`} onClick={() => setSharing(invoice)}>
                      Relancer
                    </Button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}
      {sharing && <ShareDocumentModal open onOpenChange={(open) => !open && setSharing(null)} document={sharing} type="invoice" />}
    </SectionCard>
  )
}
