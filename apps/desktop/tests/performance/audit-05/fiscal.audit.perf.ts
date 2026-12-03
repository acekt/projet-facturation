/**
 * OUTIL D'AUDIT — Mission 05. Moteur fiscal : exactitude des arrondis et coût de calcul.
 * Aucune règle fiscale n'est modifiée : on compare le calcul actuel (virgule flottante +
 * Math.round) à une référence en arithmétique entière exacte (arrondi « demi vers le haut »,
 * montants positifs), sur exactement les mêmes formules que le moteur.
 */
import { describe, it, expect, afterAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import { computeTotals, computeItemTotal, DEFAULT_GABON_TAX_RATES } from '@workspace/database/fiscal';
import { measure, prng } from './stats';

const outDir = process.env.PERF_DB_DIR || process.cwd();
const results: Record<string, unknown> = { startedAt: new Date().toISOString() };

/** Arrondi demi-vers-le-haut exact de (num / den) pour num, den entiers positifs (BigInt). */
const roundDiv = (num: bigint, den: bigint) => (num * 2n + den) / (2n * den);

/** Référence exacte : mêmes formules que computeTotals, en entiers (taux exprimés en dixièmes de %). */
function exactTotals(items: Array<{ q100: number; unitPrice: number }>, discount: number) {
  const subtotal = items.reduce((acc, it) => acc + roundDiv(BigInt(it.q100) * BigInt(it.unitPrice), 100n), 0n);
  const effectiveHT = subtotal - BigInt(discount) > 0n ? subtotal - BigInt(discount) : 0n;
  const css = roundDiv(effectiveHT * 10n, 1000n); // 1 %
  const taxBase = effectiveHT + css;
  const tps = roundDiv(taxBase * 95n, 1000n); // 9,5 %
  const tva = roundDiv(taxBase * 180n, 1000n); // 18 %
  return { subtotal: Number(subtotal), cssAmount: Number(css), taxBase: Number(taxBase), tpsAmount: Number(tps), tvaAmount: Number(tva), total: Number(taxBase + tps + tva) };
}

afterAll(() => {
  fs.writeFileSync(path.join(outDir, 'results-fiscal.json'), JSON.stringify(results, null, 2));
});

describe('Audit 05 — moteur fiscal', () => {
  it('arrondi des taxes : Math.round(base × taux/100) vs référence exacte (bases 1 → 2 000 000 XAF)', () => {
    const rates: Array<[string, number, bigint]> = [['TVA 18 %', 18, 180n], ['TPS 9,5 %', 9.5, 95n], ['CSS 1 %', 1, 10n]];
    const out: Record<string, unknown> = {};
    for (const [label, rate, tenths] of rates) {
      let mismatches = 0;
      const examples: string[] = [];
      for (let base = 1; base <= 2_000_000; base++) {
        const computed = Math.round(base * (rate / 100));
        const exact = Number(roundDiv(BigInt(base) * tenths, 1000n));
        if (computed !== exact) {
          mismatches++;
          if (examples.length < 5) examples.push(`${base} → calculé ${computed}, exact ${exact}`);
        }
      }
      out[label] = { basesTestees: 2_000_000, ecarts: mismatches, exemples: examples };
    }
    results.arrondiTaxes = out;
    console.log('[fiscal] arrondi taxes :', JSON.stringify(out));
    expect(Object.keys(out).length).toBe(3);
  });

  it('arrondi des lignes : Math.round(quantité × prix) avec quantités à 2 décimales', () => {
    const rnd = prng(7);
    let tested = 0;
    let mismatches = 0;
    const examples: string[] = [];
    for (let q100 = 1; q100 <= 10_000; q100++) {
      for (let k = 0; k < 60; k++) {
        const unitPrice = k < 20 ? [5, 25, 50, 125, 250, 500, 750, 1250, 2500, 5000, 7500, 12500, 15, 35, 45, 55, 65, 85, 95, 105][k] : rnd.int(1, 2_000_000);
        const quantity = q100 / 100;
        const computed = computeItemTotal(quantity, unitPrice);
        const exact = Number(roundDiv(BigInt(q100) * BigInt(unitPrice), 100n));
        tested++;
        if (computed !== exact) {
          mismatches++;
          if (examples.length < 6) examples.push(`${quantity} × ${unitPrice} → calculé ${computed}, exact ${exact}`);
        }
      }
    }
    results.arrondiLignes = { combinaisonsTestees: tested, ecarts: mismatches, tauxEcart: +(mismatches / tested * 100).toFixed(4), exemples: examples };
    console.log('[fiscal] arrondi lignes :', JSON.stringify(results.arrondiLignes));
  });

  it('documents complets : computeTotals vs référence exacte (200 000 factures aléatoires)', () => {
    const rnd = prng(11);
    let differentTotals = 0;
    const examples: string[] = [];
    for (let n = 0; n < 200_000; n++) {
      const items = Array.from({ length: rnd.int(1, 12) }, () => ({ q100: rnd.chance(0.3) ? rnd.int(1, 5000) : rnd.int(1, 50) * 100, unitPrice: rnd.int(1, 500_000) }));
      const discount = rnd.chance(0.2) ? rnd.int(1, 50_000) : 0;
      const engine = computeTotals(items.map((i) => ({ quantity: i.q100 / 100, unitPrice: i.unitPrice })), discount, DEFAULT_GABON_TAX_RATES);
      const exact = exactTotals(items, discount);
      if (engine.total !== exact.total || engine.tvaAmount !== exact.tvaAmount || engine.tpsAmount !== exact.tpsAmount || engine.cssAmount !== exact.cssAmount) {
        differentTotals++;
        if (examples.length < 5) examples.push(JSON.stringify({ items, discount, moteur: { css: engine.cssAmount, tps: engine.tpsAmount, tva: engine.tvaAmount, total: engine.total }, exact: { css: exact.cssAmount, tps: exact.tpsAmount, tva: exact.tvaAmount, total: exact.total } }));
      }
    }
    results.documentsComplets = { factures: 200_000, ecarts: differentTotals, exemples: examples };
    console.log('[fiscal] documents complets :', differentTotals, 'écarts sur 200 000');
  });

  it('coût de calcul : computeTotals selon le nombre de lignes', async () => {
    const out: Record<string, unknown> = {};
    for (const lines of [1, 10, 100, 1_000, 10_000]) {
      const items = Array.from({ length: lines }, (_, i) => ({ quantity: (i % 7) + 0.25, unitPrice: 1000 + i }));
      const { stats } = await measure(() => computeTotals(items, 500, DEFAULT_GABON_TAX_RATES), { iterations: lines >= 10_000 ? 200 : 2000, warmup: 50 });
      out[`${lines} lignes`] = { p50_ms: stats.p50_ms, p95_ms: stats.p95_ms, p99_ms: stats.p99_ms, max_ms: stats.max_ms, debit_ops_s: stats.debit_ops_s };
    }
    results.coutCalcul = out;
    console.log('[fiscal] coût :', JSON.stringify(out));
  });
});
