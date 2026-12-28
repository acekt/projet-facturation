"use client"

import * as React from "react"
import { getLedgerProofImageAction } from "@/app/actions/ledger.actions"
import type { LedgerEntry } from "@/lib/repositories/LedgerRepository"

export type LedgerProof = { state: "none" | "loading" | "error"; image: null } | { state: "ready"; image: string }

const NONE: LedgerProof = { state: "none", image: null }

/** Charge le justificatif de l'écriture affichée ; une réponse arrivée après un changement d'écriture est ignorée. */
export function useLedgerProof(entry: LedgerEntry | null): LedgerProof {
  const [proof, setProof] = React.useState<LedgerProof>(NONE)
  const id = entry?.id
  const embedded = entry?.proofImage
  const hasProof = Boolean(embedded || entry?.hasProofImage)

  React.useEffect(() => {
    if (!id || !hasProof) {
      setProof(NONE)
      return
    }
    if (embedded) {
      setProof({ state: "ready", image: embedded })
      return
    }
    let active = true
    setProof({ state: "loading", image: null })
    getLedgerProofImageAction(id)
      .then((res) => {
        if (active) setProof(res.success && res.data ? { state: "ready", image: res.data } : { state: "error", image: null })
      })
      .catch(() => active && setProof({ state: "error", image: null }))
    return () => {
      active = false
    }
  }, [id, embedded, hasProof])

  return proof
}
