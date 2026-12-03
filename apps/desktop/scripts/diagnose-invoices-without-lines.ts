#!/usr/bin/env node
/**
 * Diagnostic EN LECTURE SEULE des factures sans ligne (Mission 06, P0-2).
 *
 * Remplace l'ancienne « réparation » automatique exécutée à chaque lecture de la liste
 * des factures. Ce script :
 *  - ouvre la base en mode `readonly` : il ne peut RIEN écrire ;
 *  - ne génère JAMAIS de ligne financière ;
 *  - liste les factures concernées, par tenant, avec les informations utiles à une
 *    décision humaine (devis d'origine disponible ou non, paiements existants).
 *
 * Toute correction éventuelle relève d'une décision humaine tracée, hors de ce script.
 *
 * Usage (Node 24, typage retiré à l'exécution) :
 *   node scripts/diagnose-invoices-without-lines.ts [chemin/vers/database.sqlite] [--json]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Database = require('better-sqlite3');

interface InvoiceWithoutLines {
  id: string;
  number: string;
  tenantId: string | null;
  date: string | null;
  status: string | null;
  total: number;
  subtotal: number;
  quoteId: string | null;
  quoteLines: number;
  payments: number;
}

const args = process.argv.slice(2);
const asJson = args.includes('--json');
const target = args.find((a) => !a.startsWith('--'));
const dbPath = path.resolve(target ?? path.join(process.cwd(), 'data', 'database.sqlite'));

if (!fs.existsSync(dbPath)) {
  console.error(`Base introuvable : ${dbPath}`);
  process.exit(2);
}

const db = new Database(dbPath, { readonly: true, fileMustExist: true });
const rows = db
  .prepare(
    `SELECT i.id, i.number, i.tenant_id AS tenantId, i.date, i.status, i.total, i.subtotal, i.quoteId,
            (SELECT COUNT(1) FROM quote_items qi
              WHERE qi.quoteId = i.quoteId AND (qi.deletedAt IS NULL OR qi.deletedAt = '')) AS quoteLines,
            (SELECT COUNT(1) FROM payments p WHERE p.invoiceId = i.id AND p.deletedAt IS NULL) AS payments
       FROM invoices i
      WHERE i.deletedAt IS NULL
        AND NOT EXISTS (SELECT 1 FROM invoice_items ii
                         WHERE ii.invoiceId = i.id AND (ii.deletedAt IS NULL OR ii.deletedAt = ''))
      ORDER BY i.tenant_id, i.date, i.number`
  )
  .all() as InvoiceWithoutLines[];
db.close();

const byTenant = new Map<string, InvoiceWithoutLines[]>();
for (const r of rows) {
  const key = r.tenantId ?? '(sans tenant)';
  const list = byTenant.get(key) ?? [];
  list.push(r);
  byTenant.set(key, list);
}

const report = {
  base: dbPath,
  date: new Date().toISOString(),
  modeLectureSeule: true,
  facturesSansLigne: rows.length,
  parTenant: [...byTenant.entries()].map(([tenant, list]) => ({
    tenant,
    nombre: list.length,
    factures: list.map((r) => ({
      ...r,
      piste:
        r.quoteId && r.quoteLines > 0
          ? `Devis d'origine disponible (${r.quoteLines} ligne(s)) : décision humaine requise`
          : "Aucune source de lignes : décision humaine requise (aucune ligne n'est inventée)",
    })),
  })),
};

if (asJson) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`Base : ${dbPath} (lecture seule)`);
  console.log(`Factures non supprimées sans ligne : ${rows.length}`);
  for (const t of report.parTenant) {
    console.log(`\nTenant ${t.tenant} : ${t.nombre}`);
    for (const f of t.factures) {
      console.log(`  - ${f.number} | ${f.date ?? '?'} | total ${f.total} | ${f.status ?? '?'} | paiements ${f.payments} | ${f.piste}`);
    }
  }
}
