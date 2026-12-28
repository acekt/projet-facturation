import { describe, it, expect, vi, beforeEach } from "vitest";
import { createFakeSupabase } from "./helpers/fake-supabase";

// Mock next/cache
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

// Mock DAL
vi.mock("@/lib/auth/dal", () => ({
  requireSuperadmin: vi.fn().mockResolvedValue({
    user: { id: "super-admin-uuid", email: "admin@hub.com" },
    profile: { role: "superadmin", isActive: true },
    aal: { currentLevel: "aal2" },
  }),
}));

// Mock Audit
const mockLogHubAudit = vi.fn().mockResolvedValue("audit-log-uuid-99");
vi.mock("@/lib/audit", () => ({
  logHubAudit: (args: any) => mockLogHubAudit(args),
}));

// Faux Supabase en mémoire (ADR-0106)
let supabase = createFakeSupabase({});
const tenant = () => supabase.tables.tenants[0];

vi.mock("@/utils/supabase/server", () => ({
  createClient: vi.fn(async () => supabase.client),
}));

describe("H6 Sécurité & Audit Avancé, Gestion des Licences & Annonces Globales", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    supabase = createFakeSupabase({
      tenants: [{ id: "tenant-1", name: "Cabinet Test", license_expires_at: "2026-11-01T00:00:00.000Z", trial_ends_at: null, status: "active" }],
      announcements: [{ id: "announcement-1", title: "Maintenance", is_active: true }],
      alerts: [{ id: "alert-uuid-1", status: "open", resolved_at: null }],
      plans: [],
    });
  });

  describe("1. Gestion des Licences et Quotas SaaS", () => {
    it("extendLicenseAction rejette une prolongation sans motif valable", async () => {
      const { extendLicenseAction } = await import("@/lib/kpi/licenceActions");
      const res = await extendLicenseAction("tenant-1", 30, "ok"); // moins de 5 caractères
      expect(res.success).toBe(false);
      expect(res.error).toContain("au moins 5 caractères");
    });

    it("extendLicenseAction rejette un nombre de jours négatif ou nul", async () => {
      const { extendLicenseAction } = await import("@/lib/kpi/licenceActions");
      const res = await extendLicenseAction("tenant-1", 0, "Renouvellement annuel");
      expect(res.success).toBe(false);
      expect(res.error).toContain("Nombre de jours invalide");
    });

    it("extendLicenseAction prolonge avec succès et trace l'audit immuable", async () => {
      const { extendLicenseAction } = await import("@/lib/kpi/licenceActions");

      const res = await extendLicenseAction("tenant-1", 30, "Renouvellement accordé par direction");
      expect(res.success).toBe(true);

      // Vérifie l'insertion dans hub_audit_logs
      expect(mockLogHubAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "LICENSE_EXTEND",
          targetType: "tenant",
          targetId: "tenant-1",
          reason: "Renouvellement accordé par direction",
        })
      );
    });

    it("[ADR-0105] extendLicenseAction ne réactive pas une organisation suspendue à la main", async () => {
      const { extendLicenseAction } = await import("@/lib/kpi/licenceActions");
      Object.assign(tenant(), { license_expires_at: null, status: "suspended" });
      const res = await extendLicenseAction("tenant-1", 30, "Renouvellement accordé par direction");
      expect(res.success).toBe(true);
      const payload = supabase.writes[0].payload as Record<string, unknown>;
      expect(payload.license_expires_at).toBeTruthy();
      expect(payload).not.toHaveProperty("status");
      expect(mockLogHubAudit).toHaveBeenCalledWith(
        expect.objectContaining({ metadata: expect.objectContaining({ previousStatus: "suspended", reactivated: false }) })
      );
    });

    it("[ADR-0105] extendLicenseAction remet en service une organisation expirée", async () => {
      const { extendLicenseAction } = await import("@/lib/kpi/licenceActions");
      Object.assign(tenant(), { license_expires_at: "2026-01-01T00:00:00.000Z", status: "expired" });
      const res = await extendLicenseAction("tenant-1", 365, "Renouvellement annuel réglé");
      expect(res.success).toBe(true);
      expect(tenant().status).toBe("active");
    });

    it("[ADR-0106] extendLicenseAction ajoute les jours à la fin de l'essai, sans perdre les jours restants", async () => {
      const { extendLicenseAction } = await import("@/lib/kpi/licenceActions");
      const trialEnd = Date.now() + 10 * 86_400_000;
      Object.assign(tenant(), { license_expires_at: null, trial_ends_at: new Date(trialEnd).toISOString(), status: "trial" });
      expect((await extendLicenseAction("tenant-1", 30, "Essai prolongé à sa demande")).success).toBe(true);
      expect(new Date(tenant().license_expires_at).getTime()).toBe(trialEnd + 30 * 86_400_000);
      expect(tenant().status).toBe("trial");
    });

    it("[ADR-0106] extendLicenseAction signale une modification refusée par la base", async () => {
      const { extendLicenseAction } = await import("@/lib/kpi/licenceActions");
      supabase.denied.add("tenants");
      const res = await extendLicenseAction("tenant-1", 30, "Renouvellement annuel");
      expect(res.success).toBe(false);
      expect(res.error).toContain("n'a pas été prolongée");
      expect(mockLogHubAudit).not.toHaveBeenCalled();
    });

    it("[ADR-0105] extendLicenseAction refuse un nombre de jours non entier ou excessif", async () => {
      const { extendLicenseAction } = await import("@/lib/kpi/licenceActions");
      expect((await extendLicenseAction("tenant-1", 2.5, "Renouvellement annuel")).success).toBe(false);
      expect((await extendLicenseAction("tenant-1", 4000, "Renouvellement annuel")).success).toBe(false);
    });

    it("createPlanAction valide le code et le nom du plan", async () => {
      const { createPlanAction } = await import("@/lib/kpi/licenceActions");

      const formBad = new FormData();
      formBad.append("code", "a");
      formBad.append("name", "Plan Invalide");

      const resBad = await createPlanAction(formBad);
      expect(resBad.success).toBe(false);
      expect(resBad.error).toContain("Code de formule invalide");

      const formGood = new FormData();
      formGood.append("code", "starter_v2");
      formGood.append("name", "Starter V2 Pro");
      formGood.append("priceXaf", "25000");

      const resGood = await createPlanAction(formGood);
      expect(resGood.success).toBe(true);
      expect(mockLogHubAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "PLAN_CREATE",
          targetType: "system",
        })
      );
    });
  });

  describe("2. Annonces Broadcast et Résolution d'Alertes", () => {
    it("createAnnouncementAction valide les champs obligatoires", async () => {
      const { createAnnouncementAction } = await import("@/lib/kpi/announcementActions");

      const formBad = new FormData();
      formBad.append("title", "No");
      formBad.append("body", "Test");

      const resBad = await createAnnouncementAction(formBad);
      expect(resBad.success).toBe(false);
      expect(resBad.error).toContain("Titre requis");
    });

    it("createAnnouncementAction insère l'annonce et consigne l'audit", async () => {
      const { createAnnouncementAction } = await import("@/lib/kpi/announcementActions");

      const formGood = new FormData();
      formGood.append("title", "Maintenance Cloud programmée");
      formGood.append("body", "Le hub passera en lecture seule pendant 30 minutes ce vendredi.");
      formGood.append("level", "maintenance");

      const resGood = await createAnnouncementAction(formGood);
      expect(resGood.success).toBe(true);
      expect(mockLogHubAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "ANNOUNCEMENT_CREATE",
          targetType: "system",
          targetId: supabase.tables.announcements[1].id,
        })
      );
    });

    it("[ADR-0106] une annonce s'affiche jusqu'à la fin du jour choisi, à l'heure de Libreville ; une date passée est refusée", async () => {
      const { createAnnouncementAction } = await import("@/lib/kpi/announcementActions");
      const form = (endsAt: string) => {
        const f = new FormData();
        f.append("title", "Maintenance");
        f.append("body", "Arrêt prévu ce soir.");
        f.append("endsAt", endsAt);
        return f;
      };
      expect((await createAnnouncementAction(form("2099-03-10"))).success).toBe(true);
      expect(supabase.tables.announcements[1].ends_at).toBe("2099-03-10T22:59:59.000Z");
      const past = await createAnnouncementAction(form("2020-01-01"));
      expect(past.success).toBe(false);
      expect(past.error).toContain("déjà passée");
    });

    it("toggleAnnouncementAction active/désactive et journalise l'audit", async () => {
      const { toggleAnnouncementAction } = await import("@/lib/kpi/announcementActions");

      const res = await toggleAnnouncementAction("announcement-1", false);
      expect(res.success).toBe(true);
      expect(mockLogHubAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "ANNOUNCEMENT_DEACTIVATE",
          targetType: "system",
          targetId: "announcement-1",
        })
      );
    });

    it("resolveAlertAction clôture une alerte avec horodatage de résolution", async () => {
      const { resolveAlertAction } = await import("@/lib/kpi/announcementActions");

      const res = await resolveAlertAction("alert-uuid-1", "resolved");
      expect(res.success).toBe(true);
      expect(mockLogHubAudit).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "ALERT_RESOLVED",
          targetType: "system",
          targetId: "alert-uuid-1",
        })
      );
      expect(supabase.tables.alerts[0]).toMatchObject({ status: "resolved", resolved_at: expect.any(String) });
    });

    it("[ADR-0106] « Prendre en charge » ne rouvre pas une alerte déjà clôturée", async () => {
      const { resolveAlertAction } = await import("@/lib/kpi/announcementActions");
      Object.assign(supabase.tables.alerts[0], { status: "resolved", resolved_at: "2026-12-01T10:00:00.000Z" });
      const res = await resolveAlertAction("alert-uuid-1", "acknowledged");
      expect(res.success).toBe(false);
      expect(res.error).toContain("déjà clôturée");
      expect(supabase.tables.alerts[0].status).toBe("resolved");
    });

    it("[ADR-0106] une annonce supprimée entre-temps n'est pas annoncée comme modifiée", async () => {
      const { toggleAnnouncementAction } = await import("@/lib/kpi/announcementActions");
      const res = await toggleAnnouncementAction("announcement-inconnue", true);
      expect(res.success).toBe(false);
      expect(mockLogHubAudit).not.toHaveBeenCalled();
    });
  });
});
