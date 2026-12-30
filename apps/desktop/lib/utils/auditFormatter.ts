import { stripTechnicalSuffix } from "@/lib/utils/document-number"
import { formatCurrency } from "@/lib/utils"
import { normalizeText } from "@/lib/utils/text"
import { displayCreditNoteReason } from "@/lib/utils/credit-note-status"

export interface FormattedAuditLog {
  actionLabel: string
  actionVariant: "default" | "secondary" | "destructive" | "outline" | "success" | "warning" | "info"
  entityLabel: string
  humanDetails: string
  rawJson?: Record<string, unknown> | null
}

const ACTION_MAP: Record<string, { label: string; variant: FormattedAuditLog["actionVariant"] }> = {
  CREATE: { label: "Création", variant: "info" },
  UPDATE: { label: "Modification", variant: "warning" },
  DELETE: { label: "Suppression", variant: "destructive" },
  SHARE: { label: "Partage", variant: "default" },
  LOGIN: { label: "Connexion", variant: "success" },
  LOGOUT: { label: "Déconnexion", variant: "secondary" },
  // ADR-0105 (lot D) : sauvegardes et restauration
  BACKUP: { label: "Sauvegarde", variant: "info" },
  RESTORE_REQUESTED: { label: "Restauration demandée", variant: "warning" },
  RESTORE_CANCELLED: { label: "Restauration annulée", variant: "secondary" },
  RESTORE: { label: "Restauration", variant: "warning" },
  RESTORE_FAILED: { label: "Restauration refusée", variant: "destructive" },
  USER_LOGIN: { label: "Connexion", variant: "success" },
  USER_LOGOUT: { label: "Déconnexion", variant: "secondary" },
  PAYMENT_CREATE: { label: "Encaissement", variant: "success" },
  INVOICE_CREATE: { label: "Création", variant: "info" },
  INVOICE_UPDATE: { label: "Modification", variant: "warning" },
  INVOICE_CANCEL: { label: "Annulation", variant: "warning" },
  INVOICE_DELETE: { label: "Suppression", variant: "destructive" },
  QUOTE_CREATE: { label: "Création", variant: "info" },
  QUOTE_UPDATE: { label: "Modification", variant: "warning" },
  QUOTE_CONVERT: { label: "Conversion devis", variant: "default" },
  QUOTE_STATUS_UPDATE: { label: "Statut du devis", variant: "warning" },
  QUOTE_DELETE: { label: "Suppression", variant: "destructive" },
  CREDIT_NOTE_CREATE: { label: "Création", variant: "info" },
  CREDIT_NOTE_REFUND: { label: "Remboursement", variant: "warning" },
  SEED_INIT: { label: "Initialisation", variant: "secondary" },
  CREDIT_NOTE_UPDATE: { label: "Modification", variant: "warning" },
  CREDIT_NOTE_DELETE: { label: "Suppression", variant: "destructive" },
  CLIENT_CREATE: { label: "Création", variant: "info" },
  CLIENT_UPDATE: { label: "Modification", variant: "warning" },
  CLIENT_STATUS_UPDATE: { label: "Statut client", variant: "warning" },
  CLIENT_DELETE: { label: "Suppression", variant: "destructive" },
  SERVICE_CREATE: { label: "Création", variant: "info" },
  SERVICE_UPDATE: { label: "Modification", variant: "warning" },
  SERVICE_DELETE: { label: "Suppression", variant: "destructive" },
  STOCK_IN: { label: "Entrée stock", variant: "success" },
  STOCK_OUT: { label: "Sortie stock", variant: "warning" },
  SETTINGS_UPDATE: { label: "Modification", variant: "warning" },
  PASSWORD_CHANGED: { label: "Mot de passe", variant: "info" },
  LOGIN_SUCCESS: { label: "Connexion", variant: "success" },
  LOGIN_FAILED: { label: "Échec connexion", variant: "destructive" },
  LOGIN_LOCKED: { label: "Compte verrouillé", variant: "destructive" },
  LOGIN_BLOCKED: { label: "Accès bloqué", variant: "destructive" },
  SUSPICIOUS_BRUTE_FORCE: { label: "Alerte sécurité", variant: "destructive" },
}

