/** Journal d'audit : première page lue au démarrage et clé de cache, partagées avec le chargement initial (ADR-0106). */
export const AUDIT_PAGE_SIZE = 9;

export interface AuditView {
  page: number;
  search?: string;
  action?: string;
  entity?: string;
  order?: "desc" | "asc";
  /** Lignes par page : autant qu'il en tient dans la fenêtre. */
  size?: number;
}

export function auditCacheKey({ page, search = "", action = "ALL", entity = "ALL", order = "desc", size = AUDIT_PAGE_SIZE }: AuditView): string {
  return [page, size, search.trim(), action, entity, order].join("|");
}

/**
 * Même regroupement que le filtre « Action » de la page (requête SQL de `getPaginatedAuditLogs`), pour l'export.
 * L'export comparait le code exact : « Connexions » ne trouvait jamais « LOGIN_SUCCESS ».
 */
export function matchesAuditAction(action: string | null | undefined, filter: string): boolean {
  const code = String(action ?? "").toUpperCase();
  switch (filter.toUpperCase()) {
    case "ALL":
      return true;
    case "CREATE":
      return code === "CREATE" || code === "STOCK_IN" || /._CREATE$/.test(code);
    case "UPDATE":
      return code === "UPDATE" || code === "STOCK_OUT" || code === "PASSWORD_CHANGED" || /._(UPDATE|CANCEL|CONVERT|REFUND)$/.test(code);
    case "DELETE":
      return code === "DELETE" || /._DELETE$/.test(code);
    case "LOGIN":
      return /^(USER_)?LOG(IN|OUT)/.test(code) || code === "SUSPICIOUS_BRUTE_FORCE";
    case "BACKUP":
      return code === "BACKUP" || code.startsWith("RESTORE");
    default:
      return code === filter.toUpperCase();
  }
}

export const AUDIT_ACTION_FILTERS = [
  { value: "ALL", label: "Toutes les actions" },
  { value: "CREATE", label: "Créations" },
  { value: "UPDATE", label: "Modifications" },
  { value: "DELETE", label: "Suppressions" },
  { value: "SHARE", label: "Partages" },
  { value: "LOGIN", label: "Connexions" },
  { value: "BACKUP", label: "Sauvegardes" },
];
