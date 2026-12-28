/**
 * ADR-0105 (lot B) — libération d'un poste depuis la vue 360 : motif obligatoire, RPC réservée au
 * super-administrateur, audit seulement si la suppression a eu lieu, message clair si la migration manque.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/dal", () => ({
  requireSuperadmin: vi.fn().mockResolvedValue({ user: { id: "super-1" }, profile: { role: "superadmin", isActive: true } }),
}));

const mockLogHubAudit = vi.fn().mockResolvedValue("audit-1");
vi.mock("@/lib/audit", () => ({ logHubAudit: (args: unknown) => mockLogHubAudit(args) }));

const mockRpc = vi.fn();
vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => ({ rpc: mockRpc })),
}));

describe("[ADR-0105] releaseDeviceAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("refuse sans motif, sans appeler la base", async () => {
    const { releaseDeviceAction } = await import("@/app/admin/tenants/actions");
    const res = await releaseDeviceAction({ tenantId: "t-1", deviceId: "dev-1", reason: " ok " });
    expect(res.success).toBe(false);
    expect(res.error).toContain("motif");
    expect(mockRpc).not.toHaveBeenCalled();
  });

  it("libère le poste par la RPC et trace l'audit", async () => {
    const { releaseDeviceAction } = await import("@/app/admin/tenants/actions");
    mockRpc.mockResolvedValueOnce({ data: true, error: null });
    const res = await releaseDeviceAction({ tenantId: "t-1", deviceId: "dev-1", reason: "Poste remplacé" });
    expect(res.success).toBe(true);
    expect(mockRpc).toHaveBeenCalledWith("hub_release_device", { p_tenant_id: "t-1", p_device_id: "dev-1" });
    expect(mockLogHubAudit).toHaveBeenCalledWith(
      expect.objectContaining({ action: "tenant.release_device", tenantId: "t-1", reason: "Poste remplacé", metadata: { deviceId: "dev-1" } }),
    );
  });

  it("poste déjà absent : refus clair, pas d'audit", async () => {
    const { releaseDeviceAction } = await import("@/app/admin/tenants/actions");
    mockRpc.mockResolvedValueOnce({ data: false, error: null });
    const res = await releaseDeviceAction({ tenantId: "t-1", deviceId: "dev-x", reason: "Poste remplacé" });
    expect(res.success).toBe(false);
    expect(res.error).toContain("plus enregistré");
    expect(mockLogHubAudit).not.toHaveBeenCalled();
  });

  it("migration absente : message explicite", async () => {
    const { releaseDeviceAction } = await import("@/app/admin/tenants/actions");
    mockRpc.mockResolvedValueOnce({ data: null, error: { code: "PGRST202", message: "Could not find the function" } });
    const res = await releaseDeviceAction({ tenantId: "t-1", deviceId: "dev-1", reason: "Poste remplacé" });
    expect(res.success).toBe(false);
    expect(res.error).toContain("20261228120000");
    expect(mockLogHubAudit).not.toHaveBeenCalled();
  });
});
