import { AlertTriangle, ClockAlert, PackageX, Undo2, type LucideIcon } from "lucide-react"
import type { Tone } from "@workspace/ui/components/icon-tile"
import type { Invoice } from "@/lib/store"
import { formatDate, getLocalTodayIso } from "@/lib/utils"
import {
  getCreditNoteRefundAmount,
  getInvoiceNetRemaining,
  getTotalRefundDue,
  isCreditNoteRefundDue,
  isInvoicePendingPayment,
} from "@/lib/utils/counters"
import { daysBetween } from "@/lib/utils/date-time"
import { displayDocumentNumber, stripTechnicalSuffix } from "@/lib/utils/document-number"
import { plural } from "@/lib/utils/french"
import { formatStockQuantity, getStockItemName, getStockLevel, getStockQuantity, getStockThreshold } from "@/lib/utils/stock-item"

export type AlertCategory = "overdue" | "stock" | "credit-notes"

export interface ActiveNotificationItem {
  id: string
  category: AlertCategory
  subType?: "out_of_stock" | "low_stock"
  /** Client ou article concerné. */
  name: string
  /** Numéro du document ; absent pour un article. */
  code?: string
  /** Pourquoi l'alerte existe : « Échéance le 18/12/2026, en retard de 12 jours ». */
  detail: string
  /** La même raison en plus court, pour la bulle de la cloche. */
  brief?: string
  amount?: number
  targetPage: string
  targetSearch: string
  targetFilter: string
}

/** Icône, couleur et action d'une alerte : les mêmes dans la bulle de la cloche et sur la page Notifications. */
const ALERT_LOOK: Record<"overdue" | "out_of_stock" | "low_stock" | "credit-notes", { icon: LucideIcon; tone: Tone; action: string }> = {
  overdue: { icon: ClockAlert, tone: "corail", action: "Voir la facture" },
  out_of_stock: { icon: PackageX, tone: "corail", action: "Voir le stock" },
  low_stock: { icon: AlertTriangle, tone: "ambre", action: "Voir le stock" },
  "credit-notes": { icon: Undo2, tone: "violet", action: "Voir l'avoir" },
}

export function alertLook(item: ActiveNotificationItem) {
  return ALERT_LOOK[item.category === "stock" ? (item.subType ?? "low_stock") : item.category]
}

/** « FAC-125/ADS/2026, échéance le 18/12/2026, en retard de 12 jours » ; en bref : « FAC-125/ADS/2026, en retard de 12 jours ». */
export function alertDetail({ code, detail, brief }: ActiveNotificationItem, isBrief = false): string {
  const reason = (isBrief && brief) || detail
  return code ? `${code}, ${reason.charAt(0).toLowerCase()}${reason.slice(1)}` : reason
}

export function buildActiveNotifications(params: {
  invoices: Invoice[]
  creditNotes: any[]
  services: any[]
  stockCatalog: any[]
  lowStockAlerts: any[]
}): {
  allNotifications: ActiveNotificationItem[]
  overdueInvoices: Invoice[]
  outOfStockItems: any[]
  lowStockItems: any[]
  openCreditNotes: any[]
  totalOverdueAmount: number
  totalOpenCreditNotesAmount: number
} {
  const { invoices = [], creditNotes = [], services = [], stockCatalog = [], lowStockAlerts = [] } = params
  const todayStr = getLocalTodayIso()

  // 1. Factures en retard, la plus ancienne échéance d'abord
  const overdueInvoices = (invoices || [])
    .filter((inv: Invoice) => {
      if (!isInvoicePendingPayment(inv, creditNotes || [])) return false
      if ((inv.status || "").toUpperCase() === "OVERDUE") return true
      return Boolean(inv.dueDate && inv.dueDate < todayStr)
    })
    .sort((a, b) => String(a.dueDate || "9999").localeCompare(String(b.dueDate || "9999")))

  // 2. Alertes de stock (rupture et stock faible)
  const trackedSource =
    stockCatalog && stockCatalog.length > 0
      ? stockCatalog
      : lowStockAlerts && lowStockAlerts.length > 0
        ? lowStockAlerts
        : (services || []).filter((s: any) => Boolean(s.trackStock) && !s.deletedAt)
  const outOfStockItems = trackedSource.filter((item) => getStockLevel(item) === "out_of_stock")
  const lowStockItems = trackedSource.filter((item) => getStockLevel(item) === "low_stock")

  // 3. Avoirs à rembourser : seulement ceux dont la facture est en trop-perçu (mission 09, lot 1).
  //    Un avoir sur une facture non soldée est imputé sur la créance : rien à rembourser.
  const openCreditNotes = (creditNotes || []).filter((cn) => isCreditNoteRefundDue(cn, invoices || [], creditNotes || []))

  const allNotifications: ActiveNotificationItem[] = []
  let totalOverdueAmount = 0

  for (const inv of overdueInvoices) {
    const netDue = getInvoiceNetRemaining(inv, creditNotes)
    totalOverdueAmount += netDue
    const late = inv.dueDate ? daysBetween(inv.dueDate, todayStr) : 0
    const lateFor = late > 0 ? `en retard de ${late} jour${plural(late)}` : ""
    allNotifications.push({
      id: `notif-inv-${inv.id}`,
      category: "overdue",
      name: inv.clientName || "Client",
      code: displayDocumentNumber(inv.number),
      detail: inv.dueDate
        ? `Échéance le ${formatDate(inv.dueDate)}${lateFor && `, ${lateFor}`}`
        : "Facture en retard",
      brief: lateFor || undefined,
      amount: netDue,
      targetPage: "invoices",
      targetSearch: stripTechnicalSuffix(inv.number) || inv.clientName || "",
      targetFilter: "overdue",
    })
  }

  for (const item of [...outOfStockItems, ...lowStockItems]) {
    const name = getStockItemName(item)
    const isOut = getStockLevel(item) === "out_of_stock"
    const quantity = getStockQuantity(item)
    allNotifications.push({
      id: `notif-stock-${isOut ? "out" : "low"}-${item.id}`,
      category: "stock",
      subType: isOut ? "out_of_stock" : "low_stock",
      name,
      detail: `Reste ${formatStockQuantity(quantity, item.unit)}, seuil d'alerte : ${getStockThreshold(item)}`,
      targetPage: "stock",
      targetSearch: name,
      targetFilter: isOut ? "out_of_stock" : "low_stock",
    })
  }

  for (const cn of openCreditNotes) {
    allNotifications.push({
      id: `notif-cn-${cn.id}`,
      category: "credit-notes",
      name: cn.clientName || "Client",
      code: displayDocumentNumber(cn.number),
      detail: `Avoir émis le ${cn.date ? formatDate(cn.date) : "—"}`,
      // La somme à rendre au client, plafonnée à ce qu'il a payé en trop : pas le montant de l'avoir.
      amount: getCreditNoteRefundAmount(cn, invoices || [], creditNotes || []),
      targetPage: "credit-notes",
      targetSearch: stripTechnicalSuffix(cn.number) || cn.clientName || "",
      targetFilter: "open",
    })
  }

  return {
    allNotifications,
    overdueInvoices,
    outOfStockItems,
    lowStockItems,
    openCreditNotes,
    totalOverdueAmount,
    totalOpenCreditNotesAmount: getTotalRefundDue(invoices || [], creditNotes || []),
  }
}
