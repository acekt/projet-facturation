import { BILLING_PERIOD_LABELS, formatDateTime, formatNumber, plural } from "@/lib/format";
import type { LicenceState, TenantState } from "@/lib/kpi/rules";

/** Vocabulaire unique du Hub (ADR-0106) : une même notion a le même mot sur tous les écrans, l'export et la recherche. */

export type Tone = "success" | "info" | "warning" | "danger" | "neutral";

/** Couleurs lisibles en thème clair et sombre (contraste vérifié), partagées par tous les badges. */
export const TONE_CLASSES: Record<Tone, string> = {
  success: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30",
  info: "bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/30",
  warning: "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30",
  danger: "bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/30",
  neutral: "bg-muted text-muted-foreground border-border",
};

export const TENANT_STATE: Record<TenantState, { label: string; plural: string; tone: Tone }> = {
  active: { label: "Active", plural: "Actives", tone: "success" },
  trial: { label: "À l'essai", plural: "À l'essai", tone: "info" },
  grace: { label: "Période de grâce", plural: "En période de grâce", tone: "warning" },
  expired: { label: "Expirée", plural: "Expirées", tone: "danger" },
  suspended: { label: "Suspendue", plural: "Suspendues", tone: "danger" },
};

export function deadlineText({ daysLeft, state }: Pick<LicenceState, "daysLeft" | "state">): string {
  if (daysLeft === null) return state === "expired" ? "Échéance non renseignée" : "Sans échéance";
  if (daysLeft > 0) return `Dans ${plural(daysLeft, "jour")}`;
  if (daysLeft === 0) return state === "grace" || state === "expired" ? "Échue aujourd'hui" : "Aujourd'hui";
  return `Échue depuis ${plural(-daysLeft, "jour")}`;
}

/** Rôles des utilisateurs du poste ; un rôle inconnu garde son nom. */
export function roleLabel(role: string | null | undefined): string {
  const labels: Record<string, string> = {
    admin: "Administrateur", tenant_admin: "Administrateur", owner: "Administrateur",
    user: "Opérateur", operator: "Opérateur", operateur: "Opérateur", tenant_user: "Opérateur", member: "Opérateur",
    superadmin: "Super-administrateur", super_admin: "Super-administrateur",
  };
  return labels[String(role || "").toLowerCase()] ?? (role || "Non défini");
}

export type AuditCategory = "support" | "status" | "licence" | "plan" | "other";
export const AUDIT_CATEGORY_LABELS: Record<AuditCategory, string> = {
  support: "Accès support",
  status: "Suspensions et réactivations",
  licence: "Licences",
  plan: "Formules",
  other: "Autres",
};

const AUDIT_ACTIONS: Record<string, { label: string; category: AuditCategory }> = {
  TENANT_CREATE: { label: "Entreprise créée", category: "other" },
  TENANT_SUSPEND: { label: "Entreprise suspendue", category: "status" },
  TENANT_REACTIVATE: { label: "Entreprise réactivée", category: "status" },
  TENANT_UPDATE_PLAN: { label: "Formule changée", category: "plan" },
  TENANT_UPDATE_NOTES: { label: "Notes internes modifiées", category: "other" },
  TENANT_RELEASE_DEVICE: { label: "Poste libéré", category: "other" },
  TENANT_BREAK_GLASS_ACCESS: { label: "Accès support ouvert", category: "support" },
  BREAK_GLASS_ACCESS: { label: "Accès support ouvert", category: "support" },
  TENANT_BREAK_GLASS_REVOKE: { label: "Accès support fermé", category: "support" },
  TENANT_BREAK_GLASS_VIEW: { label: "Liste consultée (support)", category: "support" },
  TENANT_BREAK_GLASS_VIEW_DOCUMENT: { label: "Document consulté (support)", category: "support" },
  LICENSE_EXTEND: { label: "Licence prolongée", category: "licence" },
  PLAN_CREATE: { label: "Formule créée", category: "plan" },
  ANNOUNCEMENT_CREATE: { label: "Annonce diffusée", category: "other" },
  ANNOUNCEMENT_ACTIVATE: { label: "Annonce remise en ligne", category: "other" },
  ANNOUNCEMENT_DEACTIVATE: { label: "Annonce retirée", category: "other" },
  ALERT_ACKNOWLEDGED: { label: "Alerte prise en charge", category: "other" },
  ALERT_RESOLVED: { label: "Alerte clôturée", category: "other" },
};

