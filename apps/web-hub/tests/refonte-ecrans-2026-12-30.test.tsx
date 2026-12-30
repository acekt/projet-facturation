// @vitest-environment jsdom
import React from "react";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { AlertItem } from "@/lib/kpi/alerts";
import type { AnnouncementItem } from "@/lib/kpi/announcementActions";
import type { SyncDeviceDetail, SyncRunDetail } from "@/lib/kpi/fleetQueries";
import { cleanHub, filterCard, installPointerSupport, renderHub, rowNames, toastText } from "./helpers/hub-page";

/** Écrans du Hub refondus (ADR-0109) : ce que l'on clique fait ce qui est écrit. */
/** Adresse de la page : `router.replace` la change vraiment, comme dans le navigateur. */
const address = vi.hoisted(() => {
  let params = new URLSearchParams();
  const readers = new Set<() => void>();
  return {
    read: () => params,
    go: (query: string) => {
      params = new URLSearchParams(query);
      readers.forEach((reader) => reader());
    },
    watch: (reader: () => void) => {
      readers.add(reader);
      return () => void readers.delete(reader);
    },
  };
});
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn((href: string) => address.go(href.split("?")[1] ?? "")), refresh: vi.fn(), prefetch: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => router,
  usePathname: () => "/admin",
  useSearchParams: () => React.useSyncExternalStore(address.watch, address.read, address.read),
}));
vi.mock("next/link", () => ({
  default: ({ href, children, ...props }: React.ComponentProps<"a">) => <a href={String(href)} {...props}>{children}</a>,
}));
vi.mock("@/app/admin/actions", () => ({ refreshHubAction: vi.fn(async () => {}) }));
const actions = vi.hoisted(() => {
  type Result = Promise<{ success: boolean; error?: string }>;
  const accepted = async () => ({ success: true });
  return {
    resolveAlertAction: vi.fn<(id: string, status: string) => Result>(accepted),
    createAnnouncementAction: vi.fn<(data: FormData) => Result>(accepted),
    toggleAnnouncementAction: vi.fn<(id: string, active: boolean) => Result>(accepted),
    createPlanAction: vi.fn<(data: FormData) => Result>(accepted),
  };
});
vi.mock("@/lib/kpi/announcementActions", () => ({
  resolveAlertAction: actions.resolveAlertAction,
  createAnnouncementAction: actions.createAnnouncementAction,
  toggleAnnouncementAction: actions.toggleAnnouncementAction,
}));
vi.mock("@/lib/kpi/licenceActions", () => ({ createPlanAction: actions.createPlanAction, extendLicenseAction: vi.fn() }));
const channel = vi.hoisted(() => ({}) as { insert: (row: unknown) => void; status: (status: string) => void });
vi.mock("@/utils/supabase/client", () => ({
  createClient: () => {
    const feed = {
      on: (_type: string, _filter: unknown, handler: (payload: { new: unknown }) => void) => {
        channel.insert = (row) => handler({ new: row });
        return feed;
      },
      subscribe: (handler: (status: string) => void) => {
        channel.status = handler;
        return feed;
      },
    };
    return { channel: () => feed, removeChannel: vi.fn() };
  },
}));

const NOW = Date.parse("2026-12-30T12:00:00.000Z");
const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

