import type { Settings } from "@/lib/store"
import { DEFAULT_COMPANY_LOGO_DATA_URI } from "@/lib/constants/company-logo"
import { formatDate } from "@/lib/utils"
import { amountInWordsFCFA } from "@/lib/utils/amount-in-words"
import type { PrintableDocument, PrintableType, PrintableView } from "@/lib/utils/printable-document"

/** Montant imprimé : « 1 049 022 FCFA », insécable. */
export function formatSheetAmount(amount: number): string {
  const safe = Number.isFinite(Number(amount)) ? Number(amount) : 0
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(safe).replace(/\s/g, "\u00a0")}\u00a0FCFA`
}

export interface SheetLine {
  label: string
  value: string
}

/**
 * Les textes d'une feuille, prêts à poser (ADR-0110). Les modèles ne font que les disposer : aucun ne calcule, aucun ne peut
 * annoncer un autre montant ou oublier une mention.
 */
export interface SheetContent {
  title: string
  number: string
  mark: string | null
  company: { name: string; legalForm?: string; address?: string; phone?: string; email?: string }
  logo: string
  /** Date d'émission d'abord, puis validité, échéance ou facture concernée. */
  dates: SheetLine[]
  client: { name: string; address?: string; phone?: string; email?: string; ids: string[] }
  subject: SheetLine | null
  items: Array<{ id: string; description: string; quantity: string; unitPrice: string; total: string }>
  amounts: SheetLine[]
  total: SheetLine
  /** Chaque règlement reçu, puis le total réglé et les avoirs déduits. Vide pour un devis ou un avoir. */
  settled: SheetLine[]
  remaining: SheetLine | null
  inWords: { intro: string; words: string; figures: string }
  bank: SheetLine[]
  notes?: string
  /** Identité légale, en bas de feuille. */
  legal: string[]
}

const TITLES: Record<PrintableType, string> = { facture: "Facture", devis: "Devis", avoir: "Note d'avoir" }
const TOTALS: Record<PrintableType, string> = { facture: "Total TTC", devis: "Total estimé TTC", avoir: "Avoir TTC (crédit)" }
const IN_WORDS: Record<PrintableType, string> = {
  facture: "Arrêté la présente facture à la somme de",
  devis: "Arrêté le présent devis à la somme estimative de",
  avoir: "Arrêté la présente note d'avoir à la somme de",
}

const clean = (value: string | null | undefined) => value?.trim() || undefined
const line = (label: string, value: string | null | undefined): SheetLine[] => (clean(value) ? [{ label, value: clean(value)! }] : [])
const text = (value: string | undefined): value is string => value !== undefined

export function buildSheetContent(data: PrintableDocument, type: PrintableType, view: PrintableView, s: Settings): SheetContent {
  const { client, payment } = view
  const phone = clean(s.phone) && `Tél\u00a0: ${clean(s.phone)}`
  const email = clean(s.email)
  return {
    title: TITLES[type],
    number: view.number === "Sans numéro" ? view.number : `N°\u00a0${view.number}`,
    mark: view.mark,
    company: {
      name: clean(s.companyName) ?? "",
      legalForm: clean(s.legalForm),
      address: clean(s.address),
      phone,
      email,
    },
    logo: s.logo && s.logo !== "/logo.png" ? s.logo : DEFAULT_COMPANY_LOGO_DATA_URI,
    dates: [
      ...line("Date d'émission", formatDate(data.date)),
      ...line("Valable jusqu'au", view.validUntil && formatDate(view.validUntil)),
      ...line("Échéance", view.dueDate && formatDate(view.dueDate)),
      ...line("Facture concernée", view.relatedInvoiceNumber),
    ],
    client: {
      name: client.name,
      address: client.address,
      phone: client.phone && `Tél\u00a0: ${client.phone}`,
      email: client.email,
      ids: [client.nif && `NIF\u00a0: ${client.nif}`, client.rccm && `RCCM\u00a0: ${client.rccm}`].filter(text),
    },
    subject: view.subject ? { label: type === "avoir" ? "Motif de l'avoir" : "Objet", value: view.subject } : null,
    items: (Array.isArray(data.items) ? data.items : []).map((item) => ({
      id: item.id,
      description: item.description,
      quantity: String(item.quantity),
      unitPrice: formatSheetAmount(item.unitPrice),
      total: formatSheetAmount(
        Number.isFinite(Number(item.total)) ? Number(item.total) : Math.round((Number(item.quantity) || 0) * (Number(item.unitPrice) || 0))
      ),
    })),
    amounts: [
      { label: "Brut HT", value: formatSheetAmount(view.subtotal) },
      ...(view.discount > 0 ? [{ label: "Remise", value: `−\u00a0${formatSheetAmount(view.discount)}` }] : []),
      { label: "Net HT", value: formatSheetAmount(view.netHT) },
      ...view.taxes.map((tax) => ({ label: tax.label, value: formatSheetAmount(tax.amount) })),
    ],
    total: { label: TOTALS[type], value: formatSheetAmount(view.total) },
    settled: payment
      ? [
          ...payment.payments.map((p) => ({
            label: [formatDate(p.date), p.paymentMethod].filter(Boolean).join(", "),
            value: formatSheetAmount(Number(p.amount) || 0),
          })),
          { label: "Total réglé", value: formatSheetAmount(payment.paid) },
          ...(payment.credited > 0 ? [{ label: "Avoirs déduits", value: formatSheetAmount(payment.credited) }] : []),
        ]
      : [],
    remaining: payment ? { label: "Reste à payer", value: formatSheetAmount(payment.remaining) } : null,
    inWords: { intro: IN_WORDS[type], words: amountInWordsFCFA(view.total), figures: formatSheetAmount(view.total) },
    bank: [
      ...line("Banque", s.bankName),
      ...line("Agence", s.bankAgency),
      ...line("N°\u00a0de compte", s.accountNumber),
      ...line("SWIFT/BIC", s.swiftCode),
      ...line("IBAN/RIB", s.iban),
    ],
    notes: clean(view.notes),
    legal: [
      clean(s.companyName),
      clean(s.legalForm),
      clean(s.nif) && `NIF\u00a0: ${clean(s.nif)}`,
      clean(s.rccm) && `RCCM\u00a0: ${clean(s.rccm)}`,
      clean(s.address),
      phone,
      email,
    ].filter(text),
  }
}
