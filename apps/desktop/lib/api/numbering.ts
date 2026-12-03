import db from '@/lib/db';

interface DbSettings {
  companyCode?: string | null;
  invoicePrefix?: string | null;
  quotePrefix?: string | null;
}

interface DbSequence {
  current_value: number;
  last_year: number;
}

interface DbPragmaColumn {
  name: string;
}

/** Formate un numéro de document (Norme Gabonaise) : DEV-001/GAB/2026 ou DEV-P1-001/GAB/2026 en multi-caisses */
export function formatDocNumber(
  prefix: string,
  companyCode: string | null | undefined,
  year: number,
  seq: number,
  devicePrefixInput?: string
): string {
  const padded = String(seq).padStart(3, '0');
  const code = companyCode && companyCode.trim() !== '' ? companyCode.trim().toUpperCase() : 'GAB';
  const rawPrefix = devicePrefixInput ?? process.env.FACTURIER_DEVICE_PREFIX;
  const devPrefix = rawPrefix && rawPrefix.trim() !== '' ? `${rawPrefix.trim().toUpperCase()}-` : '';
  return `${prefix}-${devPrefix}${padded}/${code}/${year}`;
}

const getSettingsStmt = db.prepare('SELECT companyCode, invoicePrefix, quotePrefix FROM settings WHERE id = 1');
const getSequenceStmt = db.prepare('SELECT current_value, last_year FROM sequences WHERE name = ?');
const insertSequenceStmt = db.prepare('INSERT INTO sequences (name, current_value, last_year) VALUES (?, 1, ?)');
const updateSequenceNewYearStmt = db.prepare('UPDATE sequences SET current_value = ?, last_year = ? WHERE name = ?');
const updateSequenceStmt = db.prepare('UPDATE sequences SET current_value = ? WHERE name = ?');

/** Préfixe des références provisoires des brouillons de facture (mission 09, lot 3). */
export const PROVISIONAL_INVOICE_PREFIX = 'BRO-';

/**
 * Référence provisoire d'un brouillon de facture : unique (la colonne `number` est UNIQUE NOT NULL) et sans
 * valeur fiscale. Le numéro définitif n'est attribué qu'à l'émission (mission 09, lot 3, constat C4).
 */
export function provisionalInvoiceNumber(invoiceId: string): string {
  return `${PROVISIONAL_INVOICE_PREFIX}${invoiceId.replace(/-/g, '').slice(0, 10).toUpperCase()}`;
}

export function isProvisionalInvoiceNumber(number: string | null | undefined): boolean {
  return typeof number === 'string' && number.startsWith(PROVISIONAL_INVOICE_PREFIX);
}

/**
 * Prochain numéro définitif.
 * @param documentDate date du document (AAAA-MM-JJ). Pour les factures (mission 09, lot 3, décision du
 *   2026-11-24), l'année du numéro est celle de la date de la facture. À défaut : l'année en cours.
 */
export function getNextNumber(type: 'quote' | 'invoice' | 'credit_note', documentDate?: string | null) {
  const settings = getSettingsStmt.get() as DbSettings | undefined;
  if (!settings) {
    throw new Error('Company settings not found');
  }

  const now = new Date();
  const documentYear = documentDate && /^\d{4}-\d{2}-\d{2}/.test(documentDate) ? Number(documentDate.slice(0, 4)) : null;
  const year = documentYear ?? now.getFullYear();

  const sequence = getSequenceStmt.get(type) as DbSequence | undefined;

  const companyCode = settings.companyCode;

  // Harmonisation des préfixes selon les réglages avec fallback canonique et nettoyage des tirets/slashs résiduels
  let configuredPrefix: string | null | undefined = null;
  if (type === 'quote') {
    configuredPrefix = settings.quotePrefix || 'DEV';
  } else if (type === 'invoice') {
    configuredPrefix = settings.invoicePrefix || 'FAC';
  } else {
    configuredPrefix = 'AVR';
  }

  const sanitizedPrefix = (configuredPrefix || '')
    .trim()
    .replace(/[-/]+$/, '')
    .toUpperCase();

  const prefix = sanitizedPrefix || (type === 'quote' ? 'DEV' : (type === 'invoice' ? 'FAC' : 'AV'));

  if (!sequence) {
    insertSequenceStmt.run(type, year);
    return formatDocNumber(prefix, companyCode, year, 1);
  }

  // Une série d'une année déjà close ne se rouvre pas : elle a été remise à zéro au passage de l'année.
  if (year < sequence.last_year) {
    throw new Error(`La numérotation de ${sequence.last_year} a déjà commencé : impossible d'émettre un document daté de ${year}.`);
  }

  let nextValue = sequence.current_value + 1;

  if (sequence.last_year !== year) {
    nextValue = 1;
    updateSequenceNewYearStmt.run(nextValue, year, type);
  } else {
    updateSequenceStmt.run(nextValue, type);
  }

  return formatDocNumber(prefix, companyCode, year, nextValue);
}