const alert = (id: string, extra: Partial<AlertItem> = {}): AlertItem => ({
  id, title: "Erreurs de synchronisation", message: "6 erreurs de synchronisation en 24 heures.", severity: "critical", status: "open", metric: "sync_errors_count", measure: 6,
  tenantId: `t-${id}`, tenantName: `Garage ${id}`, createdAt: ago(60), resolvedAt: null, ...extra,
});
const announcement = (id: string, extra: Partial<AnnouncementItem> = {}): AnnouncementItem => ({
  id, title: `Annonce ${id}`, body: "Le texte.", level: "info", targetTenantId: null, targetTenantName: null, isActive: true, state: "live", startsAt: ago(1440), endsAt: null, createdAt: ago(1440), ...extra,
}) as AnnouncementItem;
const device = (id: string, extra: Partial<SyncDeviceDetail> = {}): SyncDeviceDetail => ({
  deviceId: id, tenantId: `t-${id}`, tenantName: `Entreprise ${id}`, deviceName: `Caisse ${id}`, os: "Windows 11", appVersion: "1.1.0", firstSeenAt: ago(90_000), lastSeenAt: ago(5), lastSyncAt: ago(5),
  lastStatus: "success", stalenessCategory: "active_24h", daysSinceLastSeen: 0, ...extra,
});
const run = (id: string, extra: Partial<SyncRunDetail> = {}): SyncRunDetail => ({
  id, tenantId: "t-a", tenantName: "Entreprise a", deviceId: "a", startedAt: ago(5), completedAt: ago(5), durationMs: 900, pushed: 3, pulled: 1, deleted: 0, skipped: 0, errorCount: 0, errors: [], appVersion: "1.1.0", os: "Windows 11", createdAt: ago(5), ...extra,
});

beforeAll(async () => {
  installPointerSupport();
  // Premier chargement des écrans : long sur une petite machine, il ne doit pas compter dans le temps d'un parcours.
  await import("@/components/admin/announcements-alerts-view");
  await import("@/components/admin/sync-fleet-view");
  await import("@/components/admin/licences-management-view");
}, 120_000);
beforeEach(() => {
  address.go("");
  vi.clearAllMocks();
});
afterEach(cleanHub);

