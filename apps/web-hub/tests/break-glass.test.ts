/**
 * ADR-0105 (lot C) — bris de glace en lecture seule : la lecture passe par les RPC gardées par un accès actif,
 * les erreurs de la base deviennent des messages d'écran, et la pagination ne sort jamais des bornes.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const mockRpc = vi.fn();
const mockGetUser = vi.fn();
const query = {
  select: vi.fn(() => query),
  eq: vi.fn(() => query),
  is: vi.fn(() => query),
  gt: vi.fn(() => query),
  order: vi.fn(() => query),
  then: undefined as unknown,
};
let queryResult: { data: unknown; error: unknown } = { data: [], error: null };
query.then = (resolve: (v: unknown) => void) => resolve(queryResult);

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    rpc: mockRpc,
    auth: { getUser: mockGetUser },
    from: vi.fn(() => query),
  })),
}));

describe("[ADR-0105] lib/breakGlass", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryResult = { data: [], error: null };
  });

  it("traduit les erreurs de la base", async () => {
    const { mapBreakGlassError } = await import("@/lib/breakGlass");
    expect(mapBreakGlassError({ code: "PGRST202", message: "x" }).code).toBe("missing");
    expect(mapBreakGlassError({ code: "P0001", message: "BREAK_GLASS_REQUIRED: aucun accès" }).code).toBe("required");
    expect(mapBreakGlassError({ code: "P0001", message: "BREAK_GLASS_NOT_FOUND: introuvable" }).code).toBe("not_found");
    expect(mapBreakGlassError({ code: "P0001", message: "BREAK_GLASS_DURATION: durée entre 15 et 240 minutes." }).error).toBe(
      "Durée entre 15 et 240 minutes.",
    );
  });

  it("liste : page → décalage, recherche vide → null", async () => {
    const { listBreakGlassDocuments, BREAK_GLASS_PAGE_SIZE } = await import("@/lib/breakGlass");
    mockRpc.mockResolvedValueOnce({ data: { kind: "invoices", total: 0, limit: 25, offset: 50, rows: [] }, error: null });
    const res = await listBreakGlassDocuments("t-1", "invoices", "   ", 3);
    expect(res.ok).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith("hub_break_glass_documents", {
      p_tenant_id: "t-1",
      p_kind: "invoices",
      p_search: null,
      p_limit: BREAK_GLASS_PAGE_SIZE,
      p_offset: 2 * BREAK_GLASS_PAGE_SIZE,
    });
  });

  it("liste sans accès actif : refus explicite (pas de données)", async () => {
    const { listBreakGlassDocuments } = await import("@/lib/breakGlass");
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: "P0001", message: "BREAK_GLASS_REQUIRED: aucun accès support actif" } });
    const res = await listBreakGlassDocuments("t-1", "clients", "", 0);
    expect(res).toMatchObject({ ok: false, code: "required" });
  });

  it("accès actifs : filtrés sur l'administrateur connecté, jamais d'exception", async () => {
    const { getActiveBreakGlassGrants } = await import("@/lib/breakGlass");
    mockGetUser.mockResolvedValueOnce({ data: { user: { id: "admin-1" } } });
    queryResult = {
      data: [{ id: "g-1", tenant_id: "t-1", reason: "Ticket #1", created_at: "a", expires_at: "b", tenants: { name: "Cabinet" } }],
      error: null,
    };
    const grants = await getActiveBreakGlassGrants("t-1");
    expect(grants).toEqual([{ id: "g-1", tenantId: "t-1", tenantName: "Cabinet", reason: "Ticket #1", createdAt: "a", expiresAt: "b" }]);
    expect(query.eq).toHaveBeenCalledWith("granted_to", "admin-1");
    expect(query.eq).toHaveBeenCalledWith("tenant_id", "t-1");
    expect(query.is).toHaveBeenCalledWith("revoked_at", null);

    mockGetUser.mockResolvedValueOnce({ data: { user: { id: "admin-1" } } });
    queryResult = { data: null, error: { code: "42P01", message: "relation does not exist" } };
    expect(await getActiveBreakGlassGrants()).toEqual([]);

    mockGetUser.mockResolvedValueOnce({ data: { user: null } });
    expect(await getActiveBreakGlassGrants()).toEqual([]);
  });

  it("isBreakGlassKind n'accepte que les trois types prévus", async () => {
    const { isBreakGlassKind } = await import("@/lib/breakGlass");
    expect(["invoices", "quotes", "clients"].every(isBreakGlassKind)).toBe(true);
    expect(isBreakGlassKind("payments")).toBe(false);
    expect(isBreakGlassKind(undefined)).toBe(false);
  });
});
