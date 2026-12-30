import type { CreditNote, Invoice } from "@/lib/store"
import { getInvoicePaymentSummary } from "@/lib/utils/invoice-payment"

/** Nature et état d'un avoir : une seule règle pour la page, la fiche, les filtres et l'export (ADR-0106). */

export interface InvoiceStatusInfo {
  status: Invoice["status"]
  total: number
  paidAmount: number
  remainingAmount: number
  /** Total des avoirs non annulés de la facture (mission 09, lot 1 : distingue imputation et remboursement). */
  creditedAmount?: number
  dueDate?: string
  invoiceNumber?: string
}

/** to_refund : trop-perçu à rendre ; kept : gardé en crédit ; unlinked : facture introuvable, rien n'est vérifiable. */
export type CreditNoteNature = "to_refund" | "kept" | "refunded" | "deducted" | "unlinked" | "cancelled"

export interface CreditNoteNatureInfo {
  key: CreditNoteNature
  label: string
  description: string
}

/** open : trop-perçu à rembourser ; credit : gardé en crédit pour le client ; applied : déduit ou déjà remboursé. */
export type EffectiveCreditNoteCategory = "open" | "credit" | "applied" | "cancelled"

export function getEffectiveCreditNoteCategory(
  note: CreditNote,
  invoiceInfo?: InvoiceStatusInfo | null
): EffectiveCreditNoteCategory {
  // Le filtre suit le badge : sans cela, un avoir affiché « Crédit client » se rangeait sous « À rembourser ».
  const { key } = getCreditNoteNatureInfo(note, invoiceInfo)
  if (key === "cancelled") return "cancelled"
  if (key === "kept") return "credit"
  return key === "to_refund" ? "open" : "applied"
}

/** Que faire du trop-perçu : le rendre au client, ou le lui garder en crédit. */
export type OverpaymentChoice = "refund" | "credit"

const CHOICE_MARKERS: Record<OverpaymentChoice, string> = { refund: "[À rembourser]", credit: "[Crédit client]" }
const MARKERS_PATTERN = /\[(Remboursement effectif|À rembourser|Crédit client)\]\s*/gi

/** Motif sans le repère interne : c'est ce que lisent l'utilisateur et le client sur l'avoir imprimé. */
export function displayCreditNoteReason(reason: string | null | undefined): string {
  return (reason || "").replace(MARKERS_PATTERN, "").trim()
}

/** Motif enregistré, avec le choix fait pour le trop-perçu ; `null` quand l'avoir n'en crée pas. */
export function withOverpaymentChoice(reason: string, choice: OverpaymentChoice | null): string {
  const text = displayCreditNoteReason(reason)
  return choice ? `${CHOICE_MARKERS[choice]} ${text}`.trim() : text
}

/** Choix « garder en crédit » fait à l'émission (« [Crédit client] … ») ou écrit dans le motif (« à valoir »). */
export function isKeptAsCredit(rawReason: string | null | undefined): boolean {
  const reason = (rawReason || "").toLowerCase()
  // Le choix fait à l'émission l'emporte sur les mots du motif (« trop-perçu sur avance » reste à rembourser).
  if (reason.includes("[à rembourser]")) return false
  return reason.includes("[crédit client]") || reason.includes("à valoir") || reason.includes("avance")
}

const DEDUCTED: CreditNoteNatureInfo = {
  key: "deducted",
  label: "Déduit de la facture",
  description: "Déduit de ce que le client doit. Aucune somme à lui rendre.",
}

export function getCreditNoteNatureInfo(
  note: CreditNote,
  invoiceInfo?: InvoiceStatusInfo | null
): CreditNoteNatureInfo {
  const st = (note.status || "").toLowerCase()
  const reason = (note.reason || "").toLowerCase()
  const isExplicitRefund = reason.includes("remboursement") || reason.includes("remboursé")
  const isExplicitCredit = isKeptAsCredit(reason)

  if (st === "cancelled" || st === "annule") {
    return {
      key: "cancelled",
      label: "Annulé",
      description: "Avoir annulé : il ne compte plus dans le solde de la facture.",
    }
  }

  if (st === "open" || st === "pending" || st === "en_attente" || st === "a_rembourser") {
    // Mission 09, lot 1 (C2) : seul un trop-perçu donne lieu à remboursement.
    if (invoiceInfo && typeof invoiceInfo.creditedAmount === "number") {
      const overpaid = invoiceInfo.paidAmount + invoiceInfo.creditedAmount - invoiceInfo.total
      if (overpaid > 0 && isKeptAsCredit(reason)) {
        return {
          key: "kept",
          label: "Crédit client",
          description: "Le trop-perçu est gardé en crédit pour le client. Il peut encore lui être remboursé.",
        }
      }
      if (overpaid > 0) {
        return {
          key: "to_refund",
          label: "À rembourser",
          description: "Le client a payé plus que le montant net de la facture : le trop-perçu peut lui être remboursé.",
        }
      }
      return DEDUCTED
    }
    // Sans facture retrouvée, rien ne prouve un trop-perçu : une facture payée ne se supprime pas, et le serveur
    // refuse ce remboursement. « À rembourser » invitait à sortir de l'argent que le client n'avait pas versé.
    return {
      key: "unlinked",
      label: note.invoiceId ? "Facture supprimée" : "Sans facture liée",
      description: note.invoiceId
        ? "La facture liée a été supprimée sans avoir été payée : rien à rembourser."
        : "Aucune facture liée : le montant payé par le client ne peut pas être vérifié.",
    }
  }

  if (isExplicitRefund) {
    return {
      key: "refunded",
      label: "Remboursé au client",
      description: "La somme a été rendue au client.",
    }
  }

  if (isExplicitCredit) {
    return {
      key: "kept",
      label: "Crédit client",
      description: "La somme est gardée en crédit pour les prochains achats du client.",
    }
  }

  return DEDUCTED
}

/** Situation des factures liées à un avoir, calculée une fois par facture. */
export function buildCreditedInvoiceInfo(invoices: Invoice[], creditNotes: CreditNote[]): Map<string, InvoiceStatusInfo> {
  const linked = new Set(creditNotes.map((note) => note.invoiceId))
  const map = new Map<string, InvoiceStatusInfo>()
  for (const inv of invoices) {
    if (!linked.has(inv.id)) continue
    const summary = getInvoicePaymentSummary(inv, creditNotes)
    map.set(inv.id, {
      status: inv.status,
      total: inv.total,
      paidAmount: summary.paid,
      remainingAmount: summary.remaining,
      creditedAmount: summary.credited,
      dueDate: inv.dueDate,
      invoiceNumber: inv.number,
    })
  }
  return map
}
