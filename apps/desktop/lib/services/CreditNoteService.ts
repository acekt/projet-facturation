import db from '@/lib/db';
import crypto from 'crypto';
import { getNextNumber } from '@/lib/api/numbering';
import { DbInvoice, DbSettings, CreditNoteCreateRequest } from '@/lib/types/api';
import { buildTenantFilter, resolveActiveTenantId } from '@/lib/api/tenant';
import { StockRepository } from '@/lib/repositories/StockRepository';
import { getLocalTodayIso } from '@/lib/utils';
import { computeCreditNoteTotals, creditNoteRates } from '@/lib/utils/tax-rate';
import { updateInvoiceStatus } from '@/lib/api/invoice-logic';
import { resolveValidLocalUserId, resolveValidServiceId } from './InvoiceService';

export class CreditNoteServiceError extends Error {
  constructor(public message: string, public status: number) {
    super(message);
  }
}

const getSettingsStmt = db.prepare('SELECT companyCode, tvaRate, tpsRate, cssRate FROM settings WHERE id = 1');
const insertCreditNoteStmt = db.prepare(`
  INSERT INTO credit_notes (
    id, number, invoiceId, clientId, clientName, date, reason,
    subtotal, taxBase, tvaAmount, tpsAmount, cssAmount, total, status, created_by, tenant_id
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const insertCreditNoteItemStmt = db.prepare(`
  INSERT INTO credit_note_items (id, creditNoteId, serviceId, description, quantity, unitPrice, total, tenant_id)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);

/** Montants imposés d'un avoir (usage interne : annulation d'une facture). */
export interface CreditNoteTotalsOverride {
  subtotal: number;
  taxBase: number;
  tvaAmount: number;
  tpsAmount: number;
  cssAmount: number;
  total: number;
}

/** Avoir d'annulation calculé pour une facture émise (M08-012, M08-014). */
export interface CancellationCreditNotePlan {
  items: Array<{ serviceId?: string; description: string; quantity: number; unitPrice: number }>;
  totals: CreditNoteTotalsOverride;
}

const normDesc = (d?: string | null) => (d || '').trim().toLowerCase();
const addTo = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) || 0) + v);

/** Quantités réellement sorties du stock par une facture, par article. */
function readDeductedStock(invoiceNumber: string, tf: { sql: string; params: string[] }): Map<string, number> {
  const rows = db.prepare(`SELECT serviceId, SUM(quantity) AS q FROM stock_movements WHERE type = 'INVOICE_DEDUCTION' AND referenceDoc = ? AND deletedAt IS NULL${tf.sql} GROUP BY serviceId`)
    .all(invoiceNumber, ...tf.params) as Array<{ serviceId: string; q: number }>;
  return new Map(rows.map((r) => [r.serviceId, Number(r.q) || 0]));
}

/** Quantités déjà rentrées en stock par les avoirs d'une facture, par article. */
function readRestockedStock(invoiceId: string, tf: { sql: string; params: string[] }): Map<string, number> {
  const rows = db.prepare(`SELECT serviceId, SUM(quantity) AS q FROM stock_movements WHERE type = 'CREDIT_NOTE_RESTOCK' AND deletedAt IS NULL${tf.sql}
      AND referenceDoc IN (SELECT number FROM credit_notes WHERE invoiceId = ? AND (deletedAt IS NULL OR deletedAt = '')) GROUP BY serviceId`)
    .all(...tf.params, invoiceId) as Array<{ serviceId: string; q: number }>;
  return new Map(rows.map((r) => [r.serviceId, Number(r.q) || 0]));
}

/**
 * Calcule l'avoir qui neutralise ENTIÈREMENT une facture émise, en tenant compte des avoirs déjà émis.
 * - Lignes : quantités restant à créditer (quantité facturée − quantités déjà créditées).
 * - Stock (M08-012) : une ligne porte son article, donc réintègre le stock, seulement pour les quantités
 *   réellement déduites par cette facture (mouvements INVOICE_DEDUCTION à son numéro) et pas encore
 *   réintégrées par ses avoirs antérieurs.
 * - Montants (M08-014) : montants de la facture moins ceux des avoirs antérieurs, au franc près, sans
 *   recalcul (une remise ou un changement de taux ne peut ni bloquer ni fausser l'annulation).
 * Retourne null si la facture est déjà entièrement couverte par ses avoirs.
 */
