import { dbErrorMessage } from "@/lib/db-error";
import { createClient } from "@/utils/supabase/server";

/**
 * Bris de glace (ADR-0105) : accès support en lecture seule, gardé en base (hub_break_glass_grants).
 * La lecture des documents passe UNIQUEMENT par les RPC hub_break_glass_documents / hub_break_glass_document,
 * qui exigent un accès actif du super-administrateur connecté et tracent chaque consultation.
 */

export type BreakGlassKind = "invoices" | "quotes" | "clients";
export const BREAK_GLASS_KINDS: BreakGlassKind[] = ["invoices", "quotes", "clients"];
export const BREAK_GLASS_PAGE_SIZE = 25;

export interface BreakGlassGrant {
  id: string;
  tenantId: string;
  tenantName: string | null;
  reason: string;
  createdAt: string;
  expiresAt: string;
}

export interface BreakGlassList {
  kind: BreakGlassKind;
  total: number;
  limit: number;
  offset: number;
  rows: Array<Record<string, unknown>>;
  grant: { id: string; expiresAt: string; reason: string };
}

export interface BreakGlassDocument {
  kind: BreakGlassKind;
  document: Record<string, unknown>;
  grant: { id: string; expiresAt: string; reason: string };
}

export type BreakGlassResult<T> = { ok: true; data: T } | { ok: false; code: "required" | "missing" | "not_found" | "error"; error: string };

export function isBreakGlassKind(value: unknown): value is BreakGlassKind {
  return typeof value === "string" && (BREAK_GLASS_KINDS as string[]).includes(value);
}

const isMissingFunction = (code?: string) => code === "PGRST202" || code === "42883" || code === "PGRST205" || code === "42P01";

/** Traduit une erreur des RPC de bris de glace en message pour l'écran. */
export function mapBreakGlassError(error: { code?: string; message?: string } | null | undefined): { code: "required" | "missing" | "not_found" | "error"; error: string } {
  const message = error?.message ?? "";
  if (isMissingFunction(error?.code)) {
    return { code: "missing", error: "L'accès support n'est pas encore installé sur la base (migration 20261228130000 à appliquer)." };
  }
  if (message.includes("BREAK_GLASS_REQUIRED")) {
    return { code: "required", error: "Aucun accès support actif pour cette entreprise : ouvrez un bris de glace depuis sa fiche." };
  }
  if (message.includes("BREAK_GLASS_NOT_FOUND")) {
    return { code: "not_found", error: "Document introuvable pour cette entreprise." };
  }
  if (/^BREAK_GLASS_[A-Z]+:/.test(message)) return { code: "error", error: dbErrorMessage({ code: "P0001", message }) };
  return { code: "error", error: dbErrorMessage(error, "L'accès support a échoué") };
}

/** Accès actifs du super-administrateur connecté (toutes entreprises, ou une seule). Jamais d'exception. */
export async function getActiveBreakGlassGrants(tenantId?: string): Promise<BreakGlassGrant[]> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return [];

    let query = supabase
      .from("hub_break_glass_grants")
      .select("id, tenant_id, reason, created_at, expires_at, tenants(name)")
      .eq("granted_to", user.id)
      .is("revoked_at", null)
      .gt("expires_at", new Date().toISOString())
      .order("expires_at", { ascending: true });
    if (tenantId) query = query.eq("tenant_id", tenantId);

    const { data, error } = await query;
    if (error || !data) return [];
    return data.map((g) => {
      const tenant = (Array.isArray(g.tenants) ? g.tenants[0] : g.tenants) as { name?: string } | null;
      return {
        id: g.id as string,
        tenantId: g.tenant_id as string,
        tenantName: tenant?.name ?? null,
        reason: g.reason as string,
        createdAt: g.created_at as string,
        expiresAt: g.expires_at as string,
      };
    });
  } catch {
    return [];
  }
}

export async function listBreakGlassDocuments(
  tenantId: string,
  kind: BreakGlassKind,
  search: string,
  page: number,
): Promise<BreakGlassResult<BreakGlassList>> {
  const supabase = await createClient();
  const safePage = Number.isInteger(page) && page > 0 ? page : 1;
  const { data, error } = await supabase.rpc("hub_break_glass_documents", {
    p_tenant_id: tenantId,
    p_kind: kind,
    p_search: search.trim() || null,
    p_limit: BREAK_GLASS_PAGE_SIZE,
    p_offset: (safePage - 1) * BREAK_GLASS_PAGE_SIZE,
  });
  if (error || !data) return { ok: false, ...mapBreakGlassError(error) };
  return { ok: true, data: data as BreakGlassList };
}

export async function getBreakGlassDocument(
  tenantId: string,
  kind: BreakGlassKind,
  id: string,
): Promise<BreakGlassResult<BreakGlassDocument>> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("hub_break_glass_document", { p_tenant_id: tenantId, p_kind: kind, p_id: id });
  if (error || !data) return { ok: false, ...mapBreakGlassError(error) };
  return { ok: true, data: data as BreakGlassDocument };
}
