/**
 * Refonte du 30/12/2026 (ADR-0109) : la feuille remise au client garde ses couleurs, quel que soit le thème de
 * l'application. Une couleur de la palette utilisée sur la feuille sans y être figée suivrait le thème : le montant
 * d'un avoir était ainsi passé de l'orange à l'ambre.
 */
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const desktop = process.cwd();
const theme = fs.readFileSync(path.join(desktop, '../../packages/ui/src/styles/theme.css'), 'utf8');
const sheetFiles = [
  'components/document-a4.tsx',
  ...fs
    .readdirSync(path.join(desktop, 'components/features/document-a4'), { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file))
    .map((file) => `components/features/document-a4/${file}`),
];
const PALETTE = /\b(?:bg|text|border|from|via|to|ring|divide|fill|stroke)-((?:slate|gray|zinc|red|orange|amber|yellow|green|emerald|teal|sky|blue|indigo|violet|rose)-\d{2,3})\b/g;

describe('feuille A4', () => {
  it('fige chaque couleur de la palette qu’elle utilise', () => {
    const rule = /\n\.doc-a4\s*\{([^}]*--color-slate-50:[^}]*)\}/.exec(theme)?.[1] ?? '';
    const used = new Set(sheetFiles.flatMap((file) => [...fs.readFileSync(path.join(desktop, file), 'utf8').matchAll(PALETTE)].map((m) => m[1])));
    expect(used.size).toBeGreaterThan(5);
    expect([...used].filter((color) => !rule.includes(`--color-${color}:`))).toEqual([]);
  });
});
