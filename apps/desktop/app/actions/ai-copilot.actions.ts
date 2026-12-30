"use server";

import crypto from 'crypto';
import db from '@/lib/db';
import { getSession } from '@/lib/api/auth';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import { MetricsRepository } from '@/lib/repositories/MetricsRepository';
import { Permissions } from '@/lib/permissions';
import { computeTotals, computeItemTotal } from '@/lib/math-logic';
import { formatCurrency, formatDate, getLocalTodayIso } from '@/lib/utils';
import { stripTechnicalSuffix } from '@/lib/utils/document-number';
import { isKeptAsCredit } from '@/lib/utils/credit-note-status';
import { getStockThreshold } from '@/lib/utils/stock-item';
import { ofName, plural } from '@/lib/utils/french';
import type { ActionResponse } from '@/lib/types/api';
import { getErrorMessage } from '@/lib/utils/action-error';
import { defaultTaxFlags } from '@/lib/utils/document-draft';
import { getServerEnv } from '@/lib/env';
import { redactSecrets } from '@/lib/utils/redact-secrets';

export type CopilotErrorCode = 'OFFLINE_REQUIRED' | 'SERVICE_UNAVAILABLE' | 'API_KEY_REQUIRED' | 'LLM_ERROR';

export interface CopilotKpiCard {
  label: string;
  value: string;
  tone?: 'emerald' | 'rose' | 'amber' | 'blue';
}

export interface CopilotDraftItem {
  id: string;
  serviceId?: string;
  description: string;
  quantity: number;
  unitPrice: number;
  total: number;
}

/** Taxes appliquées par défaut dans l'éditeur (régime de l'entreprise) : le montant annoncé est celui du brouillon. */
function copilotTaxFlags(settings: { tvaRate?: number; cssRate?: number; tpsRate?: number }) {
  const flags = defaultTaxFlags(settings);
  return { applyCss: flags.css, applyTps: flags.tps, applyTva: flags.tva };
}

export interface CopilotDraftPrefill {
  kind: 'quote' | 'invoice';
  selectedClient: {
    id: string;
    name: string;
    email?: string | null;
    phone?: string | null;
    address?: string | null;
    nif?: string | null;
    rccm?: string | null;
  } | null;
  items: CopilotDraftItem[];
  subject: string;
}

export interface CopilotActionButton {
  label: string;
  targetTab: string;
  filterPayload?: {
    searchQuery?: string;
    statusFilter?: string;
    prefillDraft?: CopilotDraftPrefill;
    [key: string]: unknown;
  };
}

export interface CopilotHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface CopilotResponse {
  id: string;
  answerMarkdown: string;
  executedTool?: string;
  executionTimeMs: number;
  errorCode?: CopilotErrorCode;
  kpiCards?: CopilotKpiCard[];
  actionButtons?: CopilotActionButton[];
}

interface CopilotAuthContext {
  userId: string;
  role: string;
  tenantId: string | null;
}

interface LlmCredentials {
  provider: 'gemini' | 'openai';
  apiKey: string;
  model?: string;
}

interface RagIntentArtifacts {
  executedTool?: string;
  intentSummary: string;
  focusedData: Record<string, unknown>;
  kpiCards?: CopilotKpiCard[];
  actionButtons?: CopilotActionButton[];
}

