"use server";

import { getSession } from '@/lib/api/auth';
import { logAudit } from '@/lib/api/audit';
import { peekNextNumber } from '@/lib/api/numbering';
import { resolveActiveTenantId } from '@/lib/api/tenant';
import db from '@/lib/db';
import { SettingsRepository } from '@/lib/repositories/SettingsRepository';
import { settingsSchema } from '@/lib/validations';
import { companyIdentifierErrors, completeAccountNumber } from '@/lib/utils/company-identifiers';
import type { SettingsUpdateRequest, DbSettings } from '@/lib/types/api';
import type { ActionResponse } from '@/lib/types/api';
import { getErrorMessage } from '@/lib/utils/action-error';
import { Permissions } from '@/lib/permissions';

/**
 * Paramètres renvoyés à l'interface (SEC-06, lot L1, ADR-0098) : aucun secret n'est jamais renvoyé, quel que
 * soit le rôle. Le mot de passe SMTP est remplacé par l'indicateur `smtpPassConfigured`. Il reste utilisable
 * côté serveur (envoi, test de connexion) via `getServerEnv`.
 */
function toPublicSettings(row: DbSettings): DbSettings {
  const { smtpPass, ...rest } = row;
  // R5 (complément de l'ADR-0098) : `lib/env.ts` lit une éventuelle colonne `geminiApiKey` ; si elle existe un jour,
  // elle ne doit pas plus sortir du serveur que le mot de passe SMTP.
  delete (rest as Record<string, unknown>).geminiApiKey;
  return { ...rest, smtpPassConfigured: typeof smtpPass === 'string' && smtpPass.length > 0 };
}

export async function getSettings(): Promise<ActionResponse<DbSettings>> {
  try {
    const session = await getSession();
    if (!session || !Permissions.viewCompanySettings(session.role)) {
      return { success: false, error: 'Forbidden' };
    }

    const settings = db.prepare('SELECT * FROM settings WHERE id = 1').get() as DbSettings | undefined;
    if (!settings) {
      return { success: false, error: 'Settings not found' };
    }
    return { success: true, data: toPublicSettings(settings) };
  } catch (error) {
    console.error('[Action getSettings] Error:', error);
    return { success: false, error: 'Failed to fetch settings' };
  }
}

/** Prochain numéro de chaque document, sans le réserver : Paramètres montre la suite réelle, pas « FAC-001 ». */
export async function getNextDocumentNumbers(): Promise<ActionResponse<{ invoice: string; quote: string; creditNote: string }>> {
  try {
    const session = await getSession();
    if (!session || !Permissions.viewCompanySettings(session.role)) return { success: false, error: 'Forbidden' };
    return {
      success: true,
      data: { invoice: peekNextNumber('invoice'), quote: peekNextNumber('quote'), creditNote: peekNextNumber('credit_note') },
    };
  } catch (error) {
    return { success: false, error: getErrorMessage(error, 'Numéros prévisionnels indisponibles') };
  }
}

/**
 * Efface le mot de passe SMTP enregistré (lot L8, ADR-0101, règle S4) : action explicite, réservée à
 * l'administrateur et journalisée. C'est le seul moyen de vider ce secret, puisqu'un champ vide le conserve.
 */
export async function clearSmtpPasswordAction(): Promise<ActionResponse<DbSettings>> {
  try {
    const session = await getSession();
    if (!session || !session.userId || !Permissions.configureSmtp(session.role)) {
      return { success: false, error: 'Forbidden' };
    }
    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const result = db.prepare('UPDATE settings SET smtpPass = NULL WHERE id = 1').run();
    if (result.changes === 0) {
      return { success: false, error: 'Settings not found' };
    }
    logAudit('UPDATE', 'settings', '1', 'Mot de passe SMTP supprimé', session.userId, session.name || session.username || null, activeTenantId);
    const settings = db.prepare('SELECT * FROM settings WHERE id = 1').get() as DbSettings;
    return { success: true, data: toPublicSettings(settings) };
  } catch (error: unknown) {
    console.error('[Action clearSmtpPassword] Error:', error);
    return { success: false, error: 'Impossible de supprimer le mot de passe SMTP.', details: getErrorMessage(error) };
  }
}

export async function updateSettings(data: SettingsUpdateRequest): Promise<ActionResponse<DbSettings>> {
  try {
    const session = await getSession();
    if (!session || !Permissions.manageCompanySettings(session.role)) {
      return { success: false, error: 'Forbidden' };
    }
    if (!session.userId) {
      return { success: false, error: 'User ID manquant dans la session' };
    }

    const validation = settingsSchema.safeParse(data);
    if (!validation.success) {
      return { success: false, error: 'Données invalides', details: validation.error.flatten().fieldErrors };
    }

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const validData = { ...validation.data } as Record<string, unknown>;
    // Secret en écriture seule (SEC-06, ADR-0098) : un mot de passe SMTP vide ou absent conserve celui
    // qui est enregistré ; il n'est jamais écrasé par une valeur vide renvoyée par un formulaire.
    if (typeof validData.smtpPass !== 'string' || validData.smtpPass.length === 0) {
      delete validData.smtpPass;
    }
    delete validData.smtpPassConfigured;
    if (typeof validData.accountNumber === 'string') validData.accountNumber = completeAccountNumber(validData.accountNumber);

    // Mêmes règles qu'à l'installation (ADR-0106), seulement pour ce qui change : un ancien identifiant atypique
    // ne doit pas empêcher d'enregistrer autre chose.
    const stored = db.prepare('SELECT nif, rccm, iban FROM settings WHERE id = 1').get() as
      | { nif?: string | null; rccm?: string | null; iban?: string | null }
      | undefined;
    const identifierErrors = companyIdentifierErrors(validation.data, stored);
    if (Object.keys(identifierErrors).length > 0) {
      const details = Object.fromEntries(Object.entries(identifierErrors).map(([field, message]) => [field, [message]]));
      return { success: false, error: 'Données invalides', details };
    }
    const fields = Object.keys(validData);

    try {
      const exists = db.prepare('SELECT id FROM settings WHERE id = 1').get();
      if (!exists) {
        SettingsRepository.upsertInitialSettings({
          ...validData,
          tenant_id: activeTenantId,
        } as any);
      } else {
        const setClauses = fields.map((col) => `${col} = ?`).join(', ');
        const values = [
          ...Object.values(validData).map((v) => (typeof v === 'boolean' ? (v ? 1 : 0) : v)),
          activeTenantId,
        ];
        const result = db.prepare(
          `UPDATE settings SET ${setClauses}, tenant_id = ? WHERE id = 1`
        ).run(...values);

        if (result.changes === 0) {
          return { success: false, error: "L'enregistrement n'a pas modifié la base de données." };
        }
      }
    } catch (dbError: unknown) {
      console.error('[Action updateSettings] Erreur SQLite:', dbError);
      return { success: false, error: "Erreur lors de l'enregistrement des paramètres.", details: getErrorMessage(dbError) };
    }

    logAudit('UPDATE', 'settings', '1', 'Paramètres mis à jour', session.userId, session.name || session.username || null, activeTenantId);

    const settings = db.prepare('SELECT * FROM settings WHERE id = 1').get() as DbSettings;
    return { success: true, data: toPublicSettings(settings) };
  } catch (error: unknown) {
    console.error('[Action updateSettings] Erreur inattendue:', error);
    return { success: false, error: 'Erreur interne du serveur.', details: getErrorMessage(error) };
  }
}
