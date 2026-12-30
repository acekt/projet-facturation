import { describe, expect, it, vi } from "vitest";
import { authErrorMessage, isServiceFailure } from "@/lib/auth/auth-errors";
import { dbErrorMessage, updateError } from "@/lib/db-error";
import { buildCsv, csvCell, dayEndIso, dayStartIso, formatDate, formatDateTime, formatFcfa, formatPlan, formatPlanPrice, formatRelative, lastLocalDays, localDay, plural } from "@/lib/format";
import { fetchAll } from "@/lib/kpi/fetch-all";
import { invoiceBalances, isPendingQuote, licenceState, monthlyPrice, paymentMethodLabel, recoveryRate, tenantMonthlyRevenue } from "@/lib/kpi/rules";
import { alertText, auditAction, auditDetailLabel, auditDetailValue, deadlineText, documentStatusLabel } from "@/lib/labels";
import { createFakeSupabase } from "./helpers/fake-supabase";

/** Règles communes du Hub (ADR-0106). */

const NOW = Date.UTC(2026, 11, 28, 11, 0, 0); // 12 h à Libreville
const inDays = (n: number) => new Date(NOW + n * 86_400_000).toISOString();
const sp = (s: string) => s.replace(/\u00a0/g, " ");

describe("Licence : état réel d'une entreprise", () => {
  it("suit l'échéance, puis 7 jours de grâce, puis l'expiration", () => {
    const state = (n: number) => licenceState({ status: "active", licenseExpiresAt: inDays(n) }, NOW).state;
    expect(state(30)).toBe("active");
    expect(state(-1)).toBe("grace");
    expect(state(-7)).toBe("grace");
    expect(state(-8)).toBe("expired");
  });
  it("un essai finit à sa date de fin ; sans échéance il n'expire pas", () => {
    expect(licenceState({ status: "trial", trialEndsAt: inDays(3) }, NOW)).toMatchObject({ state: "trial", daysLeft: 3 });
    expect(licenceState({ status: "trial", trialEndsAt: inDays(-20) }, NOW).state).toBe("expired");
    expect(licenceState({ status: "active", trialEndsAt: inDays(-20) }, NOW)).toMatchObject({ state: "active", deadline: null });
  });
  it("les jours restants se lisent sur le calendrier du Gabon, pas à l'heure près", () => {
    const left = (iso: string) => licenceState({ status: "active", licenseExpiresAt: iso }, NOW).daysLeft;
    // Même jour de fin, à des heures différentes : le même nombre de jours.
    expect([left("2027-01-03T06:00:00Z"), left("2027-01-03T22:59:59Z")]).toEqual([6, 6]);
    // Minuit passé à Libreville : déjà le lendemain.
    expect(left("2027-01-03T23:30:00Z")).toBe(7);
    // Dernier jour, puis le lendemain de l'échéance.
    expect([left("2026-12-28T22:00:00Z"), left("2026-12-27T22:59:59Z")]).toEqual([0, -1]);
    expect(licenceState({ status: "active", licenseExpiresAt: "2026-12-27T22:59:59Z" }, NOW).state).toBe("grace");
  });
  it("une suspension l'emporte sur l'échéance", () => {
    expect(licenceState({ status: "suspended", licenseExpiresAt: inDays(-90) }, NOW).state).toBe("suspended");
  });
  it("écrit l'échéance sans signe ni « J-0 »", () => {
    expect(sp(deadlineText({ state: "active", daysLeft: 1 }))).toBe("Dans 1 jour");
    expect(sp(deadlineText({ state: "grace", daysLeft: -3 }))).toBe("Échue depuis 3 jours");
    expect(deadlineText({ state: "active", daysLeft: null })).toBe("Sans échéance");
  });
});

describe("Revenu mensuel", () => {
  it("compte l'annuel pour un douzième et le paiement unique pour zéro", () => {
    expect(monthlyPrice(120_000, "annual")).toBe(10_000);
    expect(monthlyPrice(500_000, "lifetime")).toBe(0);
    expect(monthlyPrice(35_000, null)).toBe(35_000);
  });
  it("ignore les essais, les suspendues et les licences expirées", () => {
    const plan = { price_xaf: 35_000, billing_period: "monthly" };
    expect(tenantMonthlyRevenue("active", "active", plan)).toBe(35_000);
    expect(tenantMonthlyRevenue("active", "grace", plan)).toBe(35_000);
    expect(tenantMonthlyRevenue("active", "expired", plan)).toBe(0);
    expect(tenantMonthlyRevenue("trial", "trial", plan)).toBe(0);
    expect(tenantMonthlyRevenue("suspended", "suspended", plan)).toBe(0);
  });
});

