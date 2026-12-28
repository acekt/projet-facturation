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

export interface CreditNoteNatureInfo {
  type: "deduction" | "refund" | "credit_balance" | "cancelled"
  label: string
  badgeClass: string
  description: string
}

/** open : trop-perçu à rembourser ; credit : gardé en crédit pour le client ; applied : déduit ou déjà remboursé. */
export type EffectiveCreditNoteCategory = "open" | "credit" | "applied" | "cancelled"

export function getEffectiveCreditNoteCategory(
  note: CreditNote,
  invoiceInfo?: InvoiceStatusInfo | null
): EffectiveCreditNoteCategory {
  // Le filtre suit le badge : sans cela, un avoir affiché « Crédit client » se rangeait sous « À rembourser ».
  const nature = getCreditNoteNatureInfo(note, invoiceInfo)
  if (nature.type === "cancelled") return "cancelled"
  if (nature.type === "credit_balance") return "credit"
  return nature.type === "refund" && nature.label !== "Remboursé au client" ? "open" : "applied"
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
      type: "cancelled",
      label: "Annulé",
      badgeClass: "bg-muted text-muted-foreground border-border",
      description: "Avoir annulé : il ne compte plus dans le solde de la facture.",
    }
  }

  if (st === "open" || st === "pending" || st === "en_attente" || st === "a_rembourser") {
    // Mission 09, lot 1 (C2) : seul un trop-perçu donne lieu à remboursement.
    if (invoiceInfo && typeof invoiceInfo.creditedAmount === "number") {
      const overpaid = invoiceInfo.paidAmount + invoiceInfo.creditedAmount - invoiceInfo.total
      if (overpaid > 0 && isKeptAsCredit(reason)) {
        return {
          type: "credit_balance",
          label: "Crédit client",
          badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30",
          description: "Le trop-perçu est gardé en crédit pour le client. Il peut encore lui être remboursé.",
        }
      }
      if (overpaid > 0) {
        return {
          type: "refund",
          label: "À rembourser",
          badgeClass: "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30",
          description: "Le client a payé plus que le montant net de la facture : le trop-perçu peut lui être remboursé.",
        }
      }
      return {
        type: "deduction",
        label: "Imputé sur facture",
        badgeClass: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30",
        description: "Déduit de ce que le client doit (aucune somme à lui rembourser).",
      }
    }
    // Sans facture retrouvée, rien ne prouve un trop-perçu : une facture payée ne se supprime pas, et le serveur
    // refuse ce remboursement. « À rembourser » invitait à sortir de l'argent que le client n'avait pas versé.
    return {
      type: "deduction",
      label: note.invoiceId ? "Facture supprimée" : "Sans facture liée",
      badgeClass: "bg-muted text-muted-foreground border-border",
      description: note.invoiceId
        ? "La facture liée a été supprimée sans avoir été payée : rien à rembourser."
        : "Aucune facture liée : le montant payé par le client ne peut pas être vérifié.",
    }
  }

  if (isExplicitRefund) {
    return {
      type: "refund",
      label: "Remboursé au client",
      badgeClass: "bg-emerald-100 text-emerald-700 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30",
      description: "Restitution de fonds décaissée au client.",
    }
  }

  if (isExplicitCredit) {
    return {
      type: "credit_balance",
      label: "Crédit client",
      badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30",
      description: "Montant conservé comme crédit sur de futurs achats.",
    }
  }

  return {
    type: "deduction",
    label: "Imputé sur facture",
    badgeClass: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30",
    description: "Déduit de la créance client (aucun flux monétaire décaissé).",
  }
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
