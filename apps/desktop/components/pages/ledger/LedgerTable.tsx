"use client"

import * as React from "react"
import { ArrowDownLeft, ArrowUpRight, Eye, Lock, MoreHorizontal, Paperclip, Trash2 } from "lucide-react"
import { Button } from "@workspace/ui/components/button"
import {
  ActionsCell,
  AmountCell,
  DataTable,
  DataTableBody,
  DataTableCell,
  DataTableRow,
} from "@workspace/ui/components/data-table"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@workspace/ui/components/dropdown-menu"
import { IconBubble } from "@workspace/ui/components/icon-tile"
import { LeadCell, moveBetweenRows } from "@workspace/ui/components/list-row"
import { cn, formatDate, formatNumberOnly, getLocalTodayIso } from "@/lib/utils"
import { formatDayLabel } from "@/lib/utils/date-time"
import { cleanLedgerText, isLinkedLedgerEntry, ledgerEntryTitle } from "@/lib/utils/ledger"
import type { LedgerEntry } from "@/lib/repositories/LedgerRepository"

export const hasProof = (entry: LedgerEntry) => Boolean(entry.proofImage || entry.hasProofImage)

/** Colonnes montrées selon la place : un titre et sa colonne se cachent ensemble. */
const DAY = "@max-[559px]/tableau:hidden"
const METHOD = "@max-[619px]/tableau:hidden"
const AUTHOR = "@max-[959px]/tableau:hidden"
const COLUMNS: ReadonlyArray<{ title: string; className?: string }> = [
  { title: "Date", className: DAY },
  { title: "Écriture" },
  { title: "Règlement", className: METHOD },
  { title: "Saisie par", className: AUTHOR },
  { title: "Montant" },
  { title: "Actions" },
]

interface LedgerTableProps {
  entries: LedgerEntry[]
  canDelete: (entry: LedgerEntry) => boolean
  onOpen: (entry: LedgerEntry) => void
  onOpenProof: (entry: LedgerEntry) => void
  onDelete: (entry: LedgerEntry) => void
}

/** Écritures : le jour n'est écrit qu'une fois, le montant porte son signe et sa couleur. */
export function LedgerTable({ entries, canDelete, onOpen, onOpenProof, onDelete }: LedgerTableProps) {
  const today = getLocalTodayIso()
  return (
    <DataTable variant="list">
      {/* Les titres de colonnes se lisent sans se voir : le jour, le sens et le montant parlent d'eux-mêmes. */}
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
        {entries.map((entry, index) => {
          const isIncome = entry.type === "IN"
          const { title, detail } = ledgerEntryTitle(entry)
          const day = formatDayLabel(entry.date, today)
          const isSameDay = index > 0 && entries[index - 1].date.slice(0, 10) === entry.date.slice(0, 10)
          const reference = cleanLedgerText(entry.reference)
          return (
            <DataTableRow key={entry.id} data-entity-id={entry.id}>
              <DataTableCell className={cn("w-[96px] py-1 pr-1 whitespace-nowrap text-muted-foreground", DAY)} title={formatDate(entry.date)}>
                <span className={isSameDay ? "sr-only" : undefined}>{day}</span>
              </DataTableCell>
              <LeadCell
                media={<IconBubble icon={isIncome ? ArrowDownLeft : ArrowUpRight} tone={isIncome ? "turquoise" : "neutre"} className="size-10" />}
                title={title}
                titleText={title}
                subtitle={
                  <>
                    <span className="@min-[560px]/tableau:hidden">{day}, </span>
                    {detail}
                  </>
                }
                onOpen={() => onOpen(entry)}
                className="@min-[560px]/tableau:pl-1"
              />
              <DataTableCell className={cn("py-1 leading-snug whitespace-nowrap", METHOD)}>
                {entry.paymentMethod}
                {reference && <span className="block text-xs text-muted-foreground tabular-nums @max-[859px]/tableau:hidden">{reference}</span>}
              </DataTableCell>
              <DataTableCell className={cn("max-w-[150px] truncate py-1 whitespace-nowrap text-muted-foreground", AUTHOR)}>{entry.createdByName || "—"}</DataTableCell>
              <AmountCell className={cn(isIncome && "text-turquoise-ink")}>
                <span className="sr-only">{isIncome ? "Entrée de " : "Sortie de "}</span>
                <span aria-hidden="true">{isIncome ? "+" : "−"} </span>
                {formatNumberOnly(entry.amount)}
              </AmountCell>
              <ActionsCell className="pl-0">
                <span className="inline-flex items-center">
                  {hasProof(entry) && (
                    <Button variant="ghost" size="icon-sm" className="text-muted-foreground" title="Voir le justificatif" onClick={() => onOpenProof(entry)}>
                      <Paperclip />
                      <span className="sr-only">Voir le justificatif&nbsp;: {title}</span>
                    </Button>
                  )}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label={`Actions : ${title}`}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-60">
                      <DropdownMenuItem onClick={() => onOpen(entry)}>
                        <Eye /> Voir les détails
                      </DropdownMenuItem>
                      {hasProof(entry) && (
                        <DropdownMenuItem onClick={() => onOpenProof(entry)}>
                          <Paperclip /> Voir le justificatif
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      {canDelete(entry) ? (
                        <DropdownMenuItem variant="destructive" onClick={() => onDelete(entry)}>
                          <Trash2 /> Supprimer
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem disabled>
                          <Lock /> {isLinkedLedgerEntry(entry) ? "Liée à un document" : "Saisie par une autre personne"}
                        </DropdownMenuItem>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </span>
              </ActionsCell>
            </DataTableRow>
          )
        })}
      </DataTableBody>
    </DataTable>
  )
}