describe("Documents", () => {
  const invoice = (over: object) => ({ id: "i1", tenant_id: "t1", total: 100_000, status: "UNPAID", date: "2026-12-01", due_date: "2026-12-15", ...over });
  it("exclut brouillons, annulées et supprimées, déduit règlements et avoirs actifs", () => {
    const balances = invoiceBalances(
      [
        invoice({}),
        invoice({ id: "i2", status: "BROUILLON" }),
        invoice({ id: "i3", status: "draft" }),
        invoice({ id: "i4", status: "CANCELLED" }),
        invoice({ id: "i5", deleted_at: "2026-12-02" }),
      ],
      [
        { id: "p1", tenant_id: "t1", invoice_id: "i1", amount: 30_000 },
        { id: "p2", tenant_id: "t1", invoice_id: "i1", amount: 10_000, deleted_at: "2026-12-03" },
        { id: "p3", tenant_id: "t1", invoice_id: "i4", amount: 99_000 },
      ],
      [
        { id: "c1", tenant_id: "t1", invoice_id: "i1", total: 20_000, status: "ISSUED" },
        { id: "c2", tenant_id: "t1", invoice_id: "i1", total: 50_000, status: "CANCELLED" },
      ],
      "2026-12-28",
    );
    expect(balances).toEqual([{ id: "i1", tenantId: "t1", day: "2026-12-01", net: 80_000, paid: 30_000, outstanding: 50_000, overdue: true }]);
    expect(recoveryRate(balances[0])).toBe(37.5);
  });
  it("une facture n'est en retard qu'après son jour d'échéance, et jamais si elle est réglée", () => {
    const overdue = (over: object, paid = 0) =>
      invoiceBalances([invoice(over)], [{ id: "p", tenant_id: "t1", invoice_id: "i1", amount: paid }], [], "2026-12-28")[0].overdue;
    expect(overdue({ due_date: "2026-12-28" })).toBe(false);
    expect(overdue({ due_date: "2026-12-27" })).toBe(true);
    expect(overdue({ due_date: "2026-12-27" }, 100_000)).toBe(false);
    expect(overdue({ due_date: null })).toBe(false);
  });
  it("un trop-perçu ne donne pas un reste négatif", () => {
    const [b] = invoiceBalances([invoice({})], [{ id: "p", tenant_id: "t1", invoice_id: "i1", amount: 150_000 }], []);
    expect(b.outstanding).toBe(0);
    expect(recoveryRate(b)).toBe(100);
    expect(recoveryRate({ net: 0, outstanding: 0 })).toBeNull();
  });
  it("un devis est en attente tant qu'il est envoyé et encore valable", () => {
    const quote = (over: object) => isPendingQuote({ id: "q", tenant_id: "t", status: "EN_ATTENTE", valid_until: "2026-12-28", ...over }, "2026-12-28");
    expect(quote({})).toBe(true);
    expect(quote({ valid_until: null })).toBe(true);
    expect(quote({ valid_until: "2026-12-27" })).toBe(false);
    for (const status of ["CONVERTI", "REFUSE", "EXPIRE", "BROUILLON", "draft"]) expect(quote({ status })).toBe(false);
    expect(quote({ deleted_at: "2026-12-01" })).toBe(false);
  });
  it("donne aux statuts et aux modes de règlement les mots du poste", () => {
    expect(documentStatusLabel("invoices", "PARTIALLY_PAID")).toBe("Partielle");
    expect(documentStatusLabel("quotes", "CONVERTI")).toBe("Converti");
    expect(documentStatusLabel("clients", "inactive")).toBe("Inactif");
    expect(paymentMethodLabel("airtel_money")).toBe("Airtel Money");
    expect(paymentMethodLabel("Chèque")).toBe("Chèque");
    expect(paymentMethodLabel("Compensation interne")).toBe("Compensation interne");
    expect(paymentMethodLabel("")).toBe("Non précisé");
  });
});