/** Les actions sont journalisées dans deux styles (« tenant.suspend », « LICENSE_EXTEND ») : une seule table de libellés. */
export function auditAction(action: string | null | undefined): { label: string; category: AuditCategory } {
  const key = String(action || "").toUpperCase().replace(/[.\s-]+/g, "_");
  const known = AUDIT_ACTIONS[key];
  if (known) return known;
  const category: AuditCategory = key.includes("BREAK_GLASS")
    ? "support"
    : key.includes("SUSPEND") || key.includes("REACTIVATE")
      ? "status"
      : key.includes("LICENSE") || key.includes("LICENCE")
        ? "licence"
        : key.includes("PLAN")
          ? "plan"
          : "other";
  return { label: action || "Action inconnue", category };
}

const DETAIL_LABELS: Record<string, string> = {
  name: "Nom", country: "Pays", planId: "Formule (identifiant)", trial: "À l'essai", licenceDays: "Durée (jours)",
  previousStatus: "Statut avant", newStatus: "Statut après", previousPlanId: "Formule avant (identifiant)", newPlanId: "Formule après (identifiant)",
  trialConverted: "Passage d'essai à cliente", daysAdded: "Jours ajoutés", previousExpiry: "Échéance avant", newExpiry: "Échéance après",
  reactivated: "Remise en service", deviceId: "Poste (identifiant)", code: "Code", priceXaf: "Prix (FCFA)", billingPeriod: "Périodicité",
  maxUsers: "Utilisateurs autorisés", maxDevices: "Postes autorisés", title: "Titre", level: "Niveau", targetTenantId: "Entreprise visée (identifiant)",
  endsAt: "Fin d'affichage", kind: "Liste ouverte", minutes: "Durée (minutes)", expiresAt: "Fin de l'accès", grantId: "Accès (identifiant)",
  documentId: "Document (identifiant)", mode: "Mode", scope: "Documents autorisés", search: "Recherche", offset: "Lignes passées", returned: "Lignes affichées",
};
const DOCUMENT_KINDS: Record<string, string> = { invoices: "Factures", quotes: "Devis", clients: "Clients", payments: "Règlements" };
const DETAIL_VALUES: Record<string, (value: string) => string | undefined> = {
  kind: (v) => DOCUMENT_KINDS[v],
  scope: (v) => DOCUMENT_KINDS[v],
  mode: (v) => (v === "READ_ONLY_SUPPORT" ? "Lecture seule" : undefined),
  previousStatus: (v) => TENANT_STATE[v as TenantState]?.label,
  newStatus: (v) => TENANT_STATE[v as TenantState]?.label,
  billingPeriod: (v) => BILLING_PERIOD_LABELS[v],
  level: (v) => ANNOUNCEMENT_LEVELS[v]?.label,
};
const ISO_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** Détails enregistrés avec une action du journal ; une clé inconnue garde son nom. */
export const auditDetailLabel = (key: string): string => DETAIL_LABELS[key] ?? key;

export function auditDetailValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Oui" : "Non";
  if (typeof value === "number") return formatNumber(value);
  if (Array.isArray(value)) return value.map((v) => auditDetailValue(key, v)).join(", ") || "—";
  if (typeof value !== "string") return JSON.stringify(value);
  return DETAIL_VALUES[key]?.(value) ?? (ISO_DATE.test(value) ? formatDateTime(value) : value);
}

export const SEVERITY: Record<string, { label: string; tone: Tone }> = {
  critical: { label: "Critique", tone: "danger" },
  warning: { label: "Avertissement", tone: "warning" },
  info: { label: "Information", tone: "info" },
};
export const ANNOUNCEMENT_LEVELS: Record<string, { label: string; tone: Tone }> = {
  info: { label: "Information", tone: "info" },
  warning: { label: "Avertissement", tone: "warning" },
  maintenance: { label: "Maintenance", tone: "neutral" },
  critical: { label: "Critique", tone: "danger" },
};
export const ALERT_STATUS: Record<string, { label: string; tone: Tone }> = {
  open: { label: "Ouverte", tone: "danger" },
  acknowledged: { label: "Prise en charge", tone: "warning" },
  resolved: { label: "Clôturée", tone: "success" },
};