const ENTITY_MAP: Record<string, string> = {
  document: "Document",
  payment: "Règlement",
  invoice: "Facture",
  quote: "Devis",
  creditnote: "Avoir",
  credit_note: "Avoir",
  stock: "Stock",
  stock_movement: "Stock",
  ledger: "Livre des comptes",
  ledger_entry: "Livre des comptes",
  client: "Client",
  service: "Service",
  settings: "Paramètres",
  user: "Utilisateur",
  auth: "Authentification",
  security: "Sécurité",
  system: "Système",
  tenant: "Espace fiscal",
}

/**
 * Nettoie les numéros de documents en retirant tout suffixe technique UUID/hexadécimal
 * ex: DEV-101/GM/2026-E8EA -> DEV-101/GM/2026
 */
export function cleanDocumentNumber(docNum?: string | null): string {
  return stripTechnicalSuffix(docNum)
}

/**
 * Formate les montants monétaires et normalise les libellés comptables dans un texte d'audit.
 * - Transforme tout motif `(\d+)\s*(?:XAF|FCFA)` en montant formaté (ex: `1072620 XAF` -> `1 072 620 FCFA`).
 * - Transforme "Création écriture OUT de ..." en "Dépense enregistrée : ..."
 * - Transforme "Création écriture IN de ..." en "Recette enregistrée : ..."
 */
export function formatAuditMoneyAndPhrases(text?: string | null): string {
  if (!text) return "";
  let res = text
    .replace(/Création écriture OUT de\s+/gi, "Dépense enregistrée : ")
    .replace(/Création écriture IN de\s+/gi, "Recette enregistrée : ")
    // Rôle d'un compte créé : la ligne garde le code (« user »), l'écran donne le nom.
    .replace(/\((admin|user)\)/g, (_match, role) => `(${role === "admin" ? "administrateur" : "opérateur"})`)
    // Typographie française : une espace avant le deux-points (« Client supprimé : … »). Les heures ne sont pas touchées.
    .replace(/([\p{L}\d)»]):(?=\s)/gu, "$1 :");

  res = res.replace(/\b(\d{1,3}(?:[\s\u00a0\u202f]\d{3})*|\d+)\s*(?:XAF|FCFA)\b/gi, (_match, numStr) => {
    const rawDigits = numStr.replace(/[\s\u00a0\u202f]/g, "");
    const val = Math.round(Number(rawDigits));
    if (isNaN(val)) return _match;
    const formatted = val.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ");
    return `${formatted} FCFA`;
  });

  return res;
}

/**
 * Nettoie toute occurrence de numéro de document au sein d'un texte ou d'une phrase d'audit
 */
export function cleanDocumentNumbersInText(text?: string | null): string {
  if (!text) return ""
  return formatAuditMoneyAndPhrases(stripTechnicalSuffix(text));
}

/** Nom de l'auteur : les anciennes lignes portent « System » quand personne n'était connecté. */
export function formatAuditAuthor(name?: string | null): string {
  const value = String(name ?? "").trim()
  return !value || /^system$/i.test(value) ? "Système" : value
}

const AUDIT_DATE = new Intl.DateTimeFormat("fr-FR", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Africa/Libreville",
})

/** Date du journal, à l'heure du Gabon quel que soit le fuseau du poste. SQLite écrit « AAAA-MM-JJ HH:MM:SS » en UTC. */
function auditDateParts(dateString: string): Record<string, string> | null {
  const raw = dateString.trim()
  const hasZone = /(Z|[+-]\d{2}:?\d{2})$/i.test(raw)
  const iso = raw.includes("T") ? (hasZone ? raw : `${raw}+01:00`) : raw.replace(" ", "T") + (hasZone ? "" : "Z")
  let date = new Date(iso)
  if (Number.isNaN(date.getTime())) date = new Date(raw)
  if (Number.isNaN(date.getTime())) return null
  return Object.fromEntries(AUDIT_DATE.formatToParts(date).map((part) => [part.type, part.value]))
}

