/**
 * R5 (complément de l'ADR-0098) — la clé d'IA ne sort pas du serveur :
 *  - l'extrait masqué de la clé n'est renvoyé qu'à l'administrateur ; l'opérateur, qui n'a plus accès au Copilot
 *    jusqu'à la validation de BD-02 (M3), est refusé sans aucune information sur la clé ;
 *  - la variable `NEXT_PUBLIC_GEMINI_API_KEY`, intégrée par Next au JavaScript client, n'est jamais lue (M3) ;
 *  - aucun message renvoyé au client ne contient la clé, brute ou encodée ;
 *  - un éventuel champ `geminiApiKey` des paramètres n'est jamais renvoyé par getSettings.
 * Base de test en mémoire, session simulée, aucun appel réseau.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import db from '@/lib/db';
import * as authApi from '@/lib/api/auth';
import { getCopilotStatusAction } from '@/app/actions/ai-copilot.actions';
import { getSettings } from '@/app/actions/settings.actions';
import { redactSecrets } from '@/lib/utils/redact-secrets';

vi.mock('@/lib/api/auth', () => ({ getSession: vi.fn() }));

const TENANT = 'tenant-r5';
const KEY = 'AIzaSyFictiveR5Key-0123456789';
const ADMIN = { userId: 'admin-r5', name: 'Admin R5', role: 'admin', tenantId: TENANT };
const OPERATOR = { userId: 'op-r5', name: 'Opérateur R5', role: 'user', tenantId: TENANT };
const actAs = (s: typeof ADMIN) => vi.mocked(authApi.getSession).mockResolvedValue(s as never);

beforeEach(() => {
  db.prepare('DELETE FROM users').run();
  db.prepare(`INSERT INTO users (id, username, password, name, email, role, is_active, tenant_id) VALUES
    ('admin-r5', 'admin_r5', 'hash', 'Admin R5', 'admin@r5.test', 'admin', 1, '${TENANT}'),
    ('op-r5', 'op_r5', 'hash', 'Opérateur R5', 'op@r5.test', 'user', 1, '${TENANT}')`).run();
  delete process.env.OPENAI_API_KEY;
  process.env.GEMINI_API_KEY = KEY;
});

afterEach(() => {
  delete process.env.GEMINI_API_KEY;
  delete process.env.NEXT_PUBLIC_GEMINI_API_KEY;
});

describe('R5 — statut du Copilot', () => {
  it("l'opérateur est refusé (Copilot réservé à l'administrateur jusqu'à BD-02), sans aucun extrait de la clé", async () => {
    actAs(OPERATOR);
    const res = await getCopilotStatusAction();
    expect(res.success).toBe(false);
    expect(res).not.toHaveProperty('data');
    const json = JSON.stringify(res);
    expect(json).not.toContain(KEY);
    expect(json).not.toContain(KEY.slice(0, 4));
    expect(json).not.toContain(KEY.slice(-4));
  });

  it("l'administrateur reçoit l'extrait masqué (jamais la clé entière) pour reconnaître la clé en place", async () => {
    actAs(ADMIN);
    const res = await getCopilotStatusAction();
    expect(res.success).toBe(true);
    if (!res.success) return;
    expect(res.data.maskedKey).toBe(`${KEY.slice(0, 4)}••••${KEY.slice(-4)}`);
    expect(JSON.stringify(res)).not.toContain(KEY);
  });

  it('sans session : refus, sans information sur la clé', async () => {
    vi.mocked(authApi.getSession).mockResolvedValue(null as never);
    const res = await getCopilotStatusAction();
    expect(res.success).toBe(false);
    expect(JSON.stringify(res)).not.toContain(KEY.slice(0, 4));
  });
});

describe('M3 — aucune clé lue depuis une variable publique', () => {
  it('NEXT_PUBLIC_GEMINI_API_KEY seule : aucun service configuré', async () => {
    delete process.env.GEMINI_API_KEY;
    process.env.NEXT_PUBLIC_GEMINI_API_KEY = KEY;
    actAs(ADMIN);
    const res = await getCopilotStatusAction();
    expect(res.success).toBe(true);
    if (!res.success) return;
    expect(res.data.hasApiKey).toBe(false);
    expect(JSON.stringify(res)).not.toContain(KEY.slice(0, 4));
  });
});

describe('R5 — masquage des clés dans les messages', () => {
  it('remplace la clé brute et sa forme encodée pour une adresse', () => {
    const key = 'sk-test/ABC+def=123456';
    const msg = `request to https://exemple.test/v1?key=${encodeURIComponent(key)} failed; header ${key}`;
    const out = redactSecrets(msg, [key]);
    expect(out).not.toContain(key);
    expect(out).not.toContain(encodeURIComponent(key));
    expect(out).toContain('••••');
  });

  it('ignore les valeurs absentes ou trop courtes pour être une clé', () => {
    expect(redactSecrets('Erreur HTTP 500 sur gemini', [undefined, null, '', 'abc'])).toBe('Erreur HTTP 500 sur gemini');
  });
});

describe('R5 — getSettings ne renvoie aucune clé d’IA', () => {
  it('un champ geminiApiKey présent dans la ligne des paramètres est retiré de la réponse', async () => {
    const cols = (db.prepare('PRAGMA table_info(settings)').all() as Array<{ name: string }>).map((c) => c.name);
    // La colonne n'existe dans aucune migration : on la crée seulement dans la base de test en mémoire.
    if (!cols.includes('geminiApiKey')) db.prepare('ALTER TABLE settings ADD COLUMN geminiApiKey TEXT').run();
    db.prepare('DELETE FROM settings').run();
    db.prepare(`INSERT INTO settings (id, companyName, tvaRate, tpsRate, cssRate, invoicePrefix, quotePrefix, companyCode, geminiApiKey)
      VALUES (1, 'Société R5', 18, 9.5, 1, 'FAC', 'DEV', 'TST', ?)`).run(KEY);
    actAs(ADMIN);
    const res = await getSettings();
    expect(res.success).toBe(true);
    expect(JSON.stringify(res)).not.toContain(KEY);
  });
});
