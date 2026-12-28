import db from '@/lib/db';
import { DEFAULT_COMPANY_CODE } from '@/lib/constants/company';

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
  const code = companyCode && companyCode.trim() !== '' ? companyCode.trim().toUpperCase() : DEFAULT_COMPANY_CODE;
  const rawPrefix = devicePrefixInput ?? process.env.FACTURIER_DEVICE_PREFIX;
  const devPrefix = rawPrefix && rawPrefix.trim() !== '' ? `${rawPrefix.trim().toUpperCase()}-` : '';
  return `${prefix}-${devPrefix}${padded}/${code}/${year}`;
}

const getSettingsStmt = db.prepare('SELECT companyCode, invoicePrefix, quotePrefix FROM settings WHERE id = 1');
const getSequenceStmt = db.prepare('SELECT current_value, last_year FROM sequences WHERE name = ?');
const insertSequenceStmt = db.prepare('INSERT INTO sequences (name, current_value, last_year) VALUES (?, ?, ?)');

type DocumentType = 'quote' | 'invoice' | 'credit_note';

/** Table qui porte les numéros de chaque type (colonne `number` UNIQUE, lignes supprimées comprises). */
const NUMBER_TABLE: Record<DocumentType, string> = { quote: 'quotes', invoice: 'invoices', credit_note: 'credit_notes' };
const numberExistsStmts = new Map<DocumentType, ReturnType<typeof db.prepare>>();
function numberExists(type: DocumentType, number: string): boolean {
  let stmt = numberExistsStmts.get(type);
  if (!stmt) {
    // Préparée à la première utilisation : la table des avoirs peut ne pas exister au chargement du module.
    stmt = db.prepare(`SELECT 1 FROM ${NUMBER_TABLE[type]} WHERE number = ? LIMIT 1`);
    numberExistsStmts.set(type, stmt);
  }
  return stmt.get(number) !== undefined;
}

/** Garde-fou contre une boucle sans fin si la table était saturée de numéros consécutifs. */
const MAX_SKIPPED_NUMBERS = 10_000;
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
 * Prochain numéro définitif, attribué et enregistré dans le compteur.
 * @param documentDate date du document (AAAA-MM-JJ). Pour les factures (mission 09, lot 3, décision du
 *   2026-11-24), l'année du numéro est celle de la date de la facture. À défaut : l'année en cours.
 *
 * Un numéro déjà présent dans la table (y compris sur une ligne supprimée) est sauté et le compteur se recale
 * dessus (ADR-0102) : un compteur en retard ne bloque plus l'émission par « UNIQUE constraint failed ».
 */
export function getNextNumber(type: DocumentType, documentDate?: string | null) {
  return computeNextNumber(type, documentDate, true);
}

/**
 * Numéro que recevrait le prochain document, SANS le réserver (aperçu « N° prévisionnel » de l'éditeur).
 * Même calcul que `getNextNumber`, donc mêmes numéros sautés : l'aperçu annonce le numéro réellement attribué
 * tant qu'aucun autre document n'est émis entre-temps.
 */
export function peekNextNumber(type: DocumentType, documentDate?: string | null) {
  return computeNextNumber(type, documentDate, false);
}

function computeNextNumber(type: DocumentType, documentDate: string | null | undefined, commit: boolean) {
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

  // Une série d'une année déjà close ne se rouvre pas : elle a été remise à zéro au passage de l'année.
  if (sequence && year < sequence.last_year) {
    throw new Error(`La numérotation de ${sequence.last_year} a déjà commencé : impossible d'émettre un document daté de ${year}.`);
  }

  const newYear = !sequence || sequence.last_year !== year;
  let nextValue = newYear ? 1 : sequence.current_value + 1;

  // Recalage : sauter les numéros déjà pris (compteur remis en arrière par une restauration ou un script).
  let skipped = 0;
  while (numberExists(type, formatDocNumber(prefix, companyCode, year, nextValue))) {
    if (++skipped > MAX_SKIPPED_NUMBERS) {
      throw new Error(`Numérotation ${prefix} ${year} : impossible de trouver un numéro libre.`);
    }
    nextValue += 1;
  }

  if (commit) {
    if (!sequence) insertSequenceStmt.run(type, nextValue, year);
    else if (newYear) updateSequenceNewYearStmt.run(nextValue, year, type);
    else updateSequenceStmt.run(nextValue, type);
  }

  return formatDocNumber(prefix, companyCode, year, nextValue);
}
