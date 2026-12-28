import { describe, it, expect, vi, beforeEach } from "vitest";
import { createFakeSupabase } from "./helpers/fake-supabase";

// Mock next/cache
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

// Mock DAL
vi.mock("@/lib/auth/dal", () => ({
  requireSuperadmin: vi.fn().mockResolvedValue({
    user: { id: "super-1", email: "admin@hub.com" },
    profile: { role: "superadmin", isActive: true },
    aal: { currentLevel: "aal2" },
  }),
}));

// Mock Audit
const mockLogHubAudit = vi.fn().mockResolvedValue("audit-log-uuid-1");
vi.mock("@/lib/audit", () => ({
  logHubAudit: (args: any) => mockLogHubAudit(args),
}));

// Faux Supabase en mémoire : une modification qui ne touche aucune ligne se voit (ADR-0106).
const TRIAL_PLAN = { id: "plan-trial", code: "free_trial", name: "Essai", price_xaf: 0 };
const PRO_PLAN = { id: "plan-pro", code: "pro", name: "Pro", price_xaf: 35000 };
let supabase = createFakeSupabase({});
const tenant = () => supabase.tables.tenants[0];
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString();
const daysUntil = (iso: string) => Math.round((new Date(iso).getTime() - Date.now()) / 86_400_000);

const mockRpc = vi.fn(async (_fn: string, _args?: unknown) => ({
  data: { id: "grant-1", expires_at: "2026-12-28T12:00:00.000Z" } as unknown,
  error: null as null | { code?: string; message: string },
}));
vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: supabase.client.from,
    rpc: mockRpc,
  })),
}));

