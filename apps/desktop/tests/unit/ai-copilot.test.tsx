import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as React from 'react';
import { render, screen, fireEvent, waitFor, cleanup, act } from '@testing-library/react';
import '@testing-library/jest-dom';
import db from '@/lib/db';

const { mockGetSession } = vi.hoisted(() => ({
  mockGetSession: vi.fn(),
}));

vi.mock('@/lib/api/auth', () => ({
  getSession: mockGetSession,
}));

vi.mock('@/components/theme-toggle', () => ({
  ThemeToggle: () => <button data-testid="theme-toggle">Theme</button>,
}));

vi.mock('next/dynamic', () => ({
  default: () => () => null,
}));

import {
  askFacturierCopilotAction,
  getCopilotStatusAction,
  getCopilotContextSuggestionsAction,
} from '@/app/actions/ai-copilot.actions';
import { FacturierCopilotDrawer, QUICK_COPILOT_PROMPTS } from '@/components/ai/FacturierCopilotDrawer';
import { TopBar } from '@/components/layout/topbar';

const TENANT_ID = 'tenant-copilot-test';

function clearApiKeysFromEnvAndDb() {
  delete process.env.GEMINI_API_KEY;
  delete process.env.NEXT_PUBLIC_GEMINI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  const cols = (db.prepare('PRAGMA table_info(settings)').all() as Array<{ name: string }>).map((c) => c.name);
  if (cols.includes('geminiApiKey')) {
    db.prepare('UPDATE settings SET geminiApiKey = NULL').run();
  }
}