function normalizeText(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function toCleanAlphaText(value: string): string {
  return normalizeText(value)
    .replace(/['’]/g, ' ')
    .replace(/[^\p{L}\p{N}\s\-/]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function getShortServiceName(name?: string | null, stockItemName?: string | null): string {
  if (stockItemName && stockItemName.trim()) return stockItemName.trim();
  return (name || 'Article').trim();
}

function maskKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

/**
 * R5 (complément de l'ADR-0098) : aucune clé d'IA, entière ou encodée, ne doit apparaître dans un message renvoyé
 * au client. Certaines erreurs réseau recopient l'adresse appelée : on remplace toute occurrence de la clé.
 */
function redactAiKeys(message: string): string {
  try {
    const { ai } = getServerEnv();
    return redactSecrets(message, [ai.geminiApiKey, ai.openaiApiKey]);
  } catch {
    // Configuration illisible : aucune clé n'a pu être lue, le message ne peut donc pas en contenir une lue ici.
    return message;
  }
}

const COPILOT_AUTH_ERROR = 'Session expirée ou non autorisée : reconnectez-vous pour utiliser le Copilot.';

/**
 * Contexte d'autorisation du Copilot (correction F6, lot L1, ADR-0098).
 * - Session obligatoire : plus aucun repli sur « le premier utilisateur actif » ni sur un pseudo-utilisateur
 *   administrateur.
 * - L'utilisateur est relu en base : un compte désactivé ou supprimé est refusé ; le rôle et l'organisation
 *   viennent de la base, pas du cookie.
 * Renvoie `null` si l'accès est refusé : l'appelant n'interroge alors ni la base métier ni le fournisseur d'IA.
 */
async function resolveCopilotContext(): Promise<CopilotAuthContext | null> {
  const session = await getSession();
  if (!session?.userId) return null;

  const user = db
    .prepare('SELECT id, role, tenant_id, is_active, deletedAt FROM users WHERE id = ?')
    .get(session.userId) as { id: string; role?: string | null; tenant_id?: string | null; is_active?: number; deletedAt?: string | null } | undefined;
  if (!user || user.is_active === 0 || user.deletedAt) return null;

  // E1 : plus aucune conversion implicite d'un rôle vide, inconnu ou hérité en « opérateur » ; droit useCopilot
  // de lib/permissions.ts, réservé à l'administrateur jusqu'à la validation de BD-02. Les règles métier du Copilot
  // (données servies, filtres) ne changent pas.
  if (!Permissions.useCopilot(user.role)) return null;
  const role = user.role === 'admin' ? 'admin' : 'user';
  const tenantId = resolveActiveTenantId(user.id, user.tenant_id || session.tenantId);
  return { userId: user.id, role, tenantId };
}

function getCompanySettings(_tenantId: string | null): {
  companyName: string;
  tvaRate: number;
  cssRate: number;
  tpsRate: number;
} {
  try {
    const row = db
      .prepare('SELECT companyName, tvaRate, cssRate, tpsRate FROM settings WHERE id = 1 LIMIT 1')
      .get() as { companyName?: string | null; tvaRate?: number | null; cssRate?: number | null; tpsRate?: number | null } | undefined;
    return {
      companyName: row?.companyName?.trim() || 'Votre entreprise',
      tvaRate: Number(row?.tvaRate ?? 18),
      cssRate: Number(row?.cssRate ?? 1),
      tpsRate: Number(row?.tpsRate ?? 9.5),
    };
  } catch {
    return { companyName: 'Votre entreprise', tvaRate: 18, cssRate: 1, tpsRate: 9.5 };
  }
}

function getConfiguredLlmCredentials(_tenantId?: string | null): LlmCredentials | null {
  const { ai } = getServerEnv();
  if (ai.activeProvider === 'gemini' && ai.geminiApiKey) {
    return { provider: 'gemini', apiKey: ai.geminiApiKey, model: ai.geminiModel };
  }
  if (ai.activeProvider === 'openai' && ai.openaiApiKey) {
    return { provider: 'openai', apiKey: ai.openaiApiKey };
  }
  return null;
}

/**
 * Vérifie si une clé API IA Cloud (Gemini ou OpenAI) est configurée côté serveur (.env / .env.local).
 */
export async function getCopilotStatusAction(): Promise<
  ActionResponse<{ hasApiKey: boolean; provider?: 'gemini' | 'openai'; maskedKey?: string }>
> {
  try {
    // F6 : le statut n'est servi qu'à un utilisateur authentifié et actif.
    const ctx = await resolveCopilotContext();
    if (!ctx) return { success: false, error: COPILOT_AUTH_ERROR };
    const { ai } = getServerEnv();
    if (!ai.hasApiKey || !ai.activeProvider) {
      return { success: true, data: { hasApiKey: false } };
    }
    // R5 (complément de l'ADR-0098) : l'extrait masqué de la clé sert seulement à l'administrateur, qui configure
    // l'entreprise, pour reconnaître la clé en place. L'opérateur apprend seulement qu'un service est configuré.
    if (!Permissions.manageCompanySettings(ctx.role)) {
      return { success: true, data: { hasApiKey: true, provider: ai.activeProvider } };
    }
    const key = ai.activeProvider === 'gemini' ? ai.geminiApiKey : ai.openaiApiKey;
    return {
      success: true,
      data: {
        hasApiKey: true,
        provider: ai.activeProvider,
        maskedKey: maskKey(key),
      },
    };
  } catch (error: unknown) {
    return { success: false, error: redactAiKeys(getErrorMessage(error, 'Impossible de vérifier le statut Copilot IA')) };
  }
}

/**
 * Factures en retard, plus gros reste à payer d'abord : la même règle que le filtre « En retard » de la page Factures.
 * Le nombre annoncé dans les suggestions vient d'ici (ADR-0106) ; son ancien calcul comptait aussi les brouillons et
 * les factures soldées par un avoir.
 */
function listOverdueInvoices(tenantId: string | null) {
  const tfI = buildTenantFilter(tenantId, 'i');
  const today = getLocalTodayIso();
  const rows = db
    .prepare(
      `SELECT
         i.id, i.number, i.clientId, COALESCE(i.clientName, 'Client inconnu') as clientName,
         i.date, i.dueDate, i.total, i.status,
         COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoiceId = i.id AND p.deletedAt IS NULL), 0) as paidAmount,
         COALESCE((SELECT SUM(cn.total) FROM credit_notes cn WHERE cn.invoiceId = i.id AND COALESCE(cn.deletedAt, '') = ''), 0) as creditedAmount
       FROM invoices i
       WHERE i.deletedAt IS NULL
         AND UPPER(i.status) IN ('UNPAID', 'PARTIALLY_PAID', 'PARTIAL', 'OVERDUE', 'PENDING', 'SENT', 'OPEN')
         AND ((i.dueDate IS NOT NULL AND substr(i.dueDate, 1, 10) < ?) OR UPPER(i.status) = 'OVERDUE')
         ${tfI.sql}
       ORDER BY i.dueDate ASC`
    )
    .all(today, ...tfI.params) as Array<{
    id: string;
    number: string;
    clientId: string;
    clientName: string;
    date: string;
    dueDate: string | null;
    total: number;
    status: string;
    paidAmount: number;
    creditedAmount: number;
  }>;

  return rows
    .map((r) => ({
      number: stripTechnicalSuffix(r.number),
      clientName: r.clientName,
      dueDate: r.dueDate ? formatDate(r.dueDate) : 'Échue',
      remainingFCFA: Math.max(0, Math.round(r.total - r.paidAmount - r.creditedAmount)),
    }))
    .filter((r) => r.remainingFCFA > 0)
    .sort((a, b) => b.remainingFCFA - a.remainingFCFA);
}

export interface CopilotSuggestionsData {
  companyName: string;
  suggestions: string[];
}

/**
 * Récupère les données contextuelles réelles de l'entreprise (nom, alertes, premier client actif)
 * pour générer des suggestions exécutives 100 % dynamiques, sans aucun texte en dur arbitraire.
 */
export async function getCopilotContextSuggestionsAction(
  _contextTab?: string
): Promise<ActionResponse<CopilotSuggestionsData>> {
  try {
    const ctx = await resolveCopilotContext();
    if (!ctx) return { success: false, error: COPILOT_AUTH_ERROR };
    const tf = buildTenantFilter(ctx.tenantId);

    // 1. Nom officiel de l'entreprise (ou fallback générique)
    const settingsRow = db
      .prepare('SELECT companyName FROM settings WHERE id = 1 LIMIT 1')
      .get() as { companyName?: string } | undefined;
    const companyName = settingsRow?.companyName?.trim() || 'votre entreprise';

    // 2. Factures en retard (échéance dépassée)
    const overdueCount = listOverdueInvoices(ctx.tenantId).length;

    // 3. Articles en alerte stock
    let stockAlertCount = 0;
    try {
      const stockRow = db
        .prepare(
          `SELECT COUNT(*) as count FROM services WHERE deletedAt IS NULL AND trackStock = 1 AND stockQuantity <= COALESCE(minStockAlert, 5)${tf.sql}`
        )
        .get(...tf.params) as { count: number } | undefined;
      stockAlertCount = Number(stockRow?.count || 0);
    } catch {
      // Ignorer si colonne différente
    }

    // 4. Premier client actif de la base
    const clientRow = db
      .prepare(
        `SELECT name FROM clients WHERE deletedAt IS NULL AND LOWER(COALESCE(status, 'active')) NOT IN ('inactive', 'inactif')${tf.sql} ORDER BY name ASC LIMIT 1`
      )
      .get(...tf.params) as { name: string } | undefined;
    const firstClientName = clientRow?.name?.trim();

    const suggestions: string[] = [
      'Bilan de la trésorerie et des ventes',
      overdueCount > 0
        ? `Factures en retard à relancer (${overdueCount})`
        : 'Factures en retard à relancer',
      stockAlertCount > 0
        ? `Stocks critiques (${stockAlertCount})`
        : 'Stocks critiques',
      firstClientName
        ? `Préparer un devis pour ${firstClientName}`
        : 'Préparer un nouveau devis',
      'Meilleurs clients et équipe',
      'Calcul des taxes et avoirs',
    ];

    return {
      success: true,
      data: {
        companyName,
        suggestions,
      },
    };
  } catch (error: unknown) {
    return {
      success: false,
      error: getErrorMessage(error, "Impossible de charger les suggestions de l'assistant."),
    };
  }
}

function findMatchedClient(ctx: CopilotAuthContext, cleanAlpha: string) {
  const tf = buildTenantFilter(ctx.tenantId);
  const clients = db
    .prepare(`SELECT id, name, email, phone, address, nif, rccm FROM clients WHERE deletedAt IS NULL${tf.sql} ORDER BY name ASC`)
    .all(...tf.params) as Array<{
    id: string;
    name: string;
    email?: string | null;
    phone?: string | null;
    address?: string | null;
    nif?: string | null;
    rccm?: string | null;
  }>;

  const stopWords = new Set([
    'gabon', 'sarl', 'sas', 'ets', 'ste', 'societe', 'entreprise', 'groupe', 'international',
    'services', 'maintenance', 'distribution', 'gestion', 'avec', 'pour', 'dans', 'chez',
    'facture', 'factures', 'devis', 'avoir', 'avoirs', 'client', 'clients', 'parle', 'situation',
    'combien', 'doit', 'historique', 'bilan', 'total', 'compte', 'comptes',
  ]);

  let matchedClient: (typeof clients)[number] | null = null;
  let bestScore = 0;

  for (const client of clients) {
    const cleanClientName = toCleanAlphaText(client.name);
    if (!cleanClientName) continue;

    if (cleanAlpha.includes(cleanClientName)) {
      const score = 1000 + cleanClientName.length;
      if (score > bestScore) {
        bestScore = score;
        matchedClient = client;
      }
      continue;
    }

    const tokens = cleanClientName.split(/\s+/).filter((t) => t.length >= 4 && !stopWords.has(t));
    let score = 0;
    for (const token of tokens) {
      if (new RegExp(`\\b${escapeRegExp(token)}\\b`, 'i').test(cleanAlpha)) {
        score += token.length * 10;
      }
    }
    if (score > bestScore) {
      bestScore = score;
      matchedClient = client;
    }
  }

  return matchedClient;
}

function extractRagContextAndArtifacts(
  ctx: CopilotAuthContext,
  rawPrompt: string,
  cleanAlpha: string,
  contextTab?: string
): { globalSnapshot: Record<string, unknown>; intent: RagIntentArtifacts } {
  const companySettings = getCompanySettings(ctx.tenantId);
  const tf = buildTenantFilter(ctx.tenantId);
  const tfI = buildTenantFilter(ctx.tenantId, 'i');
  const tfU = buildTenantFilter(ctx.tenantId, 'u');

  // 1. Métriques financières & trésorerie globales
  const monthStart = `${getLocalTodayIso().slice(0, 7)}-01`; // mois en cours à l'heure du Gabon, comme le tableau de bord
  const monthRevenue = MetricsRepository.getTotalRevenue(ctx.userId, ctx.role, `p.date >= '${monthStart}'`, ctx.tenantId);
  const globalRevenue = MetricsRepository.getTotalRevenue(ctx.userId, ctx.role, '1=1', ctx.tenantId);
  const monthLedger = MetricsRepository.getLedgerSummary(ctx.userId, ctx.role, `date >= '${monthStart}'`, ctx.tenantId);
  const globalLedger = MetricsRepository.getLedgerSummary(ctx.userId, ctx.role, '1=1', ctx.tenantId);
  const pendingRevenue = MetricsRepository.getPendingRevenue(ctx.userId, ctx.role, '1=1', ctx.tenantId, true);
  const overdueRevenue = MetricsRepository.getOverdueRevenue(ctx.userId, ctx.role, ctx.tenantId);
  const forecast = MetricsRepository.getForecastMetrics(
    ctx.userId,
    ctx.role,
    globalLedger.netTreasury,
    monthLedger.averageMonthlyExpenses,
    globalRevenue,
    pendingRevenue,
    ctx.tenantId
  );

  // 2. Factures en retard (détails complets)
  const overdueInvoices = listOverdueInvoices(ctx.tenantId);

  const totalOverdueExact = overdueInvoices.reduce((s, r) => s + r.remainingFCFA, 0);

  // 3. Avoirs (ouverts & soldés)
  const allCreditNotes = db
    .prepare(
      `SELECT id, number, invoiceId, COALESCE(clientName, 'Client') as clientName, date, total, status, reason
       FROM credit_notes
       WHERE deletedAt IS NULL${tf.sql}
       ORDER BY date DESC, datetime(replace(createdAt, 'T', ' ')) DESC`
    )
    .all(...tf.params) as Array<{
    id: string;
    number: string;
    invoiceId: string;
    clientName: string;
    date: string;
    total: number;
    status: string;
    reason?: string | null;
  }>;

  // Même règle que la page Avoirs et les alertes (ADR-0106) : seul le trop-perçu réel est à rembourser. Le Copilot
  // additionnait tous les avoirs ouverts, même ceux d'une facture jamais payée.
  const invoiceMoney = new Map(
    (
      db
        .prepare(
          `SELECT i.id, i.total,
                  (SELECT COALESCE(SUM(p.amount), 0) FROM payments p WHERE p.invoiceId = i.id AND p.deletedAt IS NULL) as paid,
                  (SELECT COALESCE(SUM(c.total), 0) FROM credit_notes c WHERE c.invoiceId = i.id AND c.deletedAt IS NULL
                     AND LOWER(COALESCE(c.status, '')) NOT IN ('cancelled', 'annule')) as credited
           FROM invoices i
           WHERE i.deletedAt IS NULL AND i.id IN (SELECT invoiceId FROM credit_notes WHERE deletedAt IS NULL)${tfI.sql}`
        )
        .all(...tfI.params) as Array<{ id: string; total: number; paid: number; credited: number }>
    ).map((row) => [row.id, row])
  );
  const overpaidOpenNotes = allCreditNotes
    .filter((n) => ['open', 'pending', 'en_attente', 'a_rembourser'].includes((n.status || '').toLowerCase()))
    .map((n) => {
      const money = invoiceMoney.get(n.invoiceId);
      const overpaid = money ? Math.max(0, Math.round(money.paid + money.credited - money.total)) : 0;
      return {
        keptAsCredit: isKeptAsCredit(n.reason),
        number: stripTechnicalSuffix(n.number),
        clientName: n.clientName,
        date: formatDate(n.date),
        amountFCFA: Math.min(Math.round(Number(n.total || 0)), overpaid),
        reason: n.reason || '',
      };
    })
    .filter((n) => n.amountFCFA > 0);
  const withoutFlag = ({ keptAsCredit: _kept, ...note }: (typeof overpaidOpenNotes)[number]) => note;
  const openCreditNotes = overpaidOpenNotes.filter((n) => !n.keptAsCredit).map(withoutFlag);
  const clientCredits = overpaidOpenNotes.filter((n) => n.keptAsCredit).map(withoutFlag);

  const openCreditNotesTotal = openCreditNotes.reduce((s, n) => s + n.amountFCFA, 0);
  const clientCreditsTotal = clientCredits.reduce((s, n) => s + n.amountFCFA, 0);
  const settledCreditNotesCount = allCreditNotes.filter((n) =>
    ['applied', 'refunded'].includes((n.status || '').toLowerCase())
  ).length;

  // 4. Stock temps réel
  const trackedStock = db
    .prepare(
      `SELECT id, name, stockItemName, unitPrice, stockQuantity, minStockAlert, unit
       FROM services
       WHERE trackStock = 1 AND deletedAt IS NULL${tf.sql}
       ORDER BY stockQuantity ASC, name ASC`
    )
    .all(...tf.params) as Array<{
    id: string;
    name: string;
    stockItemName?: string | null;
    unitPrice: number;
    stockQuantity: number;
    minStockAlert: number;
    unit?: string | null;
  }>;

  const outOfStock = trackedStock.filter((s) => Number(s.stockQuantity ?? 0) <= 0);
  const lowStock = trackedStock.filter(
    (s) => Number(s.stockQuantity ?? 0) > 0 && Number(s.stockQuantity ?? 0) <= getStockThreshold(s)
  );
  const stockValuation = trackedStock.reduce(
    (s, it) => s + Math.max(0, Number(it.stockQuantity || 0)) * Math.round(Number(it.unitPrice || 0)),
    0
  );
  const criticalStock = [...outOfStock, ...lowStock];
  let restockBudget = 0;
  for (const it of criticalStock) {
    const qty = Math.max(0, Number(it.stockQuantity || 0));
    const minAlert = Math.max(1, Number(it.minStockAlert || 5));
    const target = Math.max(5, minAlert * 2);
    restockBudget += Math.max(1, target - qty) * Math.round(Number(it.unitPrice || 0));
  }

  // 5. Top clients & équipe
  const topClients = db
    .prepare(
      `SELECT COALESCE(i.clientName, 'Client') as clientName, COUNT(i.id) as invoiceCount, COALESCE(ROUND(SUM(i.total), 0), 0) as totalRevenueFCFA
       FROM invoices i
       WHERE i.deletedAt IS NULL AND UPPER(i.status) NOT IN ('CANCELLED', 'ANNULEE', 'DRAFT', 'BROUILLON')${tfI.sql}
       GROUP BY i.clientName ORDER BY totalRevenueFCFA DESC LIMIT 5`
    )
    .all(...tfI.params) as Array<{ clientName: string; invoiceCount: number; totalRevenueFCFA: number }>;

  // M5 : auteurs rattachés par identifiant stable seulement (`created_by = users.id`), jamais par nom ; un auteur
  // absent de `users` reste inconnu (BD-10).
  const teamPerformance = db
    .prepare(
      `SELECT u.name, u.role, COUNT(i.id) as invoicesCount, COALESCE(ROUND(SUM(i.total), 0), 0) as totalRevenueFCFA
       FROM users u
       LEFT JOIN invoices i ON i.created_by = u.id AND i.deletedAt IS NULL AND UPPER(i.status) NOT IN ('CANCELLED', 'ANNULEE', 'DRAFT', 'BROUILLON')
       WHERE u.deletedAt IS NULL AND u.is_active = 1${tfU.sql}
       GROUP BY u.id, u.name, u.role
       ORDER BY totalRevenueFCFA DESC, invoicesCount DESC, u.name ASC`
    )
    .all(...tfU.params) as Array<{ name: string; role: string; invoicesCount: number; totalRevenueFCFA: number }>;

  // 6. Dépenses du Livre des comptes
  const expenses = db
    .prepare(
      `SELECT l.date, l.category, l.description, l.amount, l.counterparty, u.name as authorName
       FROM ledger_entries l
       LEFT JOIN users u ON l.created_by = u.id
       WHERE l.type = 'OUT' AND l.deletedAt IS NULL${buildTenantFilter(ctx.tenantId, 'l').sql}
       ORDER BY l.date DESC LIMIT 15`
    )
    .all(...tf.params) as Array<{
    date: string;
    category: string;
    description: string;
    amount: number;
    counterparty?: string | null;
    authorName?: string | null;
  }>;

  const globalSnapshot: Record<string, unknown> = {
    entreprise: companySettings,
    ongletActif: contextTab || 'dashboard',
    finances: {
      caEncaisseGlobalFCFA: globalRevenue,
      caEncaisseMoisEnCoursFCFA: monthRevenue,
      livreComptesGlobal: {
        entreesFCFA: globalLedger.totalIn,
        sortiesFCFA: globalLedger.totalOut,
        tresorerieNetteFCFA: globalLedger.netTreasury,
      },
      livreComptesMoisEnCours: {
        entreesFCFA: monthLedger.totalIn,
        sortiesFCFA: monthLedger.totalOut,
        tresorerieNetteFCFA: monthLedger.netTreasury,
      },
      creancesEnAttenteFCFA: pendingRevenue,
      creancesEnRetardFCFA: Math.max(overdueRevenue, totalOverdueExact),
      tauxRecouvrementPct: forecast.collectionRate,
    },
    facturesEnRetard: overdueInvoices.slice(0, 10),
    notesAvoir: {
      totalEmis: allCreditNotes.length,
      enAttenteARembourser: openCreditNotes,
      montantTotalARembourserFCFA: openCreditNotesTotal,
      creditsClientsAValoir: clientCredits,
      montantTotalCreditsClientsFCFA: clientCreditsTotal,
      avoirsImputesOuSoldes: settledCreditNotesCount,
    },
    stocks: {
      nbArticlesSuivis: trackedStock.length,
      rupturesStock: outOfStock.map((s) => ({ nom: getShortServiceName(s.name, s.stockItemName), quantite: s.stockQuantity })),
      alertesStockFaible: lowStock.map((s) => ({ nom: getShortServiceName(s.name, s.stockItemName), quantite: s.stockQuantity, seuil: s.minStockAlert })),
      valorisationTotaleFCFA: stockValuation,
      budgetReapproEstimeFCFA: restockBudget,
    },
    topClients,
    equipe: teamPerformance,
    depensesRecentes: expenses.map((e) => ({
      date: formatDate(e.date),
      categorie: e.category,
      description: e.description,
      montantFCFA: Math.round(e.amount),
      intervenant: e.authorName || e.counterparty || 'Administration',
    })),
  };

  // --- Routage sémantique pour enrichir le focus RAG & construire les kpiCards / actionButtons ---

  // A. Salutations / Remerciements / Aide (pas de badge d'outil lourd)
  if (
    /^(bonjour|salut|bonsoir|hello|hi|hey|coucou|bjr|bsr)(\s+(a tous|tout le monde|copilot|facturier|ia|l equipe|equipe|ca va|comment vas tu|comment allez vous|comment ca va))?$/.test(
      cleanAlpha
    ) ||
    /^(merci(\s+beaucoup|\s+bien|\s+encore)?|super|parfait|genial|excellent|top|ok|d accord|dac|entendu|c est note|ca marche|bravo)(\s+copilot|\s+ia)?$/.test(
      cleanAlpha
    ) ||
    /\b(qui es tu|tu es qui|presente toi|que sais tu faire|que peux tu faire|tes capacites|aide moi)\b/.test(cleanAlpha)
  ) {
    return {
      globalSnapshot,
      intent: {
        executedTool: undefined,
        intentSummary: 'Salutation, remerciement ou question sur le rôle de Copilot. Réponds brièvement et naturellement sans lister tout le bilan 2023-2026.',
        focusedData: {
          tresorerieNetteMoisFCFA: monthLedger.netTreasury,
          facturesEnRetardCount: overdueInvoices.length,
          alertesStockCount: criticalStock.length,
        },
      },
    };
  }

  // B. Création / pré-remplissage d'un devis ou d'une facture
  if (
    /\b(devis\s+pour|facture\s+pour|facturer)\b/.test(cleanAlpha) ||
    (/\b(cree|creer|prepare|preparer|fais|faire|genere|generer|redige|rediger|etablis|etablir|nouveau|nouvelle)\b/.test(cleanAlpha) &&
      /\b(devis|facture|proforma)\b/.test(cleanAlpha))
  ) {
    const isInvoice = /\bfactur(e|er)\b/.test(cleanAlpha) && !/\bdevis\b/.test(cleanAlpha);
    const matchedClient = findMatchedClient(ctx, cleanAlpha);
    const services = db
      .prepare(`SELECT id, name, unitPrice FROM services WHERE deletedAt IS NULL${tf.sql} ORDER BY name ASC`)
      .all(...tf.params) as Array<{ id: string; name: string; unitPrice: number }>;

    const matchedItems: CopilotDraftItem[] = [];
    for (const svc of services) {
      const normSvc = normalizeText(svc.name);
      const svcTokens = normSvc.split(/[\s\-_/'().]+/).filter((t) => t.length >= 4 && !['pack', 'pose', 'vente', 'achat'].includes(t));
      const matchedToken = svcTokens.find((t) => cleanAlpha.includes(t));
      if (cleanAlpha.includes(normSvc) || matchedToken) {
        let qty = 1;
        if (matchedToken) {
          const qtyBefore = cleanAlpha.match(new RegExp(`(\\d+)\\s+(?:[a-z]+\\s+){0,2}${matchedToken}`, 'i'));
          const qtyAfter = cleanAlpha.match(new RegExp(`${matchedToken}(?:\\s+[a-z]+){0,2}\\s*[:x×]?\\s*(\\d+)`, 'i'));
          const parsed = Number(qtyBefore?.[1] || qtyAfter?.[1] || 1);
          if (parsed > 0 && parsed <= 10000) qty = parsed;
        }
        const unitPrice = Math.round(Number(svc.unitPrice || 0));
        matchedItems.push({
          id: `copilot-item-${matchedItems.length + 1}`,
          serviceId: svc.id,
          description: svc.name,
          quantity: qty,
          unitPrice,
          total: computeItemTotal(qty, unitPrice),
        });
      }
    }

    // Aucun article reconnu : le brouillon s'ouvre avec une ligne vide. Les deux premiers articles du catalogue, ou une
    // prestation inventée à 100 000 F, étaient ajoutés d'office : un document faux pouvait être émis (ADR-0106).
    const totals = computeTotals(matchedItems, 0, companySettings, copilotTaxFlags(companySettings));
    const prefillDraft: CopilotDraftPrefill = {
      kind: isInvoice ? 'invoice' : 'quote',
      selectedClient: matchedClient,
      items: matchedItems,
      subject: matchedClient ? `${isInvoice ? 'Facturation' : 'Offre commerciale'} ${matchedClient.name}` : '',
    };

    return {
      globalSnapshot,
      intent: {
        executedTool: 'Action : Préparation de pièce commerciale',
        intentSummary: `Préparation d'un brouillon de ${isInvoice ? 'facture' : 'devis'} avec calcul exact des taxes.`,
        focusedData: {
          typeDocument: isInvoice ? 'facture' : 'devis',
          client: matchedClient,
          lignes: matchedItems,
          totaux: totals,
        },
        kpiCards: [
          { label: 'Client identifié', value: matchedClient?.name || 'À sélectionner', tone: matchedClient ? 'blue' : 'amber' },
          { label: 'Articles reconnus', value: matchedItems.length > 0 ? String(matchedItems.length) : 'À ajouter', tone: matchedItems.length > 0 ? 'blue' : 'amber' },
          { label: 'Sous-total HT', value: formatCurrency(totals.netHT), tone: 'blue' },
          { label: 'Taxes', value: formatCurrency(totals.cssAmount + totals.tpsAmount + totals.tvaAmount), tone: 'amber' },
          { label: 'Total TTC', value: formatCurrency(totals.total), tone: 'emerald' },
        ],
        actionButtons: [
          {
            label: isInvoice ? "Ouvrir la facture préparée" : "Ouvrir le devis préparé",
            targetTab: isInvoice ? 'new-invoice' : 'new-quote',
            filterPayload: { prefillDraft },
          },
          {
            label: isInvoice ? 'Voir les factures' : 'Voir les devis',
            targetTab: isInvoice ? 'invoices' : 'quotes',
          },
        ],
      },
    };
  }

  // C. Consultation de pièce précise (FAC-XXX, DEV-XXX, AVR-XXX ou superlatifs)
  const docCodeMatch = rawPrompt.match(/\b(FAC|DEV|AVR)[-\s]?(\d{1,4})(?:\/[A-Z0-9]+\/\d{4})?\b/i);
  if (
    docCodeMatch ||
    /\b(derniere facture|plus grosse facture|dernier devis|plus gros devis|dernier avoir)\b/.test(cleanAlpha)
  ) {
    const prefix = docCodeMatch?.[1]?.toUpperCase();
    const digits = docCodeMatch?.[2]?.padStart(3, '0');
    const codePattern = docCodeMatch ? `${prefix}-${digits}%` : '';
    const exactTerm = docCodeMatch ? docCodeMatch[0].toUpperCase().trim() : '';

    if (prefix === 'FAC' || /\bfacture\b/.test(cleanAlpha)) {
      const orderClause = cleanAlpha.includes('grosse') ? 'total DESC' : "date DESC, datetime(replace(createdAt, 'T', ' ')) DESC";
      const inv = (docCodeMatch
        ? db.prepare(`SELECT * FROM invoices WHERE deletedAt IS NULL AND (UPPER(number) = ? OR UPPER(number) LIKE ?)${tf.sql} LIMIT 1`).get(exactTerm, codePattern, ...tf.params)
        : db.prepare(`SELECT * FROM invoices WHERE deletedAt IS NULL AND UPPER(status) NOT IN ('CANCELLED', 'ANNULEE')${tf.sql} ORDER BY ${orderClause} LIMIT 1`).get(...tf.params)) as any;

      if (inv) {
        const displayNum = stripTechnicalSuffix(inv.number);
        const paidRow = db.prepare('SELECT COALESCE(SUM(amount), 0) as paid FROM payments WHERE invoiceId = ? AND deletedAt IS NULL').get(inv.id) as { paid: number };
        const cnRow = db.prepare("SELECT COALESCE(SUM(total), 0) as credited FROM credit_notes WHERE invoiceId = ? AND COALESCE(deletedAt, '') = ''").get(inv.id) as { credited: number };
        const remaining = Math.max(0, Math.round(inv.total - (paidRow?.paid ?? 0) - (cnRow?.credited ?? 0)));
        const items = db.prepare('SELECT description, quantity, unitPrice, total FROM invoice_items WHERE invoiceId = ? AND deletedAt IS NULL LIMIT 5').all(inv.id);

        return {
          globalSnapshot,
          intent: {
            executedTool: `Source : Dossier pièce N° ${displayNum}`,
            intentSummary: `Détails complets de la facture ${displayNum}.`,
            focusedData: { facture: { ...inv, number: displayNum, dateFr: formatDate(inv.date), dueDateFr: inv.dueDate ? formatDate(inv.dueDate) : null, paid: paidRow?.paid ?? 0, remaining }, articles: items },
            kpiCards: [
              { label: 'Client', value: inv.clientName || '—', tone: 'blue' },
              { label: 'Total TTC', value: formatCurrency(inv.total), tone: 'blue' },
              { label: 'Déjà payé', value: formatCurrency(paidRow?.paid ?? 0), tone: 'emerald' },
              { label: 'Reste à payer', value: formatCurrency(remaining), tone: remaining > 0 ? 'rose' : 'emerald' },
            ],
            actionButtons: [{ label: `Ouvrir ${displayNum}`, targetTab: 'invoices', filterPayload: { searchQuery: displayNum } }],
          },
        };
      }
    }
  }

  // D. Client spécifique (ex: "Olam Palm Gabon", "Airtel", "SETRAG", "COMILOG")
  const matchedClient = findMatchedClient(ctx, cleanAlpha);
  if (matchedClient && !/\b(regle|regles|fisc|tva|css|tps|ohada|top clients|meilleurs clients)\b/.test(cleanAlpha)) {
    const clientInvoices = db
      .prepare(
        `SELECT i.id, i.number, i.date, i.dueDate, i.total, i.status,
                COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.invoiceId = i.id AND p.deletedAt IS NULL), 0) as paidAmount,
                COALESCE((SELECT SUM(cn.total) FROM credit_notes cn WHERE cn.invoiceId = i.id AND COALESCE(cn.deletedAt, '') = ''), 0) as creditedAmount
         FROM invoices i
         WHERE i.deletedAt IS NULL AND (i.clientId = ? OR LOWER(i.clientName) = LOWER(?))
           AND UPPER(i.status) NOT IN ('CANCELLED', 'ANNULEE', 'DRAFT', 'BROUILLON')${tfI.sql}
         ORDER BY i.date DESC`
      )
      .all(matchedClient.id, matchedClient.name, ...tfI.params) as Array<{
      id: string;
      number: string;
      date: string;
      dueDate: string | null;
      total: number;
      status: string;
      paidAmount: number;
      creditedAmount: number;
    }>;

    let totalInvoiced = 0;
    let totalPaid = 0;
    let totalRemaining = 0;
    for (const inv of clientInvoices) {
      totalInvoiced += Math.round(inv.total || 0);
      totalPaid += Math.min(Math.round(inv.total || 0), Math.round(inv.paidAmount || 0));
      totalRemaining += Math.max(0, Math.round((inv.total || 0) - (inv.paidAmount || 0) - (inv.creditedAmount || 0)));
    }

    const qRow = db
      .prepare(
        `SELECT COUNT(*) as c, COALESCE(ROUND(SUM(total), 0), 0) as total
         FROM quotes WHERE deletedAt IS NULL AND (clientId = ? OR LOWER(clientName) = LOWER(?))
           AND UPPER(status) NOT IN ('CONVERTI', 'REFUSE', 'EXPIRE', 'EXPIRED', 'REJECTED', 'INVOICED', 'CANCELLED')
           AND (COALESCE(validUntil, '') = '' OR substr(validUntil, 1, 10) >= ?)${tf.sql}`
      )
      .get(matchedClient.id, matchedClient.name, getLocalTodayIso(), ...tf.params) as { c: number; total: number } | undefined;

    return {
      globalSnapshot,
      intent: {
        executedTool: `Source : Dossier client (${matchedClient.name})`,
        intentSummary: `Bilan financier et commercial ciblé pour le client ${matchedClient.name}.`,
        focusedData: {
          client: matchedClient,
          nbFactures: clientInvoices.length,
          totalFactureTTC: totalInvoiced,
          totalEncaisseFCFA: totalPaid,
          resteAPayerFCFA: totalRemaining,
          devisEnCours: qRow,
          factures: clientInvoices.slice(0, 6).map((i) => ({
            numero: stripTechnicalSuffix(i.number),
            date: formatDate(i.date),
            totalFCFA: Math.round(i.total),
            resteFCFA: Math.max(0, Math.round(i.total - i.paidAmount - i.creditedAmount)),
            statut: i.status,
          })),
        },
        kpiCards: [
          { label: 'Total facturé TTC', value: formatCurrency(totalInvoiced), tone: 'blue' },
          { label: 'Déjà encaissé', value: formatCurrency(totalPaid), tone: 'emerald' },
          { label: 'Reste à payer', value: formatCurrency(totalRemaining), tone: totalRemaining > 0 ? 'rose' : 'emerald' },
          { label: `Devis en cours (${qRow?.c ?? 0})`, value: formatCurrency(qRow?.total ?? 0), tone: 'amber' },
        ],
        actionButtons: [
          { label: `Factures ${ofName(matchedClient.name)}`, targetTab: 'invoices', filterPayload: { searchQuery: matchedClient.name } },
          { label: 'Fiche Client', targetTab: 'clients', filterPayload: { searchQuery: matchedClient.name } },
        ],
      },
    };
  }

  // E. Notes d'Avoir
  if (/\b(avoir|avoirs|avr|note d avoir|notes d avoir|remboursement|rembourser|trop percu)\b/.test(cleanAlpha)) {
    return {
      globalSnapshot,
      intent: {
        executedTool: "Source : Avoirs & Remboursements clients",
        intentSummary: "Explication du rôle des notes d'avoir et détail des avoirs ouverts.",
        focusedData: { notesAvoir: globalSnapshot.notesAvoir },
        kpiCards: [
          { label: 'Avoirs émis', value: `${allCreditNotes.length}`, tone: 'blue' },
          { label: 'À rembourser', value: `${openCreditNotes.length}`, tone: openCreditNotes.length > 0 ? 'rose' : 'emerald' },
          { label: 'Montant à rembourser', value: formatCurrency(openCreditNotesTotal), tone: openCreditNotesTotal > 0 ? 'amber' : 'emerald' },
          { label: `Crédits clients (${clientCredits.length})`, value: formatCurrency(clientCreditsTotal), tone: 'blue' },
        ],
        actionButtons: [
          openCreditNotes.length > 0
            ? { label: openCreditNotes.length > 1 ? `Voir les ${openCreditNotes.length} avoirs à rembourser` : "Voir l'avoir à rembourser", targetTab: 'credit-notes', filterPayload: { statusFilter: 'open' } }
            : { label: 'Ouvrir les Avoirs', targetTab: 'credit-notes' },
          { label: 'Livre des comptes', targetTab: 'ledger' },
        ],
      },
    };
  }

  // F. Taxes & Gestion des avoirs
  if (/\b(tva|css|tps|ohada|syscohada|dgi|fiscal|fiscale|fiscales|fiscaux|impot|impots|taxe|taxes|avoir|avoirs|immutab|intangib|annuler une facture)\b/.test(cleanAlpha)) {
    const sampleInv = db
      .prepare(`SELECT number, clientName, subtotal, discount, cssAmount, taxBase, tvaAmount, total FROM invoices WHERE deletedAt IS NULL AND subtotal > 0${tf.sql} ORDER BY date DESC LIMIT 1`)
      .get(...tf.params) as any;
    const refHt = sampleInv ? Math.round(sampleInv.subtotal - (sampleInv.discount || 0)) : 1_000_000;
    const simTotals = computeTotals([{ quantity: 1, unitPrice: refHt }], 0, companySettings, copilotTaxFlags(companySettings));

    return {
      globalSnapshot,
      intent: {
        executedTool: 'Source : Paramètres de facturation & Taxes',
        intentSummary: "Fonctionnement des taxes et des notes d'avoir : explication du principe d'intangibilité des factures validées.",
        focusedData: { tauxConfigures: companySettings, exempleFacture: sampleInv || null, simulationCalcul: simTotals },
        kpiCards: [
          { label: 'Taux de TVA', value: `${companySettings.tvaRate} %`, tone: 'blue' },
          { label: 'CSS (Base HT)', value: `${companySettings.cssRate} %`, tone: 'amber' },
          { label: 'TPS (Optionnelle)', value: `${companySettings.tpsRate} %`, tone: 'amber' },
          { label: 'Exemple TTC calculé', value: formatCurrency(simTotals.total), tone: 'emerald' },
        ],
        actionButtons: [
          { label: 'Paramètres fiscaux', targetTab: 'settings' },
          { label: 'Ouvrir les Avoirs', targetTab: 'credit-notes' },
          { label: "Journal d'audit", targetTab: 'audit' },
        ],
      },
    };
  }

  // G. Factures en retard
  if (/\b(retard|impaye|impayes|creance|creances|relance|relancer|qui doit|echu|overdue|debiteur)\b/.test(cleanAlpha)) {
    const topInv = overdueInvoices[0];
    return {
      globalSnapshot,
      intent: {
        executedTool: 'Source : Échéancier des créances clients',
        intentSummary: 'Liste exacte des factures en retard et principaux débiteurs.',
        focusedData: { facturesEnRetard: overdueInvoices, cumulFCFA: totalOverdueExact },
        kpiCards: [
          { label: 'Factures en retard', value: `${overdueInvoices.length}`, tone: overdueInvoices.length > 0 ? 'rose' : 'emerald' },
          { label: 'Cumul des créances', value: formatCurrency(totalOverdueExact), tone: totalOverdueExact > 0 ? 'rose' : 'emerald' },
          { label: 'Principal débiteur', value: topInv ? topInv.clientName : 'Aucun', tone: topInv ? 'amber' : 'emerald' },
          { label: 'Plus grosse créance', value: topInv ? formatCurrency(topInv.remainingFCFA) : '0 FCFA', tone: topInv ? 'rose' : 'blue' },
        ],
        actionButtons: [
          { label: 'Voir les factures en retard', targetTab: 'invoices', filterPayload: { statusFilter: 'overdue' } },
          ...(topInv ? [{ label: `Ouvrir ${topInv.number}`, targetTab: 'invoices', filterPayload: { searchQuery: topInv.number } }] : []),
        ],
      },
    };
  }

  // H. Audit des stocks
  if (/\b(stock|stocks|rupture|ruptures|alerte|alertes|extincteur|extincteurs|ria|commander|inventaire|reappro|seuil)\b/.test(cleanAlpha)) {
    return {
      globalSnapshot,
      intent: {
        executedTool: 'Source : Inventaire & Valorisation des stocks',
        intentSummary: 'Audit des ruptures, alertes stock faible et budget de réapprovisionnement.',
        focusedData: { stocks: globalSnapshot.stocks },
        kpiCards: [
          { label: 'Ruptures de stock', value: `${outOfStock.length} article${plural(outOfStock.length)}`, tone: outOfStock.length > 0 ? 'rose' : 'emerald' },
          { label: 'Stocks critiques', value: `${lowStock.length} alerte${plural(lowStock.length)}`, tone: lowStock.length > 0 ? 'amber' : 'emerald' },
          { label: 'Valorisation stock', value: formatCurrency(stockValuation), tone: 'emerald' },
          { label: 'Budget réappro estimé', value: formatCurrency(restockBudget), tone: restockBudget > 0 ? 'amber' : 'blue' },
        ],
        actionButtons: [{ label: 'Ouvrir la Gestion de stock', targetTab: 'stock' }],
      },
    };
  }

  // I. Dépenses
  if (/\b(depense|depenses|depensees|decaissement|decaissements|sortie|sorties|charge|charges|frais|fournisseur)\b/.test(cleanAlpha)) {
    return {
      globalSnapshot,
      intent: {
        executedTool: 'Source : Livre des comptes & Décaissements',
        intentSummary: 'Analyse des sorties de caisse et intervenants.',
        focusedData: { depensesRecentes: globalSnapshot.depensesRecentes, totalSortiesGlobalFCFA: globalLedger.totalOut, totalSortiesMoisFCFA: monthLedger.totalOut },
        kpiCards: [
          { label: 'Dépenses (Global)', value: formatCurrency(globalLedger.totalOut), tone: 'amber' },
          { label: 'Dépenses (Mois)', value: formatCurrency(monthLedger.totalOut), tone: 'rose' },
          { label: 'Nb décaissements', value: `${expenses.length}`, tone: 'blue' },
          { label: 'Trésorerie nette', value: formatCurrency(globalLedger.netTreasury), tone: globalLedger.netTreasury >= 0 ? 'blue' : 'rose' },
        ],
        actionButtons: [{ label: 'Ouvrir le Livre des comptes', targetTab: 'ledger' }],
      },
    };
  }

  // J. Top Clients & Équipe
  if (/\b(meilleur|meilleurs|top client|top clients|classement|palmares|performance|operateur|equipe|paul|sarah|christ)\b/.test(cleanAlpha)) {
    const bestClient = topClients[0];
    const bestOp = teamPerformance[0];
    return {
      globalSnapshot,
      intent: {
        executedTool: 'Source : Palmarès clients & Activité équipe',
        intentSummary: 'Classement des clients et performance commerciale des opérateurs.',
        focusedData: { topClients, equipe: teamPerformance },
        kpiCards: [
          { label: 'Meilleur client', value: bestClient ? bestClient.clientName : '—', tone: 'emerald' },
          { label: 'CA meilleur client', value: bestClient ? formatCurrency(bestClient.totalRevenueFCFA) : '0 FCFA', tone: 'blue' },
          { label: 'Top collaborateur', value: bestOp ? bestOp.name : '—', tone: 'emerald' },
          { label: 'CA top collaborateur', value: bestOp ? formatCurrency(bestOp.totalRevenueFCFA) : '0 FCFA', tone: 'blue' },
        ],
        actionButtons: [
          { label: 'Voir les Clients', targetTab: 'clients' },
          { label: 'Tableau de bord', targetTab: 'dashboard' },
        ],
      },
    };
  }

  // K. Bilan financier général / Question libre alimentée par les données réelles
  return {
    globalSnapshot,
    intent: {
      executedTool: 'Source : Livre des comptes & Trésorerie en direct',
      intentSummary: 'Question financière ou analytique générale traitée sur les comptes réels.',
      focusedData: { finances: globalSnapshot.finances },
      kpiCards: [
        { label: 'CA encaissé (Global)', value: formatCurrency(globalRevenue), tone: 'emerald' },
        { label: 'Trésorerie nette', value: formatCurrency(globalLedger.netTreasury), tone: globalLedger.netTreasury >= 0 ? 'blue' : 'rose' },
        { label: 'Entrées (Mois)', value: formatCurrency(monthLedger.totalIn), tone: 'emerald' },
        { label: 'Sorties (Mois)', value: formatCurrency(monthLedger.totalOut), tone: 'amber' },
      ],
      actionButtons: [
        { label: 'Ouvrir le Livre des comptes', targetTab: 'ledger' },
        { label: 'Voir les factures à encaisser', targetTab: 'invoices', filterPayload: { statusFilter: 'unpaid_any' } },
      ],
    },
  };
}

function isNetworkFailureError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string; code?: string; cause?: { code?: string } };
  const msg = String(e.message || '').toLowerCase();
  const code = String(e.code || e.cause?.code || '').toUpperCase();
  // Une coupure réseau RÉELLE uniquement (DNS, connexion refusée, réseau injoignable).
  // Un timeout (AbortError) ou une erreur HTTP 5xx n'est PAS une absence de connexion Internet.
  if (e.name === 'AbortError') return false;
  const OFFLINE_CODES = ['ENOTFOUND', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'EAI_AGAIN'];
  if (OFFLINE_CODES.includes(code)) return true;
  // undici enveloppe toute erreur dans « TypeError: fetch failed » : si la cause porte un code
  // transitoire connu (ECONNRESET, ETIMEDOUT, UND_ERR_*), ce n'est PAS une coupure Internet.
  if (code) return false;
  return /fetch failed|failed to fetch|networkerror|network request failed|enotfound|econnrefused|enetunreach|ehostunreach/i.test(msg);
}

function isTimeoutError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { name?: string; message?: string; code?: string; cause?: { code?: string } };
  // Timeout ou erreur de transport transitoire (ECONNRESET, UND_ERR_*, fetch failed avec cause connue)
  return (
    e.name === 'AbortError' ||
    e.name === 'TimeoutError' ||
    Boolean(e.code || e.cause?.code) ||
    /timeout|timed out|fetch failed/i.test(String(e.message || ''))
  );
}

// ── Résilience : retry avec backoff exponentiel + jitter ───────────────────
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const LLM_MAX_ATTEMPTS = 4; // 1 appel initial + 3 réessais par modèle
const LLM_ATTEMPT_TIMEOUT_MS = 15_000; // timeout par tentative
const LLM_TOTAL_DEADLINE_MS = 30_000; // plafond global (tous modèles confondus)
const LLM_BACKOFF_BASE_MS = process.env.NODE_ENV === 'test' ? 1 : 800;
const LLM_BACKOFF_MAX_MS = 8_000;

// Réponses 429 dont le quota est épuisé (journalier / délai trop long) : inutile de réessayer
const quotaExhaustedResponses = new WeakSet<object>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** `Retry-After` : secondes entières OU date HTTP (RFC 9110 §10.2.3). Retourne des ms ou null. */
function parseRetryAfterMs(header?: string | null): number | null {
  if (!header) return null;
  const trimmed = header.trim();
  const seconds = Number(trimmed);
  if (trimmed !== '' && Number.isFinite(seconds)) return seconds > 0 ? seconds * 1000 : null;
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    const delta = dateMs - Date.now();
    return delta > 0 ? delta : null;
  }
  return null;
}

function computeBackoffMs(attempt: number, retryAfterHeader?: string | null): number {
  const retryAfterMs = parseRetryAfterMs(retryAfterHeader);
  if (retryAfterMs !== null) return Math.min(retryAfterMs, LLM_BACKOFF_MAX_MS);
  const exp = Math.min(LLM_BACKOFF_MAX_MS, LLM_BACKOFF_BASE_MS * 2 ** attempt);
  return Math.round(exp / 2 + Math.random() * (exp / 2)); // "equal jitter"
}

/**
 * Détecte un 429 de quota épuisé : statut RESOURCE_EXHAUSTED avec quota « PerDay »,
 * ou délai de reprise (`retryDelay` / `Retry-After`) supérieur au plafond de backoff.
 */
async function isQuotaExhausted(res: Response): Promise<boolean> {
  if (res.status !== 429) return false;
  const retryAfterMs = parseRetryAfterMs(res.headers?.get?.('retry-after'));
  if (retryAfterMs !== null && retryAfterMs > LLM_BACKOFF_MAX_MS) return true;
  try {
    if (typeof res.clone !== 'function') return false;
    const raw = await res.clone().text();
    if (/PerDay/i.test(raw)) return true;
    const delay = raw.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/);
    return Boolean(delay && Number(delay[1]) * 1000 > LLM_BACKOFF_MAX_MS);
  } catch {
    return false;
  }
}

/**
 * fetch résilient : réessaie sur 429/5xx et sur erreurs réseau/timeouts transitoires.
 * Retourne la dernière Response (même en 5xx) ou lève la dernière erreur réseau.
 */
async function fetchWithRetry(
  url: string,
  init: Omit<RequestInit, 'signal'>,
  deadlineAt: number
): Promise<Response> {
  let lastError: unknown;
  let lastResponse: Response | undefined;

  for (let attempt = 0; attempt < LLM_MAX_ATTEMPTS; attempt++) {
    if (Date.now() >= deadlineAt) break;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), LLM_ATTEMPT_TIMEOUT_MS);
    try {
      const res = await fetch(url, { ...init, signal: controller.signal });
      if (!RETRYABLE_STATUS.has(res.status)) return res;
      lastResponse = res;
      lastError = undefined;
      // Quota épuisé : réessayer est inutile, on rend la main immédiatement
      if (await isQuotaExhausted(res)) {
        quotaExhaustedResponses.add(res);
        return res;
      }
      if (attempt < LLM_MAX_ATTEMPTS - 1) {
        await sleep(computeBackoffMs(attempt, res.headers?.get?.('retry-after')));
      }
    } catch (err: unknown) {
      lastError = err;
      lastResponse = undefined;
      if (attempt < LLM_MAX_ATTEMPTS - 1) {
        await sleep(computeBackoffMs(attempt));
      }
    } finally {
      clearTimeout(timer);
    }
  }

  if (lastResponse) return lastResponse;
  throw lastError ?? Object.assign(new Error('Délai global dépassé (timed out)'), { name: 'TimeoutError' });
}