describe("H3 Gestion des Tenants & Protocole de Bris de Glace", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabase = createFakeSupabase({
      tenants: [{ id: "tenant-123", name: "Alpha BTP", status: "active", plan_id: "plan-pro", license_expires_at: inDays(90), trial_ends_at: null }],
      plans: [TRIAL_PLAN, PRO_PLAN],
      hub_audit_logs: [],
    });
  });

  it("1. createTenantAction refuse la création si la raison sociale est trop courte", async () => {
    const { createTenantAction } = await import("@/app/admin/tenants/actions");

    const formData = new FormData();
    formData.append("name", "A");

    const res = await createTenantAction(formData);
    expect(res.success).toBe(false);
    expect(res.error).toContain("2 caractères min");
  });

  it("2. createTenantAction crée le tenant et journalise l'audit", async () => {
    const { createTenantAction } = await import("@/app/admin/tenants/actions");

    const formData = new FormData();
    formData.append("name", "Entreprise Test SARL");
    formData.append("country", "Cameroun");

    const res = await createTenantAction(formData);

    expect(res.success).toBe(true);
    const created = supabase.tables.tenants[1];
    expect(created).toMatchObject({ name: "Entreprise Test SARL", country: "Cameroun", status: "active", trial_ends_at: null, license_expires_at: null });
    expect(res.data?.id).toBe(created.id);
    expect(mockLogHubAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "tenant.create",
        targetId: created.id,
      })
    );
  });

  it("3. toggleTenantStatusAction refuse la suspension sans motif clair", async () => {
    const { toggleTenantStatusAction } = await import("@/app/admin/tenants/actions");

    const res = await toggleTenantStatusAction({
      tenantId: "tenant-123",
      status: "suspended",
      reason: "nope",
    });

    expect(res.success).toBe(false);
    expect(res.error).toContain("5 caractères min");
  });

  it("4. toggleTenantStatusAction suspend le tenant et trace l'opération", async () => {
    const { toggleTenantStatusAction } = await import("@/app/admin/tenants/actions");

    const res = await toggleTenantStatusAction({
      tenantId: "tenant-123",
      status: "suspended",
      reason: "Défaut de paiement constaté après relance",
    });

    expect(res.success).toBe(true);
    expect(tenant()).toMatchObject({ status: "suspended", suspended_reason: "Défaut de paiement constaté après relance" });
    expect(mockLogHubAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "tenant.suspend",
        targetId: "tenant-123",
      })
    );
  });

  it("5. breakGlassAccessAction exige un motif circonstancié et l'enregistre", async () => {
    const { breakGlassAccessAction } = await import("@/app/admin/tenants/actions");

    // Motif trop court
    const shortRes = await breakGlassAccessAction({
      tenantId: "tenant-123",
      reason: "court",
    });
    expect(shortRes.success).toBe(false);
    expect(shortRes.error).toContain("10 caractères min");

    // Motif valide
    const validRes = await breakGlassAccessAction({
      tenantId: "tenant-123",
      reason: "Ticket Support #9821 - Diagnostic urgent écriture TVA",
    });

    // ADR-0105 : l'accès est ouvert par la RPC hub_grant_break_glass, qui le garde en base et l'audite elle-même.
    expect(validRes.success).toBe(true);
    expect(validRes.data?.authorizedUntil).toBe("2026-12-28T12:00:00.000Z");
    expect(validRes.data?.grantId).toBe("grant-1");
    expect(mockRpc).toHaveBeenCalledWith("hub_grant_break_glass", {
      p_tenant_id: "tenant-123",
      p_reason: "Ticket Support #9821 - Diagnostic urgent écriture TVA",
      p_minutes: 60,
    });
  });

  it("6. [ADR-0105] breakGlassAccessAction refuse une durée hors bornes sans appeler la base", async () => {
    const { breakGlassAccessAction } = await import("@/app/admin/tenants/actions");
    const res = await breakGlassAccessAction({ tenantId: "tenant-123", reason: "Ticket Support #9821 diagnostic", minutes: 600 });
    expect(res.success).toBe(false);
    expect(res.error).toContain("15 et 240");
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("7. [ADR-0105] breakGlassAccessAction signale une migration absente", async () => {
    const { breakGlassAccessAction } = await import("@/app/admin/tenants/actions");
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    const res = await breakGlassAccessAction({ tenantId: "tenant-123", reason: "Ticket Support #9821 diagnostic" });
    expect(res.success).toBe(false);
    expect(res.error).toContain("20261228130000");
  });

  it("8. [ADR-0105] revokeBreakGlassAction ferme l'accès, et signale un accès déjà clos", async () => {
    const { revokeBreakGlassAction } = await import("@/app/admin/tenants/actions");
    mockRpc.mockResolvedValueOnce({ data: true, error: null });
    expect((await revokeBreakGlassAction({ tenantId: "tenant-123", grantId: "grant-1" })).success).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith("hub_revoke_break_glass", { p_grant_id: "grant-1" });
    mockRpc.mockResolvedValueOnce({ data: false, error: null });
    const again = await revokeBreakGlassAction({ tenantId: "tenant-123", grantId: "grant-1" });
    expect(again.success).toBe(false);
    expect(again.error).toContain("déjà clos");
  });

  it("9. [ADR-0106] la formule d'essai crée une entreprise à l'essai, avec une date de fin", async () => {
    const { createTenantAction } = await import("@/app/admin/tenants/actions");
    const form = new FormData();
    form.append("name", "Nouvelle SARL");
    form.append("planId", "plan-trial");
    expect((await createTenantAction(form)).success).toBe(true);
    const created = supabase.tables.tenants[1];
    expect(created.status).toBe("trial");
    expect(created.license_expires_at).toBeNull();
    expect(daysUntil(created.trial_ends_at)).toBeGreaterThan(0);
  });

  it("10. [ADR-0106] lever une suspension rend l'état d'avant : essai, expirée ou active", async () => {
    const { toggleTenantStatusAction } = await import("@/app/admin/tenants/actions");
    const reactivate = async (previousStatus: string | undefined, fields: Record<string, unknown>) => {
      Object.assign(tenant(), { status: "suspended", license_expires_at: null, trial_ends_at: null, ...fields });
      supabase.tables.hub_audit_logs = previousStatus
        ? [{ id: "log-1", tenant_id: "tenant-123", action: "tenant.suspend", created_at: inDays(-1), metadata: { previousStatus } }]
        : [];
      const res = await toggleTenantStatusAction({ tenantId: "tenant-123", status: "active" });
      expect(res.success).toBe(true);
      return { status: tenant().status, message: res.message ?? "" };
    };
    expect(await reactivate("trial", { trial_ends_at: inDays(5) })).toMatchObject({ status: "trial", message: expect.stringContaining("essai") });
    expect(await reactivate("expired", { license_expires_at: inDays(-60) })).toMatchObject({ status: "expired", message: expect.stringContaining("prolongez") });
    // Licence prolongée pendant la suspension : l'entreprise n'est plus expirée.
    expect((await reactivate("expired", { license_expires_at: inDays(30) })).status).toBe("active");
    // Suspension antérieure à la trace de l'état précédent.
    expect((await reactivate(undefined, { trial_ends_at: inDays(5) })).status).toBe("trial");
    expect((await reactivate(undefined, { license_expires_at: inDays(30) })).status).toBe("active");
  });

  it("11. [ADR-0106] refuse de suspendre une entreprise déjà suspendue, et de réactiver une entreprise en service", async () => {
    const { toggleTenantStatusAction } = await import("@/app/admin/tenants/actions");
    expect((await toggleTenantStatusAction({ tenantId: "tenant-123", status: "active" })).success).toBe(false);
    tenant().status = "suspended";
    expect((await toggleTenantStatusAction({ tenantId: "tenant-123", status: "suspended", reason: "Défaut de paiement" })).success).toBe(false);
    expect(supabase.writes).toHaveLength(0);
  });

  it("12. [ADR-0106] une formule payante convertit un essai en cliente, sans perdre l'échéance", async () => {
    const { updateTenantPlanAction } = await import("@/app/admin/tenants/actions");
    const end = inDays(6);
    Object.assign(tenant(), { status: "trial", plan_id: "plan-trial", license_expires_at: null, trial_ends_at: end });
    const res = await updateTenantPlanAction({ tenantId: "tenant-123", planId: "plan-pro" });
    expect(res.success).toBe(true);
    expect(res.message).toContain("n'est plus à l'essai");
    expect(tenant()).toMatchObject({ status: "active", plan_id: "plan-pro", license_expires_at: end });
  });

  it("13. [ADR-0106] une modification refusée en silence par la base n'est plus annoncée comme réussie", async () => {
    const { toggleTenantStatusAction, updateTenantNotesAction, updateTenantPlanAction } = await import("@/app/admin/tenants/actions");
    supabase.denied.add("tenants");
    const results = [
      await toggleTenantStatusAction({ tenantId: "tenant-123", status: "suspended", reason: "Défaut de paiement" }),
      await updateTenantPlanAction({ tenantId: "tenant-123", planId: "plan-pro" }),
      await updateTenantNotesAction({ tenantId: "tenant-123", notes: "Appeler lundi" }),
    ];
    for (const res of results) {
      expect(res.success).toBe(false);
      expect(res.error).toContain("Rien n'a été enregistré");
    }
    expect(mockLogHubAudit).not.toHaveBeenCalled();
  });

  it("14. [ADR-0106] la recherche d'entreprise cherche % et _ tels quels", async () => {
    const { searchTenantsAction } = await import("@/app/admin/tenants/actions");
    supabase.tables.tenants.push({ id: "tenant-200", name: "Remise 100% SARL" });
    expect((await searchTenantsAction("a")).data).toEqual([]);
    expect((await searchTenantsAction("alpha")).data?.map((t) => t.id)).toEqual(["tenant-123"]);
    expect((await searchTenantsAction("0%")).data?.map((t) => t.id)).toEqual(["tenant-200"]);
    expect((await searchTenantsAction("a_p")).data).toEqual([]);
    supabase.tables.tenants.push({ id: "tenant-201", name: "Électricité d'Owendo" });
    expect((await searchTenantsAction("electricite")).data?.map((t) => t.id)).toEqual(["tenant-201"]);
  });
});