export function formatAuditDateTimeFr(dateString?: string | null): string {
  if (!dateString) return "—"
  const p = auditDateParts(dateString)
  return p ? `${p.day}/${p.month}/${p.year} à ${p.hour}:${p.minute}:${p.second}` : dateString.trim()
}

/**
 * Format court pour timeline et widgets : "DD/MM à HH:mm" (ex: "05/11 à 08:21")
 */
export function formatAuditShortDateTimeFr(dateString?: string | null): string {
  if (!dateString) return "—"
  const p = auditDateParts(dateString)
  return p ? `${p.day}/${p.month} à ${p.hour}:${p.minute}` : dateString.trim()
}

/**
 * Codes d'action et d'objet dont le libellé affiché correspond à la recherche (ADR-0106). La base garde des codes
 * anglais (« DELETE », « invoice ») : chercher « suppression » ou « facture », pourtant écrits à l'écran, ne
 * trouvait rien.
 */
export function findAuditCodes(query: string): { actions: string[]; entities: string[] } {
  const q = normalizeText(query)
  if (q.length < 3) return { actions: [], entities: [] }
  return {
    actions: Object.keys(ACTION_MAP).filter((code) => normalizeText(ACTION_MAP[code]?.label).includes(q)),
    entities: Object.keys(ENTITY_MAP).filter((code) => normalizeText(ENTITY_MAP[code]).includes(q)),
  }
}

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Brouillon",
  BROUILLON: "Brouillon",
  PENDING: "En attente",
  EN_ATTENTE: "En attente",
  UNPAID: "Non payée",
  PARTIAL: "Partielle",
  PARTIALLY_PAID: "Partielle",
  PAID: "Soldée",
  PAYEE: "Soldée",
  OVERDUE: "En retard",
  CANCELLED: "Annulée",
  ANNULEE: "Annulée",
  SENT: "Envoyé",
  ENVOYE: "Envoyé",
  CONVERTI: "Converti",
  REFUSE: "Refusé",
  EXPIRE: "Expiré",
  EXPIRED: "Expiré",
  OPEN: "Ouvert",
  REFUNDED: "Remboursé",
}

const statusLabel = (status: unknown) => STATUS_LABELS[String(status ?? "").trim().toUpperCase()] ?? String(status ?? "")

export function formatAuditAction(action: string): { label: string; variant: FormattedAuditLog["actionVariant"] } {
  const normalized = (action || "").trim().toUpperCase()
  if (ACTION_MAP[normalized]) {
    return ACTION_MAP[normalized]
  }
  if (normalized.includes("CREATE")) return { label: "Création", variant: "info" }
  if (normalized.includes("UPDATE")) return { label: "Modification", variant: "warning" }
  if (normalized.includes("DELETE")) return { label: "Suppression", variant: "destructive" }
  if (normalized.includes("SHARE")) return { label: "Partage", variant: "default" }
  if (normalized.includes("LOGIN")) return { label: "Connexion", variant: "success" }
  if (normalized.includes("LOGOUT")) return { label: "Déconnexion", variant: "secondary" }
  return {
    label: action ? action.replace(/_/g, " ").toLowerCase() : "Action",
    variant: "secondary",
  }
}

export function formatAuditEntity(entityType: string): string {
  const normalized = (entityType || "").trim().toLowerCase()
  return ENTITY_MAP[normalized] || entityType || "Système"
}