describe("Dates et montants à l'heure de Libreville", () => {
  it("23 h 30 UTC est déjà le lendemain au Gabon", () => {
    expect(localDay("2026-12-27T23:30:00Z")).toBe("2026-12-28");
    expect(formatDate("2026-12-27T23:30:00Z")).toBe("28/12/2026");
    expect(formatDateTime("2026-12-27T23:30:00Z")).toBe("28/12/2026 à 00:30");
    expect(formatDate("2026-12-28")).toBe("28/12/2026");
    expect(formatDate(null)).toBe("—");
    expect(formatDate("pas une date")).toBe("—");
  });
  it("un jour choisi va de minuit à 23 h 59 au Gabon", () => {
    expect(dayStartIso("2026-12-28")).toBe("2026-12-27T23:00:00.000Z");
    expect(dayEndIso("2026-12-28")).toBe("2026-12-28T22:59:59.000Z");
    expect(lastLocalDays(3, NOW)).toEqual(["2026-12-26", "2026-12-27", "2026-12-28"]);
  });
  it("écrit les montants, prix et durées", () => {
    expect(sp(formatFcfa(1234567.6))).toBe("1 234 568 FCFA");
    expect(formatFcfa(undefined)).toBe("—");
    expect(sp(formatPlanPrice(120_000, "annual"))).toBe("120 000 FCFA / an");
    expect(formatPlanPrice(0, "monthly")).toBe("Gratuit");
    expect(sp(formatPlan("Pro", 25_000, "monthly"))).toBe("Pro, 25 000 FCFA / mois");
    expect(formatPlan("Essai Gratuit", 0, "monthly")).toBe("Essai Gratuit");
    expect(formatPlan("Découverte", 0, null)).toBe("Découverte, gratuit");
    expect(sp(formatRelative(inDays(-2), NOW))).toBe("il y a 2 j");
    expect(formatRelative(null)).toBe("jamais");
    expect(plural(1, "poste")).toBe("1 poste");
    expect(plural(0, "poste")).toBe("0 poste");
    expect(plural(2, "poste")).toBe("2 postes");
  });
  it("protège l'export CSV : séparateur, guillemets et formules", () => {
    expect(csvCell('A;"B"')).toBe('"A;""B"""');
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell(-5)).toBe("-5");
    expect(buildCsv(["Nom"], [["Alpha"]])).toBe("\uFEFFNom\r\nAlpha\r\n");
  });
});

describe("Lecture complète au-delà de 1 000 lignes", () => {
  const read = (count: number) => {
    const { client } = createFakeSupabase({ invoices: Array.from({ length: count }, (_, i) => ({ id: String(i).padStart(5, "0") })) });
    return { client, rows: fetchAll<{ id: string }>("factures", (from, to, c) => client.from("invoices").select("id", c).order("id").range(from, to)) };
  };
  it.each([0, 1, 999, 1000, 1001, 2000, 6321])("lit %i lignes, sans oubli ni doublon", async (n) => {
    const rows = await read(n).rows;
    expect(rows).toHaveLength(n);
    expect(new Set(rows.map((r) => r.id)).size).toBe(n);
  });
  it("une erreur de lecture remonte au lieu de devenir une liste vide", async () => {
    const fake = createFakeSupabase({});
    fake.failures.set("invoices", { message: "timeout" });
    await expect(fetchAll("factures", (from, to, c) => fake.client.from("invoices").select("id", c).order("id").range(from, to))).rejects.toThrow("factures");
  });
});

describe("Listes et prolongation", () => {
  it("cherche sans tenir compte des accents ni de l'ordre des mots", async () => {
    const { matchesSearch } = await import("@/lib/search");
    expect(matchesSearch(["Société d'Électricité", "Gabon"], "electricite societe")).toBe(true);
    expect(matchesSearch(["Société", null, undefined], "")).toBe(true);
    expect(matchesSearch(["Société"], "gabon")).toBe(false);
  });
  it("prolonge depuis l'échéance si elle est à venir, sinon depuis aujourd'hui", async () => {
    const { extendedDeadline } = await import("@/components/admin/extend-licence-dialog");
    expect(extendedDeadline(inDays(10), 30, NOW)).toBe(new Date(inDays(40)).getTime());
    expect(extendedDeadline(inDays(-10), 30, NOW)).toBe(new Date(inDays(30)).getTime());
    expect(extendedDeadline(null, 30, NOW)).toBe(new Date(inDays(30)).getTime());
  });
});