/** État d'un poste : dernière synchronisation réussie, en erreur, ou jamais faite. */
export const DEVICE_STATUS: Record<string, { label: string; tone: Tone }> = {
  success: { label: "Synchronisé", tone: "success" },
  error: { label: "En erreur", tone: "danger" },
  pending: { label: "En attente", tone: "neutral" },
};

/** Statuts des documents consultés par le support : mêmes mots que sur le poste. */
export function documentStatusLabel(kind: "invoices" | "quotes" | "clients", status: unknown): string {
  const s = String(status ?? "").toUpperCase();
  if (!s) return "—";
  if (kind === "clients") return s === "ACTIVE" ? "Actif" : s === "INACTIVE" ? "Inactif" : String(status);
  if (s === "DRAFT" || s === "BROUILLON") return "Brouillon";
  const invoice: Record<string, string> = {
    PAID: "Soldée", PARTIALLY_PAID: "Partielle", PARTIAL: "Partielle", CANCELLED: "Annulée", ANNULEE: "Annulée",
    UNPAID: "Non payée", OVERDUE: "Non payée", PENDING: "Non payée", SENT: "Non payée", OPEN: "Non payée",
  };
  const quote: Record<string, string> = {
    EN_ATTENTE: "En attente", PENDING: "En attente", VALIDE: "En attente", ACCEPTED: "En attente", ENVOYE: "Envoyé", SENT: "Envoyé",
    CONVERTI: "Converti", REFUSE: "Refusé", REJECTED: "Refusé", EXPIRE: "Expiré", EXPIRED: "Expiré",
  };
  return (kind === "invoices" ? invoice : quote)[s] ?? String(status);
}

export interface AlertMetadata { metric_name?: string; current_value?: unknown }

const METRICS: Record<string, { title: string; text: (value: number) => string }> = {
  sync_errors_count: { title: "Erreurs de synchronisation", text: (v) => `${plural(v, "erreur")} de synchronisation en 24 heures` },
  days_since_last_sync: { title: "Poste non synchronisé", text: (v) => `Aucune synchronisation depuis ${plural(v, "jour")}` },
  days_before_expiry: {
    title: "Licence à renouveler",
    text: (v) => (v < 0 ? `Échéance dépassée depuis ${plural(-v, "jour")}` : v === 0 ? "Échéance aujourd'hui" : `Échéance dans ${plural(v, "jour")}`),
  },
};

/**
 * Titre et message d'une alerte, construits depuis sa mesure. La base enregistre le nom de la règle et son seuil brut :
 * « Licence proche expiration (15j) » s'affichait pour une licence échue depuis 41 jours, avec « seuil : gte 7 ».
 */
export function alertText(
  alert: { title: string; message: string; metadata: unknown },
  measure: number = Number((alert.metadata as AlertMetadata | null)?.current_value ?? NaN),
): { title: string; message: string } {
  const metric = METRICS[(alert.metadata as AlertMetadata | null)?.metric_name ?? ""];
  if (!metric || !Number.isFinite(measure)) return { title: alert.title, message: alert.message };
  return { title: metric.title, message: `${metric.text(measure)}.` };
}

/** Score de santé d'une entreprise (0 à 100). */
export const HEALTH: Record<"champion" | "stable" | "watch" | "churn_risk", { label: string; plural: string; range: string; tone: Tone }> = {
  champion: { label: "Très active", plural: "Très actives", range: "80 à 100", tone: "success" },
  stable: { label: "Stable", plural: "Stables", range: "60 à 79", tone: "info" },
  watch: { label: "À surveiller", plural: "À surveiller", range: "40 à 59", tone: "warning" },
  churn_risk: { label: "À risque", plural: "À risque", range: "moins de 40", tone: "danger" },
};

/** Ancienneté du dernier signe de vie d'un poste. */
export const STALENESS: Record<"active_24h" | "moderate_7d" | "stale_gt_7d", string> = {
  active_24h: "Vu depuis moins de 24 h",
  moderate_7d: "Vu cette semaine",
  stale_gt_7d: "Sans nouvelle depuis plus de 7 jours",
};
