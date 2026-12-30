"use client"

import * as React from "react"
import { FileWarning, Hash, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@workspace/ui/components/button"
import { IconBubble } from "@workspace/ui/components/icon-tile"
import { StatusPill } from "@workspace/ui/components/status-badge"
import { getSyncIssuesAction, retrySyncRecordAction } from "@/app/actions/sync-issues.actions"
import { SectionCard } from "@/components/features/common/SectionCard"
import type { SyncConflictItem, SyncFailureItem } from "@/lib/sync/syncIssues"
import { cn } from "@/lib/utils"
import { formatTimestamp } from "@/lib/utils/date-time"
import { plural } from "@/lib/utils/french"

const TABLE_LABELS: Record<string, string> = {
  settings: "Paramètres",
  clients: "Client",
  services: "Article",
  quotes: "Devis",
  quote_items: "Ligne de devis",
  invoices: "Facture",
  invoice_items: "Ligne de facture",
  payments: "Paiement",
  credit_notes: "Avoir",
  credit_note_items: "Ligne d'avoir",
  audit_logs: "Journal",
  ledger_entries: "Écriture du livre des comptes",
}

const CONFLICT_LABELS: Record<string, string> = {
  push_number_collision: "Numéro déjà utilisé dans le Cloud\u00a0: envoi suspendu",
  pull_number_collision: "Document du Cloud non importé\u00a0: numéro déjà utilisé sur ce poste",
  tombstone_blocked: "Suppression d'un document comptable refusée",
}

/**
 * Lignes refusées par le Cloud et conflits de numérotation (administrateur, ADR-0098 complément P3). La carte n'apparaît que
 * s'il y a quelque chose à traiter. « Réessayer » relance l'envoi à la prochaine synchronisation, sans modifier la ligne ;
 * l'arbitrage d'un numéro en double n'est pas fait ici.
 */
export function SyncIssuesCard({ onChanged, className }: { onChanged?: () => Promise<void>; className?: string }) {
  const [issues, setIssues] = React.useState<{ failures: SyncFailureItem[]; conflicts: SyncConflictItem[] }>({ failures: [], conflicts: [] })
  const [error, setError] = React.useState<string | null>(null)
  const [busyKey, setBusyKey] = React.useState<string | null>(null)

  const load = React.useCallback(async () => {
    const res = await getSyncIssuesAction().catch(() => null)
    if (!res?.success) {
      setError(res?.error || "Les problèmes de synchronisation n'ont pas pu être lus.")
      return
    }
    setError(null)
    setIssues(res.data)
  }, [])

  React.useEffect(() => {
    void load()
  }, [load])

  const retry = async (item: SyncFailureItem) => {
    setBusyKey(`${item.table}#${item.recordId}`)
    try {
      const res = await retrySyncRecordAction(item.table, item.recordId)
      if (!res.success) {
        toast.error(res.error || "L'envoi n'a pas pu être relancé.")
        return
      }
      toast.success("La ligne sera renvoyée à la prochaine synchronisation.")
      await load()
      await onChanged?.()
    } finally {
      setBusyKey(null)
    }
  }

  const { failures, conflicts } = issues
  if (!error && failures.length + conflicts.length === 0) return null

  return (
    <SectionCard title="Synchronisation à vérifier" hint="Rien n'est perdu&nbsp;: ces lignes sont enregistrées sur ce poste." className={className}>
      {error && (
        <p role="alert" className="pt-2 text-sm font-medium text-destructive">
          {error}
        </p>
      )}

      {failures.length > 0 && (
        <section aria-label="Envois refusés" className="pt-3">
          <h3 className="text-base font-bold">{failures.length > 1 ? `${failures.length} envois refusés` : "Un envoi refusé"}</h3>
          <p className="text-sm text-pretty text-muted-foreground">
            Après cinq refus, une ligne n&apos;est plus renvoyée pendant 24 heures, sauf si elle est modifiée ou si vous réessayez.
          </p>
          <ul className="divide-y divide-border pt-1">
            {failures.map((failure) => {
              const key = `${failure.table}#${failure.recordId}`
              const name = `${TABLE_LABELS[failure.table] ?? failure.table} ${failure.label || failure.recordId}`
              return (
                <li key={key} className="flex items-start gap-3 py-3">
                  <IconBubble icon={FileWarning} tone="corail" />
                  <div className="min-w-0 flex-1 text-sm">
                    <p className="flex flex-wrap items-center gap-2 font-semibold">
                      {name}
                      {failure.quarantined && <StatusPill tone="ambre">Envoi suspendu</StatusPill>}
                    </p>
                    <p className="break-words text-muted-foreground">{failure.error}</p>
                    <p className="text-muted-foreground">
                      {failure.attempts} essai{plural(failure.attempts)}, le dernier le {formatTimestamp(failure.lastAttemptAt)}
                    </p>
                  </div>
                  <Button variant="outline" size="sm" disabled={busyKey !== null} onClick={() => void retry(failure)} aria-label={`Réessayer l'envoi : ${name}`}>
                    <RefreshCw aria-hidden="true" className={cn(busyKey === key && "animate-spin motion-reduce:animate-none")} />
                    Réessayer
                  </Button>
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {conflicts.length > 0 && (
        <section aria-label="Numéros en double" className="pt-3">
          <h3 className="text-base font-bold">{conflicts.length > 1 ? `${conflicts.length} numéros en double` : "Un numéro en double"}</h3>
          <p className="text-sm text-pretty text-muted-foreground">Les deux documents sont gardés tels quels. Choisir celui qui garde le numéro n&apos;est pas encore possible dans Facturier.</p>
          <ul className="divide-y divide-border pt-1">
            {conflicts.map((conflict) => (
              <li key={`${conflict.table}#${conflict.recordId}#${conflict.kind}`} className="flex items-start gap-3 py-3">
                <IconBubble icon={Hash} tone="ambre" />
                <div className="min-w-0 text-sm">
                  <p className="font-semibold">
                    {TABLE_LABELS[conflict.table] ?? conflict.table} {conflict.number ?? conflict.recordId}
                  </p>
                  <p className="text-muted-foreground">{CONFLICT_LABELS[conflict.kind] ?? conflict.detail ?? conflict.kind}</p>
                  <p className="text-muted-foreground">
                    Depuis le {formatTimestamp(conflict.firstSeenAt)}, vu {conflict.occurrences} fois
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </SectionCard>
  )
}