export function buildCancellationCreditNotePlan(invoice: DbInvoice, tenantId?: string | null): CancellationCreditNotePlan | null {
  const tf = buildTenantFilter(tenantId || invoice.tenant_id || null);
  const lines = db.prepare("SELECT serviceId, description, quantity, unitPrice FROM invoice_items WHERE invoiceId = ? AND (deletedAt IS NULL OR deletedAt = '')")
    .all(invoice.id) as Array<{ serviceId: string | null; description: string; quantity: number; unitPrice: number }>;
  const priorNotes = db.prepare(`SELECT id, number, subtotal, taxBase, tvaAmount, tpsAmount, cssAmount, total FROM credit_notes WHERE invoiceId = ? AND (deletedAt IS NULL OR deletedAt = '')${tf.sql}`)
    .all(invoice.id, ...tf.params) as Array<{ id: string; number: string } & CreditNoteTotalsOverride>;

  const sumPrior = (k: keyof CreditNoteTotalsOverride) => priorNotes.reduce((s, n) => s + Math.round(Number(n[k]) || 0), 0);
  const remainingTotal = Math.max(0, Math.round(Number(invoice.total) || 0) - sumPrior('total'));
  if (remainingTotal <= 0) return null;

  // Quantités déjà créditées, par article puis par libellé.
  const creditedBySvc = new Map<string, number>();
  const creditedByDesc = new Map<string, number>();
  const restockedBySvc = new Map<string, number>();
  const valueOnlyBySvc = new Map<string, number>();

  // Stock réellement déduit par cette facture.
  const deductedBySvc = readDeductedStock(invoice.number, tf);
  if (priorNotes.length > 0) {
    const ids = priorNotes.map((n) => n.id);
    const marks = ids.map(() => '?').join(',');
    const numbers = priorNotes.map((n) => n.number);
    const restocks = db.prepare(`SELECT referenceDoc, serviceId, SUM(quantity) AS q FROM stock_movements WHERE type = 'CREDIT_NOTE_RESTOCK' AND referenceDoc IN (${numbers.map(() => '?').join(',')}) AND deletedAt IS NULL${tf.sql} GROUP BY referenceDoc, serviceId`)
      .all(...numbers, ...tf.params) as Array<{ referenceDoc: string; serviceId: string; q: number }>;
    const returned = new Set<string>();
    for (const r of restocks) {
      addTo(restockedBySvc, r.serviceId, Number(r.q) || 0);
      returned.add(`${r.referenceDoc}|${r.serviceId}`);
    }
    const numberById = new Map(priorNotes.map((n) => [n.id, n.number]));
    const priorItems = db.prepare(`SELECT creditNoteId, serviceId, description, quantity, total FROM credit_note_items WHERE creditNoteId IN (${marks}) AND (deletedAt IS NULL OR deletedAt = '')`)
      .all(...ids) as Array<{ creditNoteId: string; serviceId: string | null; description: string; quantity: number; total: number }>;
    for (const it of priorItems) {
      if (!it.serviceId) {
        addTo(creditedByDesc, normDesc(it.description), Number(it.quantity) || 0);
      } else if (deductedBySvc.has(it.serviceId) && !returned.has(`${numberById.get(it.creditNoteId)}|${it.serviceId}`)) {
        // Remise ou erreur de prix (ADR-0106) : le client a gardé la marchandise, seule la valeur a été créditée.
        addTo(valueOnlyBySvc, it.serviceId, Math.round(Number(it.total) || 0));
      } else {
        addTo(creditedBySvc, it.serviceId, Number(it.quantity) || 0);
      }
    }
  }

  const items: CancellationCreditNotePlan['items'] = [];
  for (const line of lines) {
    const qty = Number(line.quantity) || 0;
    let credited = 0;
    const pool = line.serviceId && creditedBySvc.has(line.serviceId) ? creditedBySvc : creditedByDesc;
    const key = pool === creditedBySvc ? (line.serviceId as string) : normDesc(line.description);
    const available = pool.get(key) || 0;
    credited = Math.min(qty, available);
    if (credited > 0) pool.set(key, available - credited);
    const remainingQty = qty - credited;
    if (remainingQty <= 0) continue;

    let serviceId: string | undefined;
    if (line.serviceId) {
      const restockable = (deductedBySvc.get(line.serviceId) || 0) - (restockedBySvc.get(line.serviceId) || 0);
      if (restockable >= remainingQty) {
        serviceId = line.serviceId;
        addTo(restockedBySvc, line.serviceId, remainingQty);
      }
    }
    let unitPrice = Math.round(Number(line.unitPrice) || 0);
    const alreadyValued = line.serviceId ? valueOnlyBySvc.get(line.serviceId) || 0 : 0;
    if (alreadyValued > 0) {
      unitPrice = Math.max(0, Math.round((remainingQty * unitPrice - alreadyValued) / remainingQty));
      valueOnlyBySvc.delete(line.serviceId as string);
    }
    items.push({ serviceId, description: line.description, quantity: remainingQty, unitPrice });
  }

  const totals: CreditNoteTotalsOverride = {
    subtotal: Math.max(0, Math.round(Number(invoice.subtotal) || 0) - sumPrior('subtotal')),
    taxBase: Math.max(0, Math.round(Number(invoice.taxBase) || 0) - sumPrior('taxBase')),
    tvaAmount: Math.max(0, Math.round(Number(invoice.tvaAmount) || 0) - sumPrior('tvaAmount')),
    tpsAmount: Math.max(0, Math.round(Number(invoice.tpsAmount) || 0) - sumPrior('tpsAmount')),
    cssAmount: Math.max(0, Math.round(Number(invoice.cssAmount) || 0) - sumPrior('cssAmount')),
    total: remainingTotal,
  };

  if (items.length === 0) {
    items.push({ description: `Solde de la facture ${invoice.number}`, quantity: 1, unitPrice: totals.subtotal || remainingTotal });
  }
  return { items, totals };
}

