"use client"

import * as React from "react"
import { useShallow } from "zustand/react/shallow"
import { Button } from "@workspace/ui/components/button"
import { IconBubble } from "@workspace/ui/components/icon-tile"
import { StatusPill } from "@workspace/ui/components/status-badge"
import { DetailsDialog, DetailsRows } from "@/components/features/common/DetailsDialog"
import { dispatchCommandNavigation } from "@/lib/command-navigation"
import { useStore } from "@/lib/store"
import { activityLook } from "@/lib/utils/activity-look"
import { formatAuditAction, formatAuditAuthor, formatAuditDateTimeFr, formatAuditDetails, formatAuditEntity } from "@/lib/utils/auditFormatter"
import { stripTechnicalSuffix } from "@/lib/utils/document-number"
import { getStockItemName } from "@/lib/utils/stock-item"
import { ACTION_TONES, auditSentence, type AuditLogItem } from "./AuditTable"

/** L'élément dont parle l'événement, s'il existe encore : sa page et ce qu'il faut y chercher. */
function useAuditTarget(log: AuditLogItem | null): { label: string; page: string; search: string } | null {
  const { invoices, quotes, creditNotes, clients, services } = useStore(
    useShallow((state) => ({ invoices: state.invoices, quotes: state.quotes, creditNotes: state.creditNotes, clients: state.clients, services: state.services }))
  )
  if (!log) return null
  const live = <T extends { id: string; deletedAt?: string | null }>(items: T[] = []) => items.find((item) => item.id === log.entityId && !item.deletedAt)
  const text = formatAuditDetails(log.details).humanText
  switch (log.entityType.toLowerCase()) {
    case "invoice": {
      const invoice = live(invoices)
      return invoice ? { label: "Voir la facture", page: "invoices", search: stripTechnicalSuffix(invoice.number) } : null
    }
    case "payment": {
      // Un règlement n'a pas de page à lui : on ouvre la facture qu'il a payée, dont le numéro figure dans la phrase.
      const invoice = invoices?.find((item) => !item.deletedAt && item.number && text.includes(stripTechnicalSuffix(item.number)))
      return invoice ? { label: "Voir la facture", page: "invoices", search: stripTechnicalSuffix(invoice.number) } : null
    }
    case "quote": {
      const quote = live(quotes)
      return quote ? { label: "Voir le devis", page: "quotes", search: stripTechnicalSuffix(quote.number) } : null
    }
    case "credit_note":
    case "creditnote": {
      const note = live(creditNotes)
      return note ? { label: "Voir l'avoir", page: "credit-notes", search: stripTechnicalSuffix(note.number) } : null
    }
    case "client": {
      const client = live(clients)
      return client ? { label: "Voir le client", page: "clients", search: client.name } : null
    }
    case "stock":
    case "stock_movement":
    case "service": {
      const service = live(services)
      if (!service) return null
      return /de stock/i.test(text) ? { label: "Voir l'article", page: "stock", search: getStockItemName(service) } : { label: "Voir le service", page: "services", search: service.name }
    }
    default:
      return null
  }
}

/** Un événement du journal en entier, avec l'accès au document ou à la fiche dont il parle. */
export function AuditEventDialog({ log, open, onOpenChange }: { log: AuditLogItem | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const target = useAuditTarget(open ? log : null)
  if (!log) return null
  const { icon, tone } = activityLook(log.entityType, log.action)
  const action = formatAuditAction(log.action)
  const detail = formatAuditDetails(log.details).humanText
  return (
    <DetailsDialog
      open={open}
      onOpenChange={onOpenChange}
      className="sm:max-w-xl"
      media={<IconBubble icon={icon} tone={tone} className="size-12 [&_svg]:size-[22px]" />}
      title={auditSentence(log).title}
      description={formatAuditEntity(log.entityType)}
      status={<StatusPill tone={ACTION_TONES[action.variant]}>{action.label}</StatusPill>}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Fermer
          </Button>
          {target && (
            <Button
              onClick={() => {
                onOpenChange(false)
                dispatchCommandNavigation(undefined, target.page, target.search)
              }}
            >
              {target.label}
            </Button>
          )}
        </>
      }
    >
      <DetailsRows
        rows={[
          ["Date et heure", <span key="date" className="tabular-nums">{formatAuditDateTimeFr(log.createdAt)}</span>],
          ["Par", formatAuditAuthor(log.userName)],
          ["Détail", detail],
          // Les anciennes lignes ne nomment pas toujours l'élément : on le retrouve par son identifiant.
          ...(target && !detail.includes(target.search) ? [["Concerne", target.search] as const] : []),
        ]}
      />
    </DetailsDialog>
  )
}
