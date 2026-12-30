import { describe, expect, it } from "vitest";
import { ofName } from "@workspace/ui/lib/french";
import { attentionOf, attentionSentence } from "@/lib/attention";
import { auditLook } from "@/lib/audit-look";
import { formatLongDate, formatWeekdayNumber } from "@/lib/format";
import type { LicenceState, TenantState } from "@/lib/kpi/rules";
import { auditDetailRows } from "@/lib/labels";
import { HUB_SECTIONS, isActiveSection, isPhotoPage, sectionOf } from "@/lib/navigation";
import { payingTenants, planShares, renewalSentence, renewalsOf } from "@/lib/overview";
import { planCodeFrom } from "@/lib/plan-code";
import { documentState, supportDetail, supportRow } from "@/lib/support-documents";
import { matchesDeviceFilter, mergeRuns, runErrorText, toLiveRun } from "@/lib/sync-runs";
import { countedUsers, deviceName, deviceSystem, exceededQuotas, quotaLevel, quotaRoom, quotaUsage, tenantHeadline } from "@/lib/tenant-file";

/** Textes et comptes des pages du Hub refondues (ADR-0109). */

const licence = (state: TenantState, daysLeft: number | null, deadline: string | null = "2027-01-15T10:00:00.000Z"): LicenceState => ({ state, deadline: daysLeft === null ? null : deadline, daysLeft });
const tenant = (id: string, state: TenantState, daysLeft: number | null, extra: Record<string, unknown> = {}) => ({
  id, name: `Entreprise ${id}`, status: state === "trial" ? ("trial" as const) : ("active" as const), licence: licence(state, daysLeft), usersCount: 1, devicesCount: 1, maxUsers: 5, maxDevices: 3, ...extra,
});
const alert = (tenantId: string, metric: string, message = "Message.") => ({ tenantId, metric, title: "Alerte", message });

describe("À traiter aujourd'hui", () => {
  it("une ligne par entreprise, la plus urgente d'abord", () => {
    const attention = attentionOf(
      [tenant("quota", "active", 200, { devicesCount: 3 }), tenant("grâce", "grace", -2), tenant("bloquée", "expired", -9), tenant("tranquille", "active", 200), tenant("essai", "trial", 5)],
      [alert("grâce", "sync_errors_count", "6 erreurs de synchronisation en 24 heures.")],
    );
    expect(attention.items.map((i) => [i.tenantId, i.kind])).toEqual([["bloquée", "blocked"], ["grâce", "grace"], ["essai", "trial"], ["quota", "quota"]]);
    expect(attention.items[1].others).toEqual(["6 erreurs de synchronisation en 24 heures"]);
    expect(attention.items[3].reason).toBe("3 postes sur 3");
    expect(attention.fine).toBe(1);
  });

  it("une entreprise suspendue n'attend rien ; une entreprise arrêtée depuis longtemps non plus", () => {
    const attention = attentionOf([tenant("a", "suspended", 40), tenant("b", "expired", -200)], []);
    expect(attention.items).toEqual([]);
    expect(attention.fine).toBe(0);
  });

  it("le dernier jour s'écrit en clair, jamais « Reste 0 jour »", () => {
    const [first, second] = attentionOf([tenant("licence", "active", 0), tenant("essai", "trial", 0)], []).items;
    expect([first.status, second.status]).toEqual(["Aujourd'hui", "Dernier jour"]);
  });

  it("un seul poste sur un autorisé n'est pas un quota atteint", () => {
    expect(attentionOf([tenant("a", "active", 200, { maxDevices: 1 })], []).items).toEqual([]);
  });

  it("la phrase d'accueil accorde les nombres et ne compte pas les entreprises arrêtées", () => {
    const say = (waiting: number, fine: number, total: number) => attentionSentence({ items: Array.from({ length: waiting }, () => ({}) as never), fine, total });
    expect(say(0, 0, 0).main).toBe("Aucune entreprise inscrite pour le moment.");
    expect(say(0, 12, 12)).toEqual({ lead: "", main: "Aucune entreprise n'a besoin de vous aujourd'hui.", rest: "Les 12 entreprises en service travaillent normalement." });
    expect(say(1, 1, 2)).toEqual({ lead: "Une entreprise", main: "a besoin de vous.", rest: "L'autre travaille normalement." });
    expect(say(5, 37, 42).lead).toBe("Cinq entreprises");
    expect(say(5, 37, 42).rest).toBe("Les 37 autres travaillent normalement.");
    expect(say(5, 30, 42).rest).toBe("Les 30 autres en service travaillent normalement.");
  });
});