describe("Journal d'audit et alertes", () => {
  it("reconnaît les deux styles d'action et garde un nom inconnu", () => {
    expect(auditAction("tenant.suspend")).toEqual({ label: "Entreprise suspendue", category: "status" });
    expect(auditAction("LICENSE_EXTEND").category).toBe("licence");
    expect(auditAction("tenant.break_glass_view").category).toBe("support");
    expect(auditAction("quelque.chose")).toEqual({ label: "quelque.chose", category: "other" });
  });
  it("traduit les détails enregistrés, clés et valeurs", () => {
    // Toutes les clés écrites par les actions du Hub et par la base (accès support).
    for (const key of ["grantId", "documentId", "kind", "mode", "scope", "search", "offset", "returned", "minutes", "expiresAt", "newStatus", "level"]) {
      expect(auditDetailLabel(key), key).not.toBe(key);
    }
    expect(auditDetailValue("scope", ["invoices", "quotes", "clients"])).toBe("Factures, Devis, Clients");
    expect(auditDetailValue("mode", "READ_ONLY_SUPPORT")).toBe("Lecture seule");
    expect(auditDetailValue("newStatus", "suspended")).toBe("Suspendue");
    expect(auditDetailValue("billingPeriod", "annual")).toBe("Annuelle");
    expect(auditDetailValue("search", null)).toBe("Non renseigné");
    expect(auditDetailValue("inconnu", { a: 1 })).toBe('{"a":1}');
  });
  it("écrit l'alerte depuis sa mesure", () => {
    const alert = (metric_name: string, current_value: number) => ({ title: "Licence proche expiration (15j)", message: "seuil : gte 7", metadata: { metric_name, current_value } });
    expect(sp(alertText(alert("days_since_last_sync", 9)).message)).toBe("Aucune synchronisation depuis 9 jours.");
    expect(sp(alertText(alert("days_before_expiry", -40)).title)).toBe("Licence à renouveler");
    expect(sp(alertText(alert("days_before_expiry", 5), -3).message)).toBe("Échéance dépassée depuis 3 jours.");
    expect(alertText({ title: "Titre", message: "Texte d'origine", metadata: null })).toEqual({ title: "Titre", message: "Texte d'origine" });
  });
});

describe("Messages d'erreur : jamais le texte anglais du service", () => {
  it("connexion et double facteur", () => {
    expect(authErrorMessage({ code: "invalid_credentials", message: "Invalid login credentials", status: 400 })).toContain("incorrect");
    // Adresse inconnue : même message, pour ne pas révéler les comptes existants.
    expect(authErrorMessage({ code: "user_not_found", message: "User not found" })).toBe(authErrorMessage({ code: "invalid_credentials" }));
    expect(authErrorMessage({ code: "over_request_rate_limit", status: 429 })).toContain("Trop de tentatives");
    expect(authErrorMessage({ name: "AuthRetryableFetchError", message: "fetch failed", status: 0 })).toContain("ne répond pas");
    expect(authErrorMessage({ code: "something_new", message: "Something new happened" })).not.toContain("Something");
    expect(isServiceFailure({ code: "mfa_verification_failed", status: 422 })).toBe(false);
    expect(isServiceFailure({ status: 503 })).toBe(true);
  });
  it("base de données", () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(dbErrorMessage({ code: "42501", message: "permission denied for table tenants" })).toContain("droits insuffisants");
    expect(dbErrorMessage({ code: "P0001", message: "QUOTA_DEVICES: nombre de postes atteint." })).toBe("Nombre de postes atteint.");
    expect(dbErrorMessage({ code: "XX000", message: "internal error" })).not.toContain("internal");
    expect(log).toHaveBeenCalledTimes(3);
    log.mockRestore();
    expect(updateError({ data: [{ id: "1" }], error: null }, "absent")).toBeNull();
    expect(updateError({ data: [], error: null }, "absent")).toBe("absent");
  });
});

describe("Service injoignable", () => {
  it("abandonne un appel resté sans réponse au lieu d'attendre sans fin", async () => {
    const { fetchWithTimeout, SUPABASE_TIMEOUT_MS } = await import("@/utils/supabase/fetch");
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation(() => AbortSignal.abort(new DOMException("délai dépassé", "TimeoutError")));
    const silent = vi.spyOn(globalThis, "fetch").mockImplementation((_, init) => new Promise((_, reject) => {
      if (init?.signal?.aborted) reject(init.signal.reason);
    }));
    try {
      await expect(fetchWithTimeout("http://127.0.0.1:9/")).rejects.toMatchObject({ name: "TimeoutError" });
      expect(timeout).toHaveBeenCalledWith(SUPABASE_TIMEOUT_MS);
      // Un appel annulé par son auteur garde sa propre annulation.
      await expect(fetchWithTimeout("http://127.0.0.1:9/", { signal: new AbortController().signal })).rejects.toMatchObject({ name: "TimeoutError" });
    } finally {
      timeout.mockRestore();
      silent.mockRestore();
    }
  });
});