export function formatAuditDetails(rawDetails?: string | null): { humanText: string; rawJson: Record<string, unknown> | null } {
  if (!rawDetails || !rawDetails.trim()) {
    return { humanText: "—", rawJson: null }
  }

  const trimmed = rawDetails.trim()
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) {
    return { humanText: cleanDocumentNumbersInText(trimmed), rawJson: null }
  }

  try {
    const data = JSON.parse(trimmed)
    if (typeof data !== "object" || data === null) {
      return { humanText: cleanDocumentNumbersInText(String(data)), rawJson: null }
    }

    const d = data as Record<string, any>
    const parts: string[] = []

    // 0. Installation du poste : ces deux événements s'affichaient avec leurs noms de champs (« adminEmail : … »).
    if (d.action === "FIRST_RUN_SETUP") {
      return { humanText: `Installation de l'entreprise ${d.companyName || ""}`.trim() + (d.username ? `, compte administrateur : ${d.username}` : ""), rawJson: d }
    }
    if (d.action === "DEVICE_ENROLLED") {
      return { humanText: `Poste rattaché à l'entreprise ${d.companyName || ""}`.trim(), rawJson: d }
    }

    // 1. Paiement / Encaissement
    if (d.amount !== undefined && (d.invoiceNumber || d.paymentMethod)) {
      const formattedAmount = typeof d.amount === "number" ? formatCurrency(d.amount) : `${d.amount} FCFA`
      let p = `Règlement de ${formattedAmount}`
      if (d.invoiceNumber) p += ` sur ${cleanDocumentNumber(d.invoiceNumber)}`
      if (d.paymentMethod) p += ` (${d.paymentMethod})`
      if (d.reference) p += `, réf. : ${d.reference}`
      return { humanText: cleanDocumentNumbersInText(p), rawJson: d }
    }

    // 2. Facture
    if (d.invoiceNumber) {
      const invNum = cleanDocumentNumber(d.invoiceNumber)
      let p = `Facture ${invNum}`
      if (d.client || d.clientName) p += ` pour ${d.client || d.clientName}`
      if (d.total !== undefined) p += `, ${formatCurrency(Number(d.total))}`
      if (d.status) p += `, statut : ${statusLabel(d.status)}`
      return { humanText: cleanDocumentNumbersInText(p), rawJson: d }
    }

    // 3. Devis
    if (d.quoteNumber) {
      const qNum = cleanDocumentNumber(d.quoteNumber)
      let p = `Devis ${qNum}`
      if (d.client || d.clientName) p += ` pour ${d.client || d.clientName}`
      if (d.total !== undefined) p += `, ${formatCurrency(Number(d.total))}`
      if (d.invoiceNumber) p += ` converti en ${cleanDocumentNumber(d.invoiceNumber)}`
      return { humanText: cleanDocumentNumbersInText(p), rawJson: d }
    }

    // 4. Avoir
    if (d.creditNoteNumber || d.number) {
      const num = cleanDocumentNumber(d.creditNoteNumber || d.number)
      let p = `Avoir ${num}`
      if (d.clientName || d.client) p += ` émis pour ${d.clientName || d.client}`
      if (d.total !== undefined) p += `, ${formatCurrency(Number(d.total))}`
      if (d.reason) p += `, motif : ${displayCreditNoteReason(d.reason)}`
      return { humanText: cleanDocumentNumbersInText(p), rawJson: d }
    }

    // 5. Client
    if (d.clientName || d.name) {
      let p = `Client « ${d.clientName || d.name} »`
      if (d.email) p += ` (${d.email})`
      if (d.nif) p += `, NIF : ${d.nif}`
      return { humanText: cleanDocumentNumbersInText(p), rawJson: d }
    }

    // 6. Generic key-values in clean readable French
    for (const [k, v] of Object.entries(d)) {
      if (k === "action" || k === "tenant_id" || k === "deletedAt") continue
      if (v !== undefined && v !== null && v !== "") {
        const keyLabel = k === "reason" ? "Motif" : k === "notes" ? "Note" : k === "message" ? "Détail" : k
        const valStr = typeof v === "string" ? cleanDocumentNumbersInText(v) : v
        parts.push(`${keyLabel} : ${valStr}`)
      }
    }

    return {
      humanText: parts.length > 0 ? formatAuditMoneyAndPhrases(parts.join(", ")) : "Opération enregistrée",
      rawJson: d,
    }
  } catch {
    return { humanText: cleanDocumentNumbersInText(trimmed), rawJson: null }
  }
}