describe("Formules et échéances du centre de contrôle", () => {
  const client = (planId: string | null, planName: string | null, priceXaf: number, state: TenantState = "active", billingPeriod = "monthly") => ({
    status: state === "trial" ? ("trial" as const) : ("active" as const), licence: licence(state, 90), planId, planName, priceXaf, billingPeriod,
  });

  it("payantes par prix, puis gratuites, puis sans formule ; l'annuel compte pour un douzième", () => {
    const shares = planShares([client(null, null, 0), client("essai", "Essai", 0, "trial"), client("pro", "Pro", 35_000), client("pro", "Pro", 35_000), client("an", "Annuelle", 120_000, "active", "annual"), client("pro", "Pro", 35_000, "suspended")]);
    expect(shares.map((s) => [s.name, s.tenants, s.monthlyXaf])).toEqual([["Annuelle", 1, 10_000], ["Pro", 2, 70_000], ["Essai", 1, 0], ["Sans formule", 1, 0]]);
    expect(new Set(shares.map((s) => s.tone)).size).toBe(4);
  });

  it("un essai et une entreprise expirée ne paient pas d'abonnement", () => {
    expect(payingTenants([client("pro", "Pro", 35_000), client("pro", "Pro", 35_000, "trial"), client("pro", "Pro", 35_000, "expired"), client("essai", "Essai", 0)])).toBe(1);
  });

  it("les échéances sont rangées de la plus pressante à la plus lointaine", () => {
    const list = renewalsOf([
      { id: "1", name: "Z", licence: licence("active", 20) }, { id: "2", name: "B", licence: licence("expired", -12) }, { id: "3", name: "A", licence: licence("active", 3) }, { id: "4", name: "C", licence: licence("active", 31) }, { id: "5", name: "D", licence: licence("active", null) },
    ]);
    expect(list.map((r) => r.id)).toEqual(["2", "3", "1"]);
    expect(renewalSentence(list)).toBe("1 échue, la prochaine dans 3 jours");
    expect(renewalSentence(list.slice(1))).toBe("La prochaine dans 3 jours");
    expect(renewalSentence([])).toBe("Rien à préparer");
  });
});

describe("Fiche d'une entreprise", () => {
  it("quotas : place restante, quota atteint, dépassé, sans limite", () => {
    expect([quotaLevel(2, 5), quotaLevel(5, 5), quotaLevel(6, 5), quotaLevel(99, null)]).toEqual(["free", "full", "over", "free"]);
    expect([quotaRoom(3, 5), quotaRoom(4, 5), quotaRoom(5, 5), quotaRoom(6, 5), quotaRoom(6, null)]).toEqual(["Encore 2 places", "Encore 1 place", "Quota atteint", "1 de trop", "Sans limite"]);
    expect(quotaUsage(3, 5)).toBe("3 sur 5");
    expect(quotaUsage(3, undefined)).toBe("3, sans limite");
  });

  it("un changement de formule annonce les quotas qu'il dépasserait", () => {
    expect(exceededQuotas({ maxUsers: 3, maxDevices: 2 }, 6, 2)).toEqual(["6 utilisateurs actifs pour 3 autorisés"]);
    expect(exceededQuotas({ maxUsers: null, maxDevices: null }, 60, 20)).toEqual([]);
  });

  it("le quota ne compte ni les comptes désactivés ni le super-administrateur", () => {
    expect(countedUsers([{ isActive: true, role: "admin" }, { isActive: false, role: "user" }, { isActive: true, role: "superadmin" }])).toHaveLength(1);
  });

  it("un poste sans nom garde un repère lisible", () => {
    expect(deviceName({ deviceName: null, deviceId: "abcdef12-3456" })).toBe("Poste abcdef12");
    expect(deviceSystem({ os: "Windows 11", appVersion: "1.1.0" })).toBe("Windows 11, version 1.1.0");
    expect(deviceSystem({ os: null, appVersion: null })).toBe("Système non communiqué");
  });

  it("la situation tient en une phrase, selon l'état de la licence", () => {
    const say = (state: TenantState, daysLeft: number | null, status = "active", plan: { name: string } | null = { name: "Pro" }) =>
      tenantHeadline({ tenant: { licence: licence(state, daysLeft), status, suspendedAt: "2026-12-20T09:00:00.000Z" }, plan } as never);
    expect(say("active", 16)).toBe("Formule Pro, licence valable jusqu'au 15 janvier 2027.");
    expect(say("active", null, "active", null)).toBe("Sans formule, licence sans échéance.");
    expect(say("trial", 16, "trial")).toBe("À l'essai jusqu'au 15 janvier 2027.");
    expect(say("grace", -2)).toContain("passent en consultation seule après 7 jours");
    expect(say("expired", -20, "trial")).toBe("Essai terminé le 15 janvier 2027 : ses postes sont en consultation seule.");
    expect(say("suspended", 16)).toBe("Suspendue le 20 décembre 2026 : ses postes sont en consultation seule.");
  });
});

