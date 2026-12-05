/**
 * Module centralisé de gestion des variables d'environnement serveur (12-Factor App / DevSecOps).
 * Strictement server-side : protège les identifiants SMTP et clés API IA de toute fuite côté client.
 */

import db from '@/lib/db';

export interface SmtpServerConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
  secure: boolean;
  isConfigured: boolean;
}

export interface AiServerConfig {
  geminiApiKey: string;
  geminiModel: string;
  openaiApiKey: string;
  hasApiKey: boolean;
  activeProvider: 'gemini' | 'openai' | null;
}

export interface ServerEnv {
  smtp: SmtpServerConfig;
  ai: AiServerConfig;
}

function getFallbackFromDatabase(): {
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpSecure?: number | boolean;
  smtpFromEmail?: string;
  email?: string;
  geminiApiKey?: string;
} {
  try {
    const row = db.prepare('SELECT * FROM settings WHERE id = 1 LIMIT 1').get() as Record<string, unknown> | undefined;
    if (!row) return {};
    return {
      smtpHost: typeof row.smtpHost === 'string' ? row.smtpHost : undefined,
      smtpPort: typeof row.smtpPort === 'number' ? row.smtpPort : undefined,
      smtpUser: typeof row.smtpUser === 'string' ? row.smtpUser : undefined,
      smtpPass: typeof row.smtpPass === 'string' ? row.smtpPass : undefined,
      smtpSecure: typeof row.smtpSecure === 'boolean' || typeof row.smtpSecure === 'number' ? row.smtpSecure : undefined,
      smtpFromEmail: typeof row.smtpFromEmail === 'string' ? row.smtpFromEmail : undefined,
      email: typeof row.email === 'string' ? row.email : undefined,
      geminiApiKey: typeof row.geminiApiKey === 'string' ? row.geminiApiKey : undefined,
    };
  } catch {
    return {};
  }
}

/**
 * Récupère l'ensemble des configurations sensibles du serveur avec fallback base SQLite transparent.
 */
export function getServerEnv(): ServerEnv {
  if (typeof window !== 'undefined' && process.env.NODE_ENV !== 'test') {
    throw new Error('getServerEnv ne peut être invoqué que dans un environnement serveur Node.js');
  }

  const dbFallback = getFallbackFromDatabase();

  // 1. SMTP Configuration
  const envHost = (process.env.SMTP_HOST || process.env.MAIL_HOST || '').trim();
  const host = envHost || dbFallback.smtpHost || '';

  const envPortStr = process.env.SMTP_PORT || process.env.MAIL_PORT;
  const port = envPortStr ? Number(envPortStr) : (dbFallback.smtpPort || 587);

  const envUser = (process.env.SMTP_USER || process.env.MAIL_USER || '').trim();
  const user = envUser || dbFallback.smtpUser || '';

  const envPass = (process.env.SMTP_PASS || process.env.SMTP_PASSWORD || process.env.MAIL_PASS || '').trim();
  const pass = envPass || dbFallback.smtpPass || '';

  const envSecure = process.env.SMTP_SECURE;
  const secure = envSecure !== undefined
    ? envSecure === 'true' || envSecure === '1'
    : (Boolean(dbFallback.smtpSecure) || port === 465);

  const envFrom = (process.env.SMTP_FROM || process.env.SMTP_FROM_EMAIL || process.env.MAIL_FROM || '').trim();
  const from = envFrom || dbFallback.smtpFromEmail || dbFallback.email || user || '';

  const isSmtpConfigured = Boolean(host && user && pass);

  // 2. AI Copilot Configuration
  // Seule la variable serveur est lue : une variable `NEXT_PUBLIC_*` est intégrée par Next au JavaScript envoyé au
  // navigateur, elle ne doit jamais porter un secret (audit 05, P2-9). `NEXT_PUBLIC_GEMINI_API_KEY` est ignorée.
  const envGemini = (process.env.GEMINI_API_KEY || '').trim();
  const geminiApiKey = envGemini || (dbFallback.geminiApiKey || '').trim();
  const geminiModel = (process.env.GEMINI_MODEL || 'gemini-3.8-flash').trim();

  const openaiApiKey = (process.env.OPENAI_API_KEY || '').trim();

  let activeProvider: 'gemini' | 'openai' | null = null;
  if (geminiApiKey) {
    activeProvider = 'gemini';
  } else if (openaiApiKey) {
    activeProvider = 'openai';
  }

  const hasAiKey = Boolean(geminiApiKey || openaiApiKey);

  return {
    smtp: {
      host,
      port,
      user,
      pass,
      from,
      secure,
      isConfigured: isSmtpConfigured,
    },
    ai: {
      geminiApiKey,
      geminiModel,
      openaiApiKey,
      hasApiKey: hasAiKey,
      activeProvider,
    },
  };
}
