"use client"

import { useMemo } from "react"
import { useStore } from "@/lib/store"
import { listActivityYears } from "@/lib/utils/activity-years"

/** Années couvertes par les documents et paiements de l'entreprise (la plus récente d'abord), année en cours comprise. */
export function useActivityYears(): string[] {
  const invoices = useStore((s) => s.invoices)
  const quotes = useStore((s) => s.quotes)
  const creditNotes = useStore((s) => s.creditNotes)
  const payments = useStore((s) => s.payments)
  return useMemo(() => {
    const dates: Array<string | undefined> = []
    for (const list of [invoices, quotes, creditNotes, payments]) {
      for (const item of list || []) dates.push((item as { date?: string }).date)
    }
    return listActivityYears(dates)
  }, [invoices, quotes, creditNotes, payments])
}