/**
 * Écart d'arrondi (audit 24/12, D6) : un HT entier ne permet pas d'atteindre tous les TTC (la CSS et la TVA sont
 * arrondies séparément). Un avoir « solde restant » pouvait ainsi laisser 1 FCFA dû, impossible à encaisser.
 * Si l'avoir s'arrête à 1 FCFA du reste à couvrir, ce franc est absorbé dans la taxe la plus forte (TVA, sinon TPS,
 * sinon CSS) pour que le détail reste cohérent (total = base taxable + TVA + TPS).
 */
export function absorbRoundingGap(
  computed: { taxBase: number; tvaAmount: number; tpsAmount?: number | null; cssAmount: number; total: number },
  remainingToCover: number
): void {
  const gap = Math.round(remainingToCover) - Math.round(computed.total);
  if (gap !== 1 || computed.total <= 0) return;
  if (computed.tvaAmount > 0) computed.tvaAmount += gap;
  else if ((computed.tpsAmount ?? 0) > 0) computed.tpsAmount = (computed.tpsAmount ?? 0) + gap;
  else if (computed.cssAmount > 0) { computed.cssAmount += gap; computed.taxBase += gap; }
  else return;
  computed.total += gap;
}

export const CreditNoteService = {
  /**
   * @param options.overrideTotals usage INTERNE uniquement (annulation d'une facture) : montants imposés
   *        au lieu d'un recalcul. Jamais transmis par l'action serveur appelée depuis l'interface.
   */
  createCreditNote(data: CreditNoteCreateRequest, userId: string, tenantId?: string | null, options?: { overrideTotals?: CreditNoteTotalsOverride }) {
    const { invoiceId, reason, items } = data;
    const activeTenantId = resolveActiveTenantId(userId, tenantId);
    const tf = buildTenantFilter(activeTenantId);

    const invoice = db.prepare(`SELECT * FROM invoices WHERE id = ? AND deletedAt IS NULL${tf.sql}`).get(invoiceId, ...tf.params) as DbInvoice | undefined;
    if (!invoice) {
      throw new CreditNoteServiceError('Facture introuvable : elle a peut-être été supprimée entre-temps.', 404);
    }

    // Mission 09, lot 1 : la comparaison tenait compte de la casse ('cancelled'), alors que le calcul du statut
    // écrit 'CANCELLED' ; la garde ne jouait jamais. Et un brouillon (jamais émis, stock jamais déduit) ne
    // reçoit pas d'avoir : celui-ci réintégrerait un stock qui n'est jamais sorti.
    const invoiceStatus = String(invoice.status || '').toUpperCase();
    if (invoiceStatus === 'CANCELLED' || invoiceStatus === 'ANNULEE') {
      throw new CreditNoteServiceError('Cette facture est déjà annulée : aucun avoir ne peut y être émis.', 400);
    }
    if (invoiceStatus === 'DRAFT' || invoiceStatus === 'BROUILLON') {
      throw new CreditNoteServiceError("Cette facture est un brouillon : elle n'a pas été émise, aucun avoir ne peut y être émis.", 400);
    }

    const settings = getSettingsStmt.get() as (DbSettings & { tvaRate: number; tpsRate?: number; cssRate: number }) | undefined;
    if (!settings) {
      throw new CreditNoteServiceError("Paramètres de l'entreprise introuvables.", 500);
    }

    // Contrôle d'unicité stricte des prestations sur l'avoir
    const seenServiceIds = new Map<string, number>();
    const seenDescriptions = new Map<string, number>();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const lineNum = i + 1;
      const rawSvcId = (it as any).serviceId ? String((it as any).serviceId).trim() : null;
      const normDesc = it.description ? it.description.trim().toLowerCase() : "";

      if (rawSvcId) {
        if (seenServiceIds.has(rawSvcId)) {
          throw new CreditNoteServiceError(
            `Un même service ne peut pas être ajouté plusieurs fois sur l'avoir (Ligne ${lineNum} fait doublon avec Ligne ${seenServiceIds.get(rawSvcId)}). Veuillez regrouper la quantité sur une seule ligne.`,
            400
          );
        }
        seenServiceIds.set(rawSvcId, lineNum);
      } else if (normDesc) {
        if (seenDescriptions.has(normDesc)) {
          throw new CreditNoteServiceError(
            `La prestation « ${it.description} » figure déjà sur la Ligne ${seenDescriptions.get(normDesc)}. Veuillez regrouper la quantité sur une seule ligne.`,
            400
          );
        }
        seenDescriptions.set(normDesc, lineNum);
      }
    }

    db.exec("INSERT OR IGNORE INTO sequences (name, current_value) VALUES ('credit_note', 0)");

    const id = crypto.randomUUID();
    const targetTenantId = invoice.tenant_id || activeTenantId;

    const insertCreditNote = db.transaction(() => {
      const number = getNextNumber('credit_note');

      const applyCss = data.applyCss !== undefined ? data.applyCss : Boolean(invoice.cssAmount && invoice.cssAmount > 0);
      const applyTps = data.applyTps !== undefined ? data.applyTps : Boolean(invoice.tpsAmount && invoice.tpsAmount > 0);
      const applyTva = data.applyTva !== undefined ? data.applyTva : (invoice.tvaAmount > 0);

      // Taux de la facture d'origine (ADR-0106) : si un taux a changé depuis dans les Paramètres, l'avoir doit
      // annuler la taxe facturée, pas la taxe d'aujourd'hui.
      const rates = creditNoteRates(invoice, settings, { applyCss, applyTps, applyTva });
      const computed = options?.overrideTotals
        ? { ...options.overrideTotals }
        : computeCreditNoteTotals(invoice, items, rates);

      const existingCNs = db.prepare(`SELECT COALESCE(SUM(total), 0) as totalCredited FROM credit_notes WHERE invoiceId = ? AND (deletedAt IS NULL OR deletedAt = '')${tf.sql}`).get(invoice.id, ...tf.params) as { totalCredited: number } | undefined;
      const totalAlreadyCredited = Math.round(existingCNs?.totalCredited || 0);
      const invoiceTotal = Math.round(invoice.total);

      if (!options?.overrideTotals) absorbRoundingGap(computed, invoiceTotal - totalAlreadyCredited);

      if (totalAlreadyCredited + computed.total > invoiceTotal) {
        throw new CreditNoteServiceError(
          `Le montant cumulé des avoirs (${totalAlreadyCredited + computed.total} FCFA) dépasse le montant total de la facture (${invoiceTotal} FCFA).`,
          400
        );
      }

      insertCreditNoteStmt.run(
        id,
        number,
        invoice.id,
        invoice.clientId,
        invoice.clientName,
        getLocalTodayIso(),
        reason,
        computed.subtotal,
        computed.taxBase,
        computed.tvaAmount,
        computed.tpsAmount,
        computed.cssAmount,
        computed.total,
        'open',
        resolveValidLocalUserId(db, userId) || userId,
        targetTenantId
      );

      const resolvedUserId = resolveValidLocalUserId(db, userId) || userId;

      // Retour en stock (ADR-0106) : seulement si la marchandise revient, et jamais plus que ce que cette facture a
      // sorti. Une remise ou une erreur de prix créait sinon du stock qui n'existe pas.
      const returnsGoods = data.restock !== false;
      const deducted = readDeductedStock(invoice.number, tf);
      const alreadyRestocked = readRestockedStock(invoice.id, tf);

      for (const item of items) {
        const svcId = resolveValidServiceId(db, (item as any).serviceId);
        insertCreditNoteItemStmt.run(
          crypto.randomUUID(),
          id,
          svcId,
          item.description,
          item.quantity,
          Math.round(item.unitPrice),
          Math.round(item.quantity * item.unitPrice),
          targetTenantId
        );

        if (svcId && returnsGoods) {
          const restockable = (deducted.get(svcId) || 0) - (alreadyRestocked.get(svcId) || 0);
          const quantity = Math.min(Number(item.quantity) || 0, restockable);
          const tracked = db.prepare('SELECT trackStock FROM services WHERE id = ?').get(svcId) as { trackStock: number } | undefined;
          if (quantity > 0 && Number(tracked?.trackStock) === 1) {
            StockRepository.recordStockMovement({
              serviceId: svcId,
              type: 'CREDIT_NOTE_RESTOCK',
              quantity,
              referenceDoc: number,
            }, resolvedUserId, targetTenantId);
          }
        }
      }

      // Statut recalculé pour tout avoir, pas seulement s'il couvre la facture entière : une facture soldée par un
      // paiement et un avoir restait « Partiel » en base (rappels, tableau de bord, Hub).
      updateInvoiceStatus(invoice.id, targetTenantId || null);

      return { id, number };
    });

    return insertCreditNote();
  }
};