describe("Documents lus pendant un accès support", () => {
  const today = "2026-12-30";

  it("le retard et l'expiration sont calculés depuis la date, comme sur le poste", () => {
    expect(documentState("invoices", { status: "UNPAID", due_date: "2026-12-29" }, today)).toEqual({ key: "overdue", label: "En retard" });
    expect(documentState("invoices", { status: "PARTIALLY_PAID", due_date: "2026-12-29" }, today).label).toBe("Partielle, en retard");
    expect(documentState("invoices", { status: "UNPAID", due_date: today }, today).key).toBe("unpaid");
    expect(documentState("invoices", { status: "PAID", due_date: "2026-01-01" }, today).key).toBe("paid");
    expect(documentState("quotes", { status: "ENVOYE", valid_until: "2026-12-01" }, today)).toEqual({ key: "expired", label: "Expiré" });
    expect(documentState("clients", { status: "INACTIVE" }, today)).toEqual({ key: "inactive", label: "Inactif" });
  });

  it("une ligne sans numéro ni client reste compréhensible", () => {
    expect(supportRow("invoices", { id: 1, status: "DRAFT", total: 118000, date: "2026-12-30" }, today)).toMatchObject({ id: "1", name: "Client non précisé", detail: "Sans numéro", day: "30/12/2026", state: { key: "draft" } });
    expect(supportRow("clients", { id: 2, status: "ACTIVE" }, today)).toMatchObject({ name: "Client sans nom", detail: "Aucune coordonnée", amount: "" });
  });

  it("la remise n'apparaît que si elle existe, les règlements que pour une facture", () => {
    const base = { number: "FAC-1", status: "PAID", date: "2026-12-01", items: [{ description: "Pose", quantity: 2, unit_price: 5000, total: 10000 }], subtotal: 10000, tps_amount: 950, css_amount: 100, total: 11050 };
    const invoice = supportDetail("invoices", { ...base, discount: 0, payments: [{ date: "2026-12-02", method: "airtel", reference: "A1", amount: 11050 }] }, today);
    expect(invoice.title).toBe("Facture FAC-1");
    expect(invoice.document?.totals.map(([label]) => label)).toEqual(["Sous-total", "Taxes (CSS, TPS, TVA)"]);
    expect(invoice.document?.payments?.[0].label).toBe("02/12/2026, Airtel Money (réf. A1)");
    const quote = supportDetail("quotes", { ...base, discount: 500, valid_until: "2027-01-10" }, today);
    expect(quote.document?.totals.map(([label]) => label)).toContain("Remise");
    expect(quote.document?.payments).toBeUndefined();
    expect(quote.facts.map(([label]) => label)).toContain("Valable jusqu'au");
  });
});