function seedCopilotDatabase() {
  db.exec(`
    DELETE FROM payments;
    DELETE FROM ledger_entries;
    DELETE FROM credit_note_items;
    DELETE FROM credit_notes;
    DELETE FROM invoice_items;
    DELETE FROM invoices;
    DELETE FROM quote_items;
    DELETE FROM quotes;
    DELETE FROM services;
    DELETE FROM clients;
    DELETE FROM users WHERE id LIKE 'usr-copilot-%';
  `);

  db.prepare(`
    INSERT INTO settings (id, companyName, tvaRate, cssRate, tpsRate)
    VALUES (1, 'Global Maintenance SARL', 18, 1, 9.5)
    ON CONFLICT(id) DO UPDATE SET companyName = 'Global Maintenance SARL', tvaRate = 18, cssRate = 1, tpsRate = 9.5
  `).run();

  clearApiKeysFromEnvAndDb();

  db.prepare(`
    INSERT INTO users (id, username, email, password, name, role, is_active, tenant_id)
    VALUES
      ('usr-copilot-admin', 'christ.apinda', 'christ@gm.ga', 'hash', 'Christ E. K. APINDA', 'admin', 1, ?),
      ('usr-copilot-paul', 'paul.biveghe', 'paul@gm.ga', 'hash', 'Paul BIVEGHE', 'user', 1, ?),
      ('usr-copilot-sarah', 'sarah.obiang', 'sarah@gm.ga', 'hash', 'Sarah OBIANG', 'user', 1, ?),
      ('usr-copilot-marc', 'marc.essono', 'marc@gm.ga', 'hash', 'Marc ESSONO', 'user', 1, ?)
  `).run(TENANT_ID, TENANT_ID, TENANT_ID, TENANT_ID);

  db.prepare(`
    INSERT INTO clients (id, name, email, phone, address, tenant_id)
    VALUES
      ('cli-airtel', 'Airtel Gabon', 'achats@airtel.ga', '+241 07000001', 'Libreville', ?),
      ('cli-setrag', 'SETRAG', 'finance@setrag.ga', '+241 07000002', 'Owendo', ?),
      ('cli-olam', 'Olam Palm Gabon', 'compta@olam.ga', '+241 07000003', 'Kango', ?)
  `).run(TENANT_ID, TENANT_ID, TENANT_ID);

  db.prepare(`
    INSERT INTO services (id, name, stockItemName, unitPrice, trackStock, stockQuantity, minStockAlert, unit, tenant_id)
    VALUES
      ('srv-ext', 'Fourniture Extincteur CO2 5kg', 'Extincteur CO2 5kg', 45000, 1, 2, 5, 'u.', ?),
      ('srv-ria', 'Installation RIA Armoire Incendie', 'RIA Armoire Incendie', 120000, 1, 0, 3, 'u.', ?)
  `).run(TENANT_ID, TENANT_ID);

  db.prepare(`
    INSERT INTO invoices (id, number, clientId, clientName, date, dueDate, subtotal, taxBase, cssAmount, tvaAmount, total, status, created_by, tenant_id)
    VALUES
      ('inv-paid-1', 'FAC-001/GM/2026', 'cli-airtel', 'Airtel Gabon', date('now'), date('now', '+30 days'), 500000, 505000, 5000, 90900, 595900, 'PAID', 'usr-copilot-paul', ?),
      ('inv-overdue-1', 'FAC-042/GM/2026', 'cli-setrag', 'SETRAG', '2026-09-01', '2020-09-15', 300000, 303000, 3000, 54540, 357540, 'UNPAID', 'usr-copilot-sarah', ?),
      ('inv-olam-1', 'FAC-050/GM/2026', 'cli-olam', 'Olam Palm Gabon', '2026-10-10', '2026-12-30', 1000000, 1010000, 10000, 181800, 1191800, 'PARTIALLY_PAID', 'usr-copilot-paul', ?)
  `).run(TENANT_ID, TENANT_ID, TENANT_ID);

  db.prepare(`
    INSERT INTO payments (id, invoiceId, amount, paymentMethod, date, created_by, tenant_id)
    VALUES
      ('pay-1', 'inv-paid-1', 595900, 'Virement', date('now'), 'usr-copilot-paul', ?),
      ('pay-2', 'inv-olam-1', 400000, 'Virement', date('now'), 'usr-copilot-paul', ?)
  `).run(TENANT_ID, TENANT_ID);

  db.prepare(`
    INSERT INTO quotes (id, number, clientId, clientName, date, validUntil, subtotal, total, status, created_by, tenant_id)
    VALUES
      ('quo-olam-1', 'DEV-048/GM/2026', 'cli-olam', 'Olam Palm Gabon', '2026-11-05', '2026-12-05', 250000, 297950, 'EN_ATTENTE', 'usr-copilot-paul', ?)
  `).run(TENANT_ID);

  db.prepare(`
    INSERT INTO credit_notes (id, number, invoiceId, clientId, clientName, date, reason, subtotal, taxBase, cssAmount, tvaAmount, total, status, tenant_id)
    VALUES
      ('cn-open-1', 'AVR-011/GM/2026', 'inv-paid-1', 'cli-olam', 'Olam Palm Gabon', '2026-11-08', 'Remboursement trop-perçu matériel', 100000, 101000, 1000, 18180, 119180, 'open', ?),
      ('cn-open-2', 'AVR-012/GM/2026', 'inv-overdue-1', 'cli-setrag', 'SETRAG', '2026-11-09', 'Retour extincteurs non conformes', 50000, 50500, 500, 9090, 59590, 'open', ?),
      ('cn-applied-1', 'AVR-005/GM/2026', 'inv-paid-1', 'cli-airtel', 'Airtel Gabon', '2026-10-01', 'Ajustement remise', 20000, 20200, 200, 3636, 23836, 'applied', ?)
  `).run(TENANT_ID, TENANT_ID, TENANT_ID);

  db.prepare(`
    INSERT INTO ledger_entries (id, tenant_id, date, type, category, description, amount, paymentMethod, counterparty, created_by)
    VALUES
      ('led-in-1', ?, date('now'), 'IN', 'Ventes', 'Encaissement FAC-001', 995900, 'Virement', 'Airtel Gabon', 'usr-copilot-paul'),
      ('led-out-1', ?, date('now'), 'OUT', 'Fournitures & Matériel', 'Achat consommables atelier', 95900, 'Espèces', 'Quincaillerie Libreville', 'usr-copilot-marc')
  `).run(TENANT_ID, TENANT_ID);
}