async function callCloudLlm(
  creds: LlmCredentials,
  systemPrompt: string,
  userPrompt: string,
  history: CopilotHistoryMessage[]
): Promise<{ text?: string; errorCode?: CopilotErrorCode; errorMessage?: string }> {
  const recentHistory = history.slice(-8);
  const deadlineAt = Date.now() + LLM_TOTAL_DEADLINE_MS;

  const unavailable = (providerLabel: string, status?: number) => ({
    errorCode: 'SERVICE_UNAVAILABLE' as const,
    errorMessage: `Le service ${providerLabel} est momentanément surchargé${status ? ` (HTTP ${status})` : ''}. Plusieurs tentatives automatiques ont été effectuées : votre connexion Internet est active, veuillez réessayer dans quelques instants.`,
  });

  try {
    if (creds.provider === 'gemini') {
      const cleanKey = creds.apiKey.trim();
      // Modèle cible configuré (ex: 'gemini-3.8-flash' ou alias permanent 'gemini-flash-latest')
      const preferredModel = (creds.model || 'gemini-3.8-flash').trim();
      const candidateModels = Array.from(
        new Set([preferredModel, 'gemini-flash-latest', 'gemini-2.0-flash', 'gemini-1.5-flash'])
      );

      const formattedHistory = recentHistory.length > 0
        ? recentHistory.map((m) => `${m.role === 'assistant' ? 'Assistant' : 'Utilisateur'}: ${m.content}`).join('\n')
        : 'Aucun';
      const promptText = `Système: ${systemPrompt}\n\nHistorique:\n${formattedHistory}\n\nUtilisateur: ${userPrompt}`;
      const body = JSON.stringify({
        contents: [{ parts: [{ text: promptText }] }],
        generationConfig: { temperature: 0.25, maxOutputTokens: 800 },
      });

      let lastTransientStatus: number | undefined;
      let lastTransientError: unknown;

      for (let i = 0; i < candidateModels.length; i++) {
        const model = candidateModels[i];
        const isLastModel = i === candidateModels.length - 1;

        // Endpoint REST officiel conforme Google Generative Language v1beta.
        // R5 : la clé passe UNIQUEMENT par l'en-tête `x-goog-api-key` (référence officielle de l'API Gemini, § Authentication),
        // jamais dans l'adresse, qu'une erreur réseau pourrait recopier dans un message renvoyé au client.
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

        let res: Response;
        try {
          res = await fetchWithRetry(
            endpoint,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cleanKey },
              body,
            },
            deadlineAt
          );
        } catch (err: unknown) {
          // Échec réseau/timeout persistant après réessais : on tente le modèle suivant
          lastTransientError = err;
          lastTransientStatus = undefined;
          if (!isLastModel && Date.now() < deadlineAt && !isNetworkFailureError(err)) continue;
          throw err;
        }

        // Modèle introuvable (404) → modèle de repli suivant
        if (res.status === 404) {
          if (!isLastModel) continue;
          return {
            errorCode: 'LLM_ERROR',
            errorMessage: `Le service d'IA ne propose plus le modèle demandé (HTTP 404 : ${candidateModels.join(', ')}). Contactez le support.`,
          };
        }

        if (res.status === 401 || res.status === 403) {
          return {
            errorCode: 'API_KEY_REQUIRED',
            errorMessage: "Le service d'IA refuse la clé de cet ordinateur (invalide ou expirée). Contactez le support pour la renouveler. (GEMINI_API_KEY)",
          };
        }

        // 429 / 5xx persistants après backoff : panne du service tiers (≠ absence d'Internet)
        if (RETRYABLE_STATUS.has(res.status)) {
          lastTransientStatus = res.status;
          lastTransientError = undefined;
          if (!isLastModel && Date.now() < deadlineAt) continue; // chaque modèle a son propre quota
          if (quotaExhaustedResponses.has(res)) {
            return {
              errorCode: 'SERVICE_UNAVAILABLE',
              errorMessage:
                "Le quota d'utilisation du service IA est épuisé pour le moment (HTTP 429). Votre connexion Internet est active : réessayez plus tard ou vérifiez le quota de votre clé API.",
            };
          }
          return unavailable('Gemini', res.status);
        }

        if (!res.ok) {
          return {
            errorCode: 'LLM_ERROR',
            errorMessage: `Le service d'IA a répondu par une erreur (HTTP ${res.status}). Réessayez dans quelques instants.`,
          };
        }

        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (!text) {
          return {
            errorCode: 'LLM_ERROR',
            errorMessage: "Le service d'IA n'a pas donné de réponse. Reformulez votre question.",
          };
        }
        return { text };
      }

      if (lastTransientError) throw lastTransientError;
      return unavailable('Gemini', lastTransientStatus);
    }

    // Fournisseur OpenAI compatible
    const res = await fetchWithRetry(
      'https://api.openai.com/v1/chat/completions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${creds.apiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            { role: 'system', content: systemPrompt },
            ...recentHistory.map((m) => ({ role: m.role, content: m.content })),
            { role: 'user', content: userPrompt },
          ],
          temperature: 0.25,
          max_tokens: 700,
        }),
      },
      deadlineAt
    );

    if (res.status === 401 || res.status === 403) {
      return {
        errorCode: 'API_KEY_REQUIRED',
        errorMessage: "Le service d'IA refuse la clé de cet ordinateur (invalide ou expirée). Contactez le support pour la renouveler. (OPENAI_API_KEY)",
      };
    }
    if (RETRYABLE_STATUS.has(res.status)) return unavailable('OpenAI', res.status);
    if (!res.ok) {
      return {
        errorCode: 'LLM_ERROR',
        errorMessage: `Le service d'IA a répondu par une erreur (HTTP ${res.status}). Réessayez dans quelques instants.`,
      };
    }

    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = json?.choices?.[0]?.message?.content?.trim();
    if (!text) {
      return {
        errorCode: 'LLM_ERROR',
        errorMessage: "Le service d'IA n'a pas donné de réponse. Reformulez votre question.",
      };
    }
    return { text };
  } catch (err: unknown) {
    if (isNetworkFailureError(err)) {
      return {
        errorCode: 'OFFLINE_REQUIRED',
        errorMessage: 'Impossible de joindre le serveur IA. Veuillez vérifier votre connexion Internet.',
      };
    }
    if (isTimeoutError(err)) {
      return {
        errorCode: 'SERVICE_UNAVAILABLE',
        errorMessage: "Le service IA met trop de temps à répondre. Votre connexion Internet est active : veuillez réessayer dans quelques instants.",
      };
    }
    return {
      errorCode: 'LLM_ERROR',
      errorMessage: redactAiKeys(getErrorMessage(err, 'Erreur lors de la communication avec le serveur IA.')),
    };
  }
}