describe("Alertes et annonces", () => {
  const page = async (alerts: AlertItem[], announcements: AnnouncementItem[] = []) => {
    const { AnnouncementsAlertsView } = await import("@/components/admin/announcements-alerts-view");
    const open = alerts.filter((a) => a.status === "open");
    renderHub(
      <AnnouncementsAlertsView
        initialData={{
          summary: { activeAnnouncements: announcements.filter((a) => a.state === "live").length, openAlerts: open.length, criticalAlerts: open.filter((a) => a.severity === "critical").length, totalAlerts: alerts.length },
          alerts,
          announcements,
          tenants: [{ id: "t-1", name: "Garage Démo" }],
        }}
      />,
    );
  };

  it("montre d'abord ce que personne n'a pris en charge, et le dit en une phrase", async () => {
    await page([alert("A"), alert("B", { severity: "info" }), alert("C", { status: "acknowledged" }), alert("D", { status: "resolved", resolvedAt: ago(10) })]);
    expect(screen.getByText("2 alertes à traiter, dont 1 critique. Aucune annonce en ligne.")).toBeTruthy();
    expect(filterCard("État des alertes", "À traiter")).toMatchObject({ count: 2, isActive: true });
    expect(screen.queryByText("Garage C")).toBeNull();
    expect(screen.getByText("Garage A").closest("a")?.getAttribute("href")).toBe("/admin/tenants/t-A");
  });

  it("prendre en charge puis clôturer envoient la bonne demande, une alerte clôturée n'a plus de bouton", async () => {
    const user = userEvent.setup();
    await page([alert("A"), alert("D", { status: "resolved", resolvedAt: ago(10) })]);
    await user.click(screen.getByRole("button", { name: "Prendre en charge" }));
    expect(actions.resolveAlertAction).toHaveBeenLastCalledWith("A", "acknowledged");
    expect(toastText()).toContain("Alerte prise en charge");
    await user.click(screen.getByRole("button", { name: "Clôturer" }));
    expect(actions.resolveAlertAction).toHaveBeenLastCalledWith("A", "resolved");
    expect(router.refresh).toHaveBeenCalledTimes(2);
    await user.click(filterCard("État des alertes", "Clôturées").button);
    expect(screen.getByText("Garage D")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Clôturer" })).toBeNull();
  });

  it("un refus du serveur est expliqué et la liste reste en place", async () => {
    const user = userEvent.setup();
    actions.resolveAlertAction.mockResolvedValueOnce({ success: false, error: "Alerte introuvable." });
    await page([alert("A")]);
    await user.click(screen.getByRole("button", { name: "Clôturer" }));
    expect(toastText()).toContain("Alerte introuvable.");
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it("filtre par gravité et propose d'effacer les filtres quand rien ne correspond", async () => {
    const user = userEvent.setup();
    await page([alert("A"), alert("B", { severity: "info" })]);
    await user.click(screen.getByRole("combobox", { name: "Gravité" }));
    await user.click(await screen.findByRole("option", { name: "Avertissements" }));
    expect(screen.getByText("Aucune alerte ne correspond")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Effacer les filtres" }));
    expect(screen.getByText("Garage A")).toBeTruthy();
  });

  it("diffuse une annonce avec ses destinataires, son niveau et un aperçu fidèle à la saisie", async () => {
    const user = userEvent.setup();
    address.go("new=1");
    await page([]);
    const panel = await screen.findByRole("dialog", { name: "Diffuser une annonce" });
    await user.type(within(panel).getByLabelText(/Titre/), "Maintenance samedi");
    await user.type(within(panel).getByLabelText(/Message/), "Coupure de 22 h à 23 h.");
    const preview = within(panel).getByRole("complementary", { name: "Aperçu de l'annonce" });
    expect(preview.textContent).toBe("Maintenance samediCoupure de 22 h à 23 h.");
    expect(within(panel).getByRole("button", { name: "Diffuser à toutes les entreprises" })).toBeTruthy();
    await user.click(within(panel).getByRole("combobox", { name: "Destinataires" }));
    await user.click(await screen.findByRole("option", { name: "Garage Démo" }));
    await user.click(within(panel).getByRole("button", { name: "Diffuser à cette entreprise" }));
    await waitFor(() => expect(actions.createAnnouncementAction).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(actions.createAnnouncementAction.mock.calls[0][0])).toEqual({ title: "Maintenance samedi", body: "Coupure de 22 h à 23 h.", targetTenantId: "t-1", level: "info", endsAt: "" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(toastText()).toContain("Annonce diffusée");
  });

  it("une annonce terminée ne peut plus être remise en ligne ; « Programmées » ne s'affiche que s'il y en a", async () => {
    const user = userEvent.setup();
    address.go("tab=announcements");
    await page([], [announcement("1"), announcement("2", { state: "paused", isActive: false }), announcement("3", { state: "ended" })]);
    expect(screen.getByRole("button", { name: "Retirer l'annonce « Annonce 1 »" })).toBeTruthy();
    expect(screen.queryByText("Programmées")).toBeNull();
    expect(screen.queryByRole("button", { name: /Annonce 3/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Remettre en ligne l'annonce « Annonce 2 »" }));
    expect(actions.toggleAnnouncementAction).toHaveBeenCalledWith("2", true);
  });
});

describe("Postes et synchronisation", () => {
  const summary = { totalDevices: 3, activeLast24h: 2, active1to7d: 0, stale7d: 1, errorDevices: 1, avgDurationMs: 900, p95DurationMs: 1500, runsLast24h: 40, errorsLast24h: 2, totalPushedLast24h: 120, totalPulledLast24h: 30, successRate24h: 95 };
  const page = async (extra: { recentRuns?: SyncRunDetail[]; recentErrors?: SyncRunDetail[] } = {}) => {
    const { SyncFleetView } = await import("@/components/admin/sync-fleet-view");
    renderHub(
      <SyncFleetView
        now={NOW}
        initialData={{
          summary,
          devices: [device("a"), device("b", { lastStatus: "error", tenantName: "Zanzibar" }), device("c", { stalenessCategory: "stale_gt_7d", lastSeenAt: ago(20 * 1440), deviceName: null, tenantName: "Atelier" })],
          recentRuns: extra.recentRuns ?? [run("r1")],
          recentErrors: extra.recentErrors ?? [],
        }}
      />,
    );
  };

  it("chaque ligne mène aux postes de son entreprise, sans autre bouton", async () => {
    await page();
    expect(screen.getByText("2 postes sur 3 vus en 24 heures. 1 sans nouvelle depuis plus de 7 jours.")).toBeTruthy();
    const link = document.querySelector('[data-slot="row-open"]')!;
    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("/admin/tenants/t-a?tab=fleet");
    expect(screen.getAllByText("Il y a 5 min").length).toBeGreaterThan(0);
  });

  it("filtre, recherche et tri portent sur la même liste", async () => {
    const user = userEvent.setup();
    address.go("status=error");
    await page();
    expect(rowNames()).toEqual(["Caisse b"]);
    await user.click(filterCard("Dernier signal des postes", "Tous").button);
    await user.type(screen.getByRole("searchbox"), "atelier");
    expect(rowNames()).toEqual(["Poste c"]);
    await user.clear(screen.getByRole("searchbox"));
    await user.click(screen.getByRole("combobox", { name: "Trier la liste" }));
    await user.click(await screen.findByRole("option", { name: "Entreprise (A-Z)" }));
    expect(rowNames()).toEqual(["Poste c", "Caisse a", "Caisse b"]);
  });

  it("une synchronisation reçue en direct s'ajoute en tête ; un direct coupé est annoncé", async () => {
    const user = userEvent.setup();
    address.go("tab=runs");
    await page();
    await act(async () => channel.status("SUBSCRIBED"));
    expect(screen.getByRole("status").textContent).toContain("En direct");
    await act(async () => channel.insert({ id: "r2", tenant_id: "t-b", device_id: "b", created_at: ago(1), error_count: 2, errors: ["Réseau coupé"], pushed: 0 }));
    expect(rowNames()).toEqual(["Zanzibar", "Entreprise a"]);
    await user.click(screen.getByRole("button", { name: "Zanzibar" }));
    const panel = await screen.findByRole("dialog", { name: "2 erreurs de synchronisation" });
    expect(within(panel).getByText("Réseau coupé")).toBeTruthy();
    expect(within(panel).getByText("Le poste ne transmet que le premier message.")).toBeTruthy();
    await user.click(within(panel).getAllByRole("button", { name: "Fermer" })[0]);
    await act(async () => channel.status("CHANNEL_ERROR"));
    expect(screen.getByRole("status").textContent).toContain("indisponible");
  });
});

describe("Formules et licences", () => {
  it("le code suit le nom jusqu'à ce qu'on le corrige à la main", async () => {
    const user = userEvent.setup();
    const { CreatePlanPanel } = await import("@/components/admin/licences/create-plan-panel");
    renderHub(<CreatePlanPanel open onOpenChange={() => {}} />);
    const panel = await screen.findByRole("dialog", { name: "Créer une formule" });
    const code = within(panel).getByLabelText(/^Code/) as HTMLInputElement;
    await user.type(within(panel).getByLabelText(/^Nom/), "Équipe Pro");
    expect(code.value).toBe("equipe-pro");
    await user.clear(code);
    await user.type(code, "pro2");
    await user.type(within(panel).getByLabelText(/^Nom/), " 2");
    expect(code.value).toBe("pro2");
    await user.click(within(panel).getByRole("button", { name: "Créer la formule" }));
    await waitFor(() => expect(actions.createPlanAction).toHaveBeenCalledTimes(1));
    expect(Object.fromEntries(actions.createPlanAction.mock.calls[0][0])).toMatchObject({ name: "Équipe Pro 2", code: "pro2", billingPeriod: "monthly", priceXaf: "25000", maxUsers: "5", maxDevices: "3" });
    expect(toastText()).toContain("Formule « Équipe Pro 2 » créée");
  });

  it("ce qui manque s'écrit sous chaque champ et s'efface dès que c'est corrigé", async () => {
    const user = userEvent.setup();
    const { CreatePlanPanel } = await import("@/components/admin/licences/create-plan-panel");
    renderHub(<CreatePlanPanel open onOpenChange={() => {}} />);
    const panel = await screen.findByRole("dialog", { name: "Créer une formule" });
    const field = (label: RegExp) => within(panel).getByLabelText(label) as HTMLInputElement;
    const problems = () => within(panel).queryAllByRole("alert").map((el) => el.textContent);
    await user.clear(field(/^Utilisateurs/));
    await user.type(field(/^Utilisateurs/), "0");
    await user.click(within(panel).getByRole("button", { name: "Créer la formule" }));
    expect(problems()).toEqual(["Ce champ est à remplir.", "Ce champ est à remplir.", "1 au moins."]);
    await waitFor(() => expect(document.activeElement).toBe(field(/^Nom/)));
    expect(field(/^Nom/).getAttribute("aria-invalid")).toBe("true");
    await user.type(field(/^Nom/), "Or");
    await waitFor(() => expect(problems()).toEqual(["3 caractères au moins.", "3 caractères au moins.", "1 au moins."]));
    // Le code suit le nom : le remplir corrige les deux.
    await user.type(field(/^Nom/), " fin");
    await waitFor(() => expect(problems()).toEqual(["1 au moins."]));
    expect(actions.createPlanAction).not.toHaveBeenCalled();
    await user.type(field(/^Utilisateurs/), "{Backspace}8");
    await waitFor(() => expect(problems()).toEqual([]));
    await user.click(within(panel).getByRole("button", { name: "Créer la formule" }));
    await waitFor(() => expect(actions.createPlanAction).toHaveBeenCalledTimes(1));
  });

  it("les échéances passées se filtrent, « Prolonger » ouvre le tiroir de cette entreprise", async () => {
    const user = userEvent.setup();
    const { LicencesManagementView } = await import("@/components/admin/licences-management-view");
    const licence = (id: string, daysRemaining: number) => ({ tenantId: id, tenantName: `Entreprise ${id}`, planName: "Pro", state: daysRemaining < 0 ? ("grace" as const) : ("active" as const), licenseExpiresAt: "2026-12-28T10:00:00.000Z", daysRemaining });
    renderHub(
      <LicencesManagementView
        initialData={{
          summary: { totalPlans: 1, activeSubscribers: 2, expiringCount: 3, mrrTotalXaf: 70_000 },
          plans: [{ id: "p", code: "pro", name: "Pro", description: null, priceXaf: 35_000, billingPeriod: "monthly", maxUsers: 10, maxDevices: null, features: {}, isActive: false, subscribersCount: 2, monthlyRevenueXaf: 70_000 }],
          expiringLicenses: [licence("a", -2), licence("b", 4), licence("c", 25)],
        }}
      />,
    );
    expect(screen.getByText("Postes sans limite")).toBeTruthy();
    expect(screen.getByText("Retirée")).toBeTruthy();
    expect(["Échéance passée", "Dans les 7 jours", "Plus tard dans le mois"].map((label) => filterCard("Échéance des licences", label).count)).toEqual([1, 1, 1]);
    await user.click(filterCard("Échéance des licences", "Échéance passée").button);
    expect(rowNames()).toEqual(["Entreprise a"]);
    await user.click(screen.getByRole("button", { name: "Prolonger la licence d'Entreprise a" }));
    expect((await screen.findByRole("dialog")).textContent).toContain("Entreprise a");
  });
});

describe("Adoption et journal", () => {
  it("le détail d'un score dit d'où viennent les points", async () => {
    const user = userEvent.setup();
    const { HealthScore } = await import("@/components/admin/adoption/health-score");
    renderHub(
      <HealthScore
        tenant={{
          tenantId: "t", tenantName: "Garage Démo", state: "active", planName: "Pro", createdAt: ago(90 * 1440), devicesCount: 1, lastSeenAt: ago(3 * 1440), daysSinceLastSeen: 3, invoicesCount: 4, invoicesLast30d: 2,
          totalInvoicedXaf: 100, totalPaidXaf: 40, recoveryRate: 40, syncRunsCount: 0, syncSuccessRate: null,
          health: { activityScore: 15, volumeScore: 15, syncQualityScore: 5, recoveryScore: 0, totalScore: 35, category: "churn_risk", isGracePeriod: false },
        }}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Score de Garage Démo : 35 sur 100. Voir le détail" }));
    const bubble = await screen.findByRole("dialog", { name: "Détail du score de Garage Démo" });
    expect(within(bubble).getByText("Dernier signal il y a 3 jours")).toBeTruthy();
    expect(within(bubble).getByText("2 factures en 30 jours")).toBeTruthy();
    expect(within(bubble).getByText("Aucune en 30 jours")).toBeTruthy();
    expect(within(bubble).getByText("40 % du facturé est réglé")).toBeTruthy();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("le journal s'ouvre filtré sur les accès support et montre tout ce qui a été enregistré", async () => {
    const user = userEvent.setup();
    address.go("filter=support");
    const { SecurityAuditView } = await import("@/components/admin/security-audit-view");
    const log = (id: string, action: string, extra: Record<string, unknown> = {}) => ({
      id, createdAt: ago(30), actorId: "u", actorEmail: "admin@example.invalid", action, targetType: "tenant", targetId: "t", tenantId: "t", tenantName: "Garage Démo", reason: "Demande du client", metadata: {}, ipAddress: "127.0.0.1", userAgent: null, ...extra,
    });
    renderHub(
      <SecurityAuditView
        initialData={{
          summary: { totalLogs: 1500, breakGlassCount: 1, suspensionsCount: 1, planUpdatesCount: 0, licenseExtensionsCount: 0, uniqueActorsCount: 1 },
          logs: [log("1", "TENANT_BREAK_GLASS_ACCESS", { metadata: { minutes: 30, mode: "READ_ONLY_SUPPORT" } }), log("2", "TENANT_SUSPEND")],
        }}
      />,
    );
    expect(rowNames()).toEqual(["Accès support ouvert"]);
    expect(screen.getByText(/portent sur les 2 actions les plus récentes/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Accès support ouvert" }));
    const panel = await screen.findByRole("dialog", { name: "Accès support ouvert" });
    expect(within(panel).getByText("Lecture seule")).toBeTruthy();
    expect(within(panel).getByText("TENANT_BREAK_GLASS_ACCESS")).toBeTruthy();
    expect(within(panel).getByRole("link", { name: "Ouvrir l'entreprise" }).getAttribute("href")).toBe("/admin/tenants/t");
  });
});

describe("Chiffres gardés à jour", () => {
  let visibility: "visible" | "hidden" = "visible";
  const Page = ({ useFreshData }: { useFreshData: () => void }) => {
    useFreshData();
    return null;
  };
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW });
    visibility = "visible";
    vi.spyOn(document, "visibilityState", "get").mockImplementation(() => visibility);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });
  const start = async (reachable: boolean) => {
    vi.stubGlobal("fetch", vi.fn(async () => { if (!reachable) throw new Error("hors ligne"); return { ok: true }; }));
    const { useFreshData } = await import("@/lib/use-fresh-data");
    renderHub(<Page useFreshData={useFreshData} />);
  };
  const pass = (minutes: number) => act(async () => { await vi.advanceTimersByTimeAsync(minutes * 60_000); });

  it("la page est relue toutes les cinq minutes, pas avant", async () => {
    await start(true);
    await pass(4);
    expect(router.refresh).not.toHaveBeenCalled();
    await pass(1.5);
    expect(router.refresh).toHaveBeenCalledTimes(1);
    await pass(5);
    expect(router.refresh).toHaveBeenCalledTimes(2);
  });

  it("jamais pendant une saisie, dans un onglet caché ou quand le Hub ne répond pas", async () => {
    await start(true);
    const panel = document.body.appendChild(document.createElement("div"));
    panel.setAttribute("role", "dialog");
    await pass(10);
    expect(router.refresh).not.toHaveBeenCalled();
    panel.remove();
    visibility = "hidden";
    await pass(10);
    expect(router.refresh).not.toHaveBeenCalled();
    cleanHub();
    visibility = "visible";
    await start(false);
    await pass(10);
    expect(router.refresh).not.toHaveBeenCalled();
  });
});