describe('Facturier Copilot IA — Online-Only Cloud AI + RAG SQLite', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.clearAllMocks();
    seedCopilotDatabase();
    mockGetSession.mockResolvedValue({
      userId: 'usr-copilot-admin',
      role: 'admin',
      tenantId: TENANT_ID,
    });
    Element.prototype.scrollIntoView = vi.fn();
    Object.defineProperty(window.navigator, 'onLine', {
      value: true,
      writable: true,
      configurable: true,
    });
  });

  afterEach(() => {
    cleanup();
    clearApiKeysFromEnvAndDb();
    globalThis.fetch = originalFetch;
  });

  it('1. DevSecOps & Statut Serveur : retourne API_KEY_REQUIRED avec mention de GEMINI_API_KEY et lit la clé depuis process.env', async () => {
    const initialStatus = await getCopilotStatusAction();
    expect(initialStatus.success).toBe(true);
    if (initialStatus.success) {
      expect(initialStatus.data.hasApiKey).toBe(false);
    }

    const noKeyRes = await askFacturierCopilotAction('Bilan financier');
    expect(noKeyRes.success).toBe(true);
    if (noKeyRes.success) {
      expect(noKeyRes.data.errorCode).toBe('API_KEY_REQUIRED');
      expect(noKeyRes.data.answerMarkdown).toContain("Le Copilot n'est pas activé sur cet ordinateur");
      expect(noKeyRes.data.answerMarkdown).toContain('GEMINI_API_KEY');
    }

    // Configuration sécurisée via variable d'environnement serveur (12-Factor App)
    process.env.GEMINI_API_KEY = 'AIzaSyTestCopilotKey123456';

    const updatedStatus = await getCopilotStatusAction();
    expect(updatedStatus.success).toBe(true);
    if (updatedStatus.success) {
      expect(updatedStatus.data.hasApiKey).toBe(true);
      expect(updatedStatus.data.provider).toBe('gemini');
    }
  });

  it('2. Mode Hors-Ligne serveur : échec réseau retourne OFFLINE_REQUIRED sans aucun texte statique de repli', async () => {
    process.env.GEMINI_API_KEY = 'AIzaSyMockedOfflineTestKey999';
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch')) as unknown as typeof fetch;

    const res = await askFacturierCopilotAction('Bilan trésorerie');
    expect(res.success).toBe(true);
    if (!res.success) return;

    expect(res.data.errorCode).toBe('OFFLINE_REQUIRED');
    expect(res.data.answerMarkdown).toBe(
      'Impossible de joindre le serveur IA. Veuillez vérifier votre connexion Internet.'
    );
    expect(res.data.executedTool).toBeUndefined();
    expect(res.data.kpiCards).toBeUndefined();
  });

  it('3. Mode En Ligne : injecte le RAG SQLite réel dans le prompt LLM Gemini et restitue réponse, KPIs et actions', async () => {
    process.env.GEMINI_API_KEY = 'AIzaSyMockedOnlineKey123456';
    const capturedUrls: string[] = [];
    const capturedBodies: any[] = [];
    const capturedHeaders: Array<Record<string, string>> = [];

    const mockFetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      capturedUrls.push(url);
      capturedHeaders.push((init?.headers || {}) as Record<string, string>);
      const body = JSON.parse(String(init?.body || '{}'));
      capturedBodies.push(body);
      const promptText: string = body?.contents?.[0]?.parts?.[0]?.text || '';

      const reply = promptText.includes('Olam')
        ? 'Olam Palm Gabon cumule **1 191 800 FCFA** facturés dont **400 000 FCFA** déjà payés.'
        : 'Réponse générée par Gemini Cloud à partir de vos données SQLite en temps réel.';

      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: reply }] } }],
        }),
      };
    });
    globalThis.fetch = mockFetch as unknown as typeof fetch;

    // A. Question ciblée sur Olam Palm Gabon avec historique de conversation
    const clientRes = await askFacturierCopilotAction(
      "Quelle est la situation d'Olam Palm Gabon ?",
      'clients',
      [{ role: 'user', content: 'Bonjour' }, { role: 'assistant', content: 'Bonjour ! Comment puis-je vous aider ?' }]
    );
    expect(clientRes.success).toBe(true);
    if (!clientRes.success) return;

    expect(clientRes.data.errorCode).toBeUndefined();
    expect(clientRes.data.executedTool).toBe('Source : Dossier client (Olam Palm Gabon)');
    expect(clientRes.data.answerMarkdown).toContain('1 191 800 FCFA');
    expect(clientRes.data.kpiCards?.some((k) => k.label === 'Reste à payer' && k.value === '791 800 FCFA')).toBe(true);
    expect(clientRes.data.actionButtons?.some((b) => b.filterPayload?.searchQuery === 'Olam Palm Gabon')).toBe(true);

    // Vérifie que les vraies données SQLite et l'historique multi-tours sont injectés dans le prompt LLM
    const fetchBody = capturedBodies[0];
    const promptPayloadText: string = fetchBody?.contents?.[0]?.parts?.[0]?.text || '';
    expect(promptPayloadText).toContain('Global Maintenance SARL');
    expect(promptPayloadText).toContain('Olam Palm Gabon');
    expect(promptPayloadText).toContain('Airtel Gabon');
    expect(promptPayloadText).toContain('FAC-042/GM/2026');
    expect(promptPayloadText).toContain('AVR-011/GM/2026');
    expect(promptPayloadText).toContain('RIA Armoire Incendie');
    expect(promptPayloadText).toContain('Marc ESSONO');
    expect(promptPayloadText).toContain('Bonjour ! Comment puis-je vous aider ?');
    expect(fetchBody.contents.length).toBe(1);
    // R5 (complément de l'ADR-0098) : la clé passe uniquement par l'en-tête x-goog-api-key, jamais dans l'adresse.
    expect(capturedUrls[0]).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent');
    expect(capturedUrls[0]).not.toContain('AIzaSyMockedOnlineKey123456');
    expect(capturedHeaders[0]['x-goog-api-key']).toBe('AIzaSyMockedOnlineKey123456');

    // B. Préparation d'un devis pour Airtel Gabon => prefillDraft exact
    const draftRes = await askFacturierCopilotAction('Préparer un devis pour Airtel Gabon avec 3 extincteurs');
    expect(draftRes.success).toBe(true);
    if (draftRes.success) {
      expect(draftRes.data.executedTool).toBe('Action : Préparation de pièce commerciale');
      const editorBtn = draftRes.data.actionButtons?.find((b) => b.targetTab === 'new-quote');
      expect(editorBtn?.filterPayload?.prefillDraft?.selectedClient?.name).toBe('Airtel Gabon');
      expect(editorBtn?.filterPayload?.prefillDraft?.items[0].quantity).toBe(3);
    }

    // C. Salutation simple => pas de badge d'outil lourd
    const greetRes = await askFacturierCopilotAction('bonjour');
    expect(greetRes.success).toBe(true);
    if (greetRes.success) {
      expect(greetRes.data.executedTool).toBeUndefined();
    }
  });

  it('4. UI Hors-Ligne (navigator.onLine = false) : bloque l envoi et affiche la carte WifiOff', async () => {
    Object.defineProperty(window.navigator, 'onLine', {
      value: false,
      writable: true,
      configurable: true,
    });

    render(
      <FacturierCopilotDrawer
        open={true}
        onOpenChange={vi.fn()}
        contextTab="dashboard"
        onNavigate={vi.fn()}
      />
    );

    expect(screen.getByText('Hors ligne : une connexion Internet est requise.')).toBeInTheDocument();
    expect(screen.getByText("Le Copilot a besoin d'Internet")).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Vérifier la connexion' })).toBeInTheDocument();

    const input = screen.getByPlaceholderText('Connexion Internet requise');
    expect(input).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Envoyer au Copilot' })).toBeDisabled();

    for (const qPrompt of QUICK_COPILOT_PROMPTS) {
      expect(screen.getByText(qPrompt)).toBeDisabled();
    }

    // Reconnexion simulée + clic sur Vérifier la connexion
    process.env.GEMINI_API_KEY = 'AIzaSyReconnectedKey123456';
    Object.defineProperty(window.navigator, 'onLine', {
      value: true,
      writable: true,
      configurable: true,
    });
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Vérifier la connexion' }));
    });

    await waitFor(() => {
      expect(screen.getByText(/Il lit vos factures, votre stock et votre trésorerie/)).toBeInTheDocument();
    });
    expect(screen.queryByTestId('copilot-offline-banner')).not.toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Posez une question/)).not.toBeDisabled();
  });

  it('5. UI En Ligne & TopBar : appelle le LLM avec contexte SQLite et affiche KPIs + actions en 1 clic', async () => {
    process.env.GEMINI_API_KEY = 'AIzaSyUiOnlineTestKey123456';
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: 'Votre trésorerie nette globale atteint **900 000 FCFA** avec **1 facture en retard**.',
                },
              ],
            },
          },
        ],
      }),
    }) as unknown as typeof fetch;

    const onToggleMock = vi.fn();
    render(
      <TopBar
        onCommandOpen={vi.fn()}
        onCopilotToggle={onToggleMock}
        copilotOpen={false}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Ouvrir Facturier Copilot IA/i }));
    expect(onToggleMock).toHaveBeenCalledTimes(1);
    cleanup();

    const onNavigate = vi.fn();
    const onOpenChange = vi.fn();
    render(
      <FacturierCopilotDrawer
        open={true}
        onOpenChange={onOpenChange}
        contextTab="dashboard"
        onNavigate={onNavigate}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/Il lit vos factures, votre stock et votre trésorerie/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Bilan de la trésorerie et des ventes'));

    await waitFor(() => {
      expect(screen.getByText(/Votre trésorerie nette globale atteint/)).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Source : Livre des comptes & Trésorerie en direct/)
    ).toBeInTheDocument();

    const entreeValue = screen.getByText('Entrées (Mois)').nextElementSibling as HTMLElement;
    expect(entreeValue).toHaveTextContent('995 900 FCFA');
    expect(entreeValue.className).toContain('break-words');
    expect(entreeValue.className).not.toContain('truncate');

    fireEvent.click(screen.getByRole('button', { name: /Ouvrir le Livre des comptes/i }));
    expect(onNavigate).toHaveBeenCalledWith('ledger');
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('6. Suggestions dynamiques : getCopilotContextSuggestionsAction renvoie les vraies métadonnées entreprise', async () => {
    const res = await getCopilotContextSuggestionsAction('dashboard');
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.companyName).toBe('Global Maintenance SARL');
      expect(res.data.suggestions.length).toBe(6);
      expect(res.data.suggestions[0]).toBe('Bilan de la trésorerie et des ventes');
      expect(res.data.suggestions.some((s) => s.includes('Factures en retard'))).toBe(true);
      expect(res.data.suggestions.some((s) => s.includes('Stocks critiques'))).toBe(true);
      expect(res.data.suggestions.some((s) => s.includes('Airtel Gabon'))).toBe(true);
      expect(res.data.suggestions[5]).toBe('Calcul des taxes et avoirs');
    }
  });

  it('7. Résilience HTTP 404 : bascule automatiquement de gemini-3.8-flash vers gemini-flash-latest en cas de 404', async () => {
    process.env.GEMINI_API_KEY = 'AIzaSyFallbackKey404';
    const calledModels: string[] = [];

    globalThis.fetch = vi.fn().mockImplementation(async (url: string) => {
      const match = String(url).match(/models\/([^:]+):generateContent/);
      const modelName = match ? match[1] : '';
      calledModels.push(modelName);

      if (modelName === 'gemini-3.8-flash') {
        return {
          ok: false,
          status: 404,
          statusText: 'Not Found',
          json: async () => ({ error: { code: 404, message: 'models/gemini-3.8-flash is not found' } }),
        };
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: 'Réponse réussie via le modèle de secours gemini-flash-latest.' }],
              },
            },
          ],
        }),
      };
    }) as unknown as typeof fetch;

    const res = await askFacturierCopilotAction('Quelle est la situation financière ?', 'dashboard');
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.errorCode).toBeUndefined();
      expect(res.data.answerMarkdown).toContain('gemini-flash-latest');
      expect(calledModels).toEqual(['gemini-3.8-flash', 'gemini-flash-latest']);
    }
  });

  it('8. HTTP 503 transitoire : réessai avec backoff puis succès, sans basculer en hors-ligne', async () => {
    process.env.GEMINI_API_KEY = 'AIzaSyRetry503';
    let calls = 0;
    globalThis.fetch = vi.fn().mockImplementation(async () => {
      calls += 1;
      if (calls <= 2) {
        return { ok: false, status: 503, headers: new Headers(), json: async () => ({}) };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({ candidates: [{ content: { parts: [{ text: 'Réponse après réessais.' }] } }] }),
      };
    }) as unknown as typeof fetch;

    const res = await askFacturierCopilotAction('Bilan global ?', 'dashboard');
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.errorCode).toBeUndefined();
      expect(res.data.answerMarkdown).toBe('Réponse après réessais.');
      expect(calls).toBe(3);
    }
  });

  it('9. HTTP 503 persistant : SERVICE_UNAVAILABLE (et non OFFLINE_REQUIRED)', async () => {
    process.env.GEMINI_API_KEY = 'AIzaSyPersistent503';
    globalThis.fetch = vi.fn().mockImplementation(async () => ({
      ok: false,
      status: 503,
      headers: new Headers(),
      json: async () => ({}),
    })) as unknown as typeof fetch;

    const res = await askFacturierCopilotAction('Bilan global ?', 'dashboard');
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.errorCode).toBe('SERVICE_UNAVAILABLE');
      expect(res.data.answerMarkdown).toContain('connexion Internet est active');
    }
  });

  it('10. Timeout (AbortError) : SERVICE_UNAVAILABLE et non Hors-ligne', async () => {
    process.env.GEMINI_API_KEY = 'AIzaSyTimeout';
    globalThis.fetch = vi.fn().mockRejectedValue(
      Object.assign(new Error('The operation was aborted'), { name: 'AbortError' })
    ) as unknown as typeof fetch;

    const res = await askFacturierCopilotAction('Bilan global ?', 'dashboard');
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.errorCode).toBe('SERVICE_UNAVAILABLE');
    }
  });

  it('10b. Classification : DNS/refus de connexion = OFFLINE_REQUIRED ; ECONNRESET/ETIMEDOUT enveloppés par fetch failed = SERVICE_UNAVAILABLE', async () => {
    process.env.GEMINI_API_KEY = 'AIzaSyClassif';
    const mk = (code: string) =>
      Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(code), { code }) });

    globalThis.fetch = vi.fn().mockRejectedValue(mk('ENOTFOUND')) as unknown as typeof fetch;
    const dns = await askFacturierCopilotAction('Bilan ?', 'dashboard');
    expect(dns.success && dns.data.errorCode).toBe('OFFLINE_REQUIRED');

    globalThis.fetch = vi.fn().mockRejectedValue(mk('ECONNRESET')) as unknown as typeof fetch;
    const reset = await askFacturierCopilotAction('Bilan ?', 'dashboard');
    expect(reset.success && reset.data.errorCode).toBe('SERVICE_UNAVAILABLE');
  });

  it('10c. Quota 429 journalier épuisé : aucun réessai inutile (1 appel par modèle) et message dédié', async () => {
    process.env.GEMINI_API_KEY = 'AIzaSyQuota';
    let calls = 0;
    const body = JSON.stringify({
      error: {
        code: 429,
        status: 'RESOURCE_EXHAUSTED',
        details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }],
      },
    });
    globalThis.fetch = vi.fn().mockImplementation(async () => {
      calls += 1;
      return new Response(body, { status: 429, headers: { 'Content-Type': 'application/json' } });
    }) as unknown as typeof fetch;

    const res = await askFacturierCopilotAction('Bilan ?', 'dashboard');
    expect(res.success).toBe(true);
    if (res.success) {
      expect(res.data.errorCode).toBe('SERVICE_UNAVAILABLE');
      expect(res.data.answerMarkdown).toContain('quota');
    }
    expect(calls).toBe(4); // 4 modèles × 1 tentative (pas de backoff sur quota épuisé)
  });

  it('10d. Retry-After au format date HTTP : réessai puis succès', async () => {
    process.env.GEMINI_API_KEY = 'AIzaSyRetryDate';
    let calls = 0;
    globalThis.fetch = vi.fn().mockImplementation(async () => {
      calls += 1;
      if (calls === 1) {
        return new Response('{}', {
          status: 503,
          headers: { 'Retry-After': new Date(Date.now() + 20).toUTCString() },
        });
      }
      return new Response(
        JSON.stringify({ candidates: [{ content: { parts: [{ text: 'OK après Retry-After date.' }] } }] }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as unknown as typeof fetch;

    const res = await askFacturierCopilotAction('Bilan ?', 'dashboard');
    expect(res.success && res.data.answerMarkdown).toBe('OK après Retry-After date.');
    expect(calls).toBe(2);
  });

  it('11. UI : un 503 persistant affiche la bannière orange sans verrouiller la saisie ni les suggestions', async () => {
    process.env.GEMINI_API_KEY = 'AIzaSyUi503';
    globalThis.fetch = vi.fn().mockImplementation(async () => ({
      ok: false,
      status: 503,
      headers: new Headers(),
      json: async () => ({}),
    })) as unknown as typeof fetch;

    render(
      <FacturierCopilotDrawer open={true} onOpenChange={vi.fn()} contextTab="dashboard" onNavigate={vi.fn()} />
    );
    await waitFor(() => {
      expect(screen.getByText(/Il lit vos factures, votre stock et votre trésorerie/)).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Bilan de la trésorerie et des ventes'));

    await waitFor(() => {
      expect(screen.getByTestId('copilot-service-banner')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('copilot-offline-banner')).not.toBeInTheDocument();
    expect(screen.getByText('Le service est momentanément surchargé.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Reposer la dernière question/i })).toBeEnabled();
    expect(screen.getByPlaceholderText(/Posez une question/)).toBeEnabled();
    // Les suggestions sont celles d'une nouvelle conversation : repartir de zéro les rend, cliquables.
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle conversation' }));
    expect(screen.getByRole('button', { name: 'Bilan de la trésorerie et des ventes' })).toBeEnabled();
  });
});