describe("Postes et synchronisations", () => {
  const run = (id: string, createdAt: string, errorCount = 0) => toLiveRun({ id, tenant_id: "t", device_id: "d", created_at: createdAt, error_count: errorCount, errors: errorCount ? ["Réseau coupé"] : null }, "Garage Démo");

  it("une synchronisation reçue en direct n'est pas comptée deux fois après un rafraîchissement", () => {
    const merged = mergeRuns([run("b", "2026-12-30T10:05:00Z")], [run("a", "2026-12-30T10:00:00Z"), run("b", "2026-12-30T10:05:00Z")]);
    expect(merged.map((r) => r.id)).toEqual(["b", "a"]);
  });

  it("l'historique affiché s'arrête à cent lignes", () => {
    expect(mergeRuns([], Array.from({ length: 130 }, (_, i) => run(String(i), `2026-12-30T10:00:${String(i % 60).padStart(2, "0")}Z`)))).toHaveLength(100);
  });

  it("une ligne reçue en direct tolère les valeurs absentes", () => {
    expect(toLiveRun({ id: "x", tenant_id: "t", device_id: "d", created_at: "2026-12-30T10:00:00Z" }, "Garage")).toMatchObject({ pushed: 0, durationMs: 0, errors: [], os: null, tenantName: "Garage" });
  });

  it("le message d'une ancienne version du poste, envoyé sous forme d'objet, reste lisible", () => {
    expect(runErrorText("Réseau coupé")).toBe("Réseau coupé");
    expect(runErrorText({ message: "Quota atteint" })).toBe("Quota atteint");
    expect(runErrorText({ code: 42 })).toBe('{"code":42}');
  });

  it("un poste en erreur se retrouve aussi dans son ancienneté", () => {
    const device = { lastStatus: "error", stalenessCategory: "active_24h" } as const;
    expect([matchesDeviceFilter(device, "all"), matchesDeviceFilter(device, "error"), matchesDeviceFilter(device, "active_24h"), matchesDeviceFilter(device, "stale_gt_7d")]).toEqual([true, true, true, false]);
  });
});

describe("Repères des pages", () => {
  it("le premier jour du mois s'écrit « 1er »", () => {
    expect([formatLongDate("2027-01-01"), formatLongDate("2027-01-11"), formatLongDate("2027-03-29"), formatLongDate(null)]).toEqual(["1er janvier 2027", "11 janvier 2027", "29 mars 2027", "—"]);
    expect([formatWeekdayNumber("2027-01-01"), formatWeekdayNumber("2026-12-31")].map((d) => d.replace(/\s/g, " "))).toEqual(["Ven. 1er", "Jeu. 31"]);
  });

  it("« de » s'élide devant une voyelle ou un « h » muet", () => {
    expect(["Garage du Port", "Électricité & Plomberie", "Imprimerie Centrale", "Hôtel des Palmiers", "Haut-Ogooué Services", "Yves", "Yaya"].map(ofName)).toEqual([
      "de Garage du Port", "d'Électricité & Plomberie", "d'Imprimerie Centrale", "d'Hôtel des Palmiers", "de Haut-Ogooué Services", "d'Yves", "de Yaya",
    ]);
  });

  it("le détail d'une action se lit dans l'ordre : avant, puis après", () => {
    expect(auditDetailRows({ newStatus: "suspended", previousStatus: "active", ipAddress: "::1", userAgent: "Mozilla", cleInconnue: "x", title: null })).toEqual([
      ["État avant", "Active"], ["État après", "Suspendue"], ["Titre", "Non renseigné"], ["cleInconnue", "x"],
    ]);
    expect(auditDetailRows(null)).toEqual([]);
  });

  it("le code proposé pour une formule respecte les caractères acceptés", () => {
    expect(planCodeFrom("Très grande équipe !")).toBe("tres-grande-equipe");
    expect(planCodeFrom("  Croissance 2027 ")).toBe("croissance-2027");
    expect(planCodeFrom("!!!")).toBe("");
    expect(planCodeFrom("a".repeat(80))).toHaveLength(40);
  });

  it("une réactivation ne porte pas la couleur d'une suspension", () => {
    expect(auditLook("tenant.suspend").tone).toBe("corail");
    expect(auditLook("TENANT_REACTIVATE").tone).toBe("turquoise");
    expect(auditLook("LICENSE_EXTEND").tone).toBe("turquoise");
    expect(auditLook(null).tone).toBe("neutre");
  });

  it("la rubrique active et les pages sur photo sont reconnues à leur adresse", () => {
    expect(isActiveSection("/admin", "/admin/tenants")).toBe(false);
    expect(isActiveSection("/admin/tenants", "/admin/tenants/42/support")).toBe(true);
    expect([isPhotoPage("/admin"), isPhotoPage("/admin/tenants/42"), isPhotoPage("/admin/tenants/42/support"), isPhotoPage("/admin/tenants")]).toEqual([true, true, false, false]);
    expect(sectionOf("/admin/sync").title).toBe("Postes et synchronisation");
    expect(() => sectionOf("/admin/inconnue")).toThrow();
    expect(HUB_SECTIONS).toHaveLength(9);
  });
});