/**
 * Agent IA Cloud « Facturier Copilot » (Online-Only + RAG SQLite Temps Réel) :
 * Extrait le contexte exact depuis SQLite et interroge obligatoirement le LLM Cloud.
 * Aucun fallback sur des réponses statiques locales hors-ligne.
 */
export async function askFacturierCopilotAction(
  prompt: string,
  contextTab?: string,
  history: CopilotHistoryMessage[] = []
): Promise<ActionResponse<CopilotResponse>> {
  const startMs = performance.now();
  try {
    const cleanPrompt = (prompt || '').trim();
    if (!cleanPrompt) {
      return { success: false, error: 'Veuillez saisir une question ou sélectionner une suggestion.' };
    }

    const ctx = await resolveCopilotContext();
    if (!ctx) return { success: false, error: COPILOT_AUTH_ERROR };
    const creds = getConfiguredLlmCredentials(ctx.tenantId);

    if (!creds) {
      return {
        success: true,
        data: {
          id: crypto.randomUUID(),
          errorCode: 'API_KEY_REQUIRED',
          answerMarkdown:
            "Le Copilot n'est pas activé sur cet ordinateur : la clé du service d'IA n'est pas installée. Contactez le support pour l'activer ; le reste de l'application fonctionne normalement. (GEMINI_API_KEY)",
          executedTool: undefined,
          executionTimeMs: Math.max(1, Math.round(performance.now() - startMs)),
        },
      };
    }

    const cleanAlpha = toCleanAlphaText(cleanPrompt);
    const { globalSnapshot, intent } = extractRagContextAndArtifacts(ctx, cleanPrompt, cleanAlpha, contextTab);

    const companyInfo = globalSnapshot.entreprise as { companyName: string; tvaRate: number; cssRate: number; tpsRate: number };
    const systemPrompt = [
      `Tu es **Facturier Copilot**, assistant intelligent de pilotage financier et commercial travaillant pour l'entreprise "${companyInfo.companyName}".`,
      `Règles de calcul applicables : TVA ${companyInfo.tvaRate} %, CSS ${companyInfo.cssRate} %, TPS ${companyInfo.tpsRate} %, devise FCFA (XAF sans décimales), format de dates JJ/MM/AAAA. Les factures validées sont intangibles (toute correction ou annulation s'effectue par note d'avoir).`,
      `CONSIGNES STRICTES :`,
      `1. Réponds de manière conversationnelle, structurée (Markdown clair, puces, montants en gras), précise et directement adaptée à la question exacte de l'utilisateur.`,
      `2. Adopte un vocabulaire sobre, naturel, universel et centré sur le métier. Ne cite pas systématiquement les sigles réglementaires ("DGI Gabon", "OHADA", "SYSCOHADA") à chaque phrase, sauf si l'utilisateur pose explicitement une question sur la législation ou les normes.`,
      `3. N'INVENTE JAMAIS aucun chiffre, client, numéro de facture/devis/avoir ou statistique : utilise EXCLUSIVEMENT les données réelles fournies ci-dessous.`,
      `4. Si c'est une simple salutation ("bonjour", "merci"), reste bref et naturel sans réciter tout le bilan financier.`,
      ``,
      `[CONTEXTE FINANCIER : ${intent.intentSummary}]`,
      `[DONNÉES EN DIRECT DE L'ENTREPRISE]`,
      JSON.stringify(intent.focusedData),
      ``,
      `[SYNTHÈSE COMPTABLE & FINANCIÈRE DE L'ENTREPRISE]`,
      JSON.stringify(globalSnapshot),
    ].join('\n');

    const llmResult = await callCloudLlm(creds, systemPrompt, cleanPrompt, history);

    if (llmResult.errorCode || !llmResult.text) {
      return {
        success: true,
        data: {
          id: crypto.randomUUID(),
          errorCode: llmResult.errorCode || 'OFFLINE_REQUIRED',
          answerMarkdown:
            llmResult.errorMessage || 'Impossible de joindre le serveur IA. Veuillez vérifier votre connexion Internet.',
          executedTool: undefined,
          executionTimeMs: Math.max(1, Math.round(performance.now() - startMs)),
        },
      };
    }

    return {
      success: true,
      data: {
        id: crypto.randomUUID(),
        answerMarkdown: llmResult.text,
        executedTool: intent.executedTool,
        executionTimeMs: Math.max(1, Math.round(performance.now() - startMs)),
        kpiCards: intent.kpiCards,
        actionButtons: intent.actionButtons,
      },
    };
  } catch (error: unknown) {
    if (isNetworkFailureError(error)) {
      return {
        success: true,
        data: {
          id: crypto.randomUUID(),
          errorCode: 'OFFLINE_REQUIRED',
          answerMarkdown: 'Impossible de joindre le serveur IA. Veuillez vérifier votre connexion Internet.',
          executedTool: undefined,
          executionTimeMs: Math.max(1, Math.round(performance.now() - startMs)),
        },
      };
    }
    return {
      success: false,
      error: redactAiKeys(getErrorMessage(error, "Impossible d'exécuter l'assistant Facturier Copilot")),
    };
  }
}
