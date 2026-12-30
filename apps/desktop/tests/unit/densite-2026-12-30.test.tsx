/**
 * Tailles de l'interface : l'app paraissait trop zoomée, demande du 30/12/2026 (ADR-0109).
 *
 * Une seule échelle de textes, une seule hauteur de bouton, un seul pas pour les marges : une taille écrite en dur dans un
 * écran échappe aux trois, et c'est ainsi que treize tailles de texte s'étaient accumulées.
 */
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import * as React from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SegmentedControl } from '@/components/features/common/SegmentedControl';
import { Button } from '@workspace/ui/components/button';
import { Input } from '@workspace/ui/components/input';
import { Select, SelectTrigger, SelectValue } from '@workspace/ui/components/select';
import { Tabs, TabsList, TabsTrigger } from '@workspace/ui/components/tabs';

const UI = path.resolve(process.cwd(), '../../packages/ui/src');
const theme = fs.readFileSync(path.join(UI, 'styles/theme.css'), 'utf8').replace(/\r\n/g, '\n');

/** Corps du premier bloc qui suit ce début, accolades imbriquées comprises. */
function block(start: string): string {
  const from = theme.indexOf(start);
  expect(from, start).toBeGreaterThan(-1);
  let depth = 0;
  for (let i = theme.indexOf('{', from); i < theme.length; i++) {
    if (theme[i] === '{') depth++;
    if (theme[i] === '}' && --depth === 0) return theme.slice(from, i);
  }
  throw new Error(`Bloc non fermé : ${start}`);
}
/** Valeur en pixels d'une variable écrite en rem. */
function px(css: string, name: string): number {
  const found = new RegExp(`${name}:\\s*([\\d.]+)rem`).exec(css);
  expect(found, name).not.toBeNull();
  return Number(found![1]) * 16;
}

const TEXTS = ['--text-2xs', '--text-xs', '--text-sm', '--text-base', '--text-lg', '--text-xl', '--text-2xl', '--text-3xl', '--text-4xl', '--text-5xl'];
const computer = block('@theme {');
const phone = block('@media (width < 30rem)');
const sheet = block('.doc-a4 {');

afterEach(cleanup);

describe('Échelle du thème', () => {
  it('lit entre 12 et 14 px sur un ordinateur, jamais en dessous de 11', () => {
    expect(TEXTS.map((name) => px(computer, name))).toEqual([11, 12, 13, 14, 16, 18, 20, 24, 30, 36]);
  });

  it('un texte sans taille prend celle du texte courant, pas les 16 px du navigateur', () => {
    expect(theme).toMatch(/\n {2}body \{[^}]*@apply [^;]*\btext-sm\b/);
  });

  it('une commande fait 36 px, et les marges suivent un pas de 3,6 px', () => {
    expect(px(theme, '--commande')).toBe(36);
    expect(px(computer, '--spacing')).toBeCloseTo(3.6);
  });

  it('sur un téléphone, chaque taille remonte et une commande se touche du doigt (44 px)', () => {
    expect(px(phone, '--commande')).toBe(44);
    expect(px(phone, '--spacing')).toBe(4);
    for (const name of TEXTS) expect(px(phone, name), name).toBeGreaterThan(px(computer, name));
  });

  it('la feuille A4 garde son propre pas et ses propres textes : un document déjà émis se réimprime à l’identique', () => {
    expect(px(sheet, '--spacing')).toBe(4);
    // Ce qui n'a pas de taille sur la feuille gardait celle de la page : 16 px, interligne 1,5.
    expect(sheet).toMatch(/\n {2}font-size: 1rem;\n {2}line-height: 1\.5;/);
    const root = path.resolve(process.cwd(), 'components/features/document-a4');
    const used = new Set([...sources(root)].flatMap((file) => fs.readFileSync(file, 'utf8').match(/(?<![\w-])(?:text-(?:2xs|xs|sm|base|lg|xl|\dxl)|rounded-(?:xs|sm|md|lg|xl|\dxl))(?![\w-])/g) ?? []));
    expect(used.size).toBeGreaterThan(3);
    for (const name of used) expect(sheet, name).toContain(`--${name.replace('rounded', 'radius')}:`);
  });
});

function* sources(dir: string): Generator<string> {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* sources(full);
    else if (/\.tsx?$/.test(entry.name)) yield full;
  }
}

describe('Aucune taille écrite en dur', () => {
  /** Les documents A4 et le PDF ont leurs propres mesures. */
  const files = ['app', 'components', path.relative(process.cwd(), UI)].flatMap((root) => [...sources(path.resolve(process.cwd(), root))]).filter((file) => !/document-a4|[\\/]pdf[\\/]/.test(file));
  const search = (pattern: RegExp) =>
    files.flatMap((file) =>
      fs.readFileSync(file, 'utf8').split('\n').flatMap((line, index) => (line.match(pattern) ?? []).map((found) => `${path.relative(process.cwd(), file)}:${index + 1} ${found}`))
    );

  it('un texte prend une taille de l’échelle, ou suit la largeur de sa carte entre deux bornes', () => {
    expect(files.length).toBeGreaterThan(100);
    expect(search(/(?<![\w-])text-\[[\d.]+(?:px|rem)\]/g)).toEqual([]);
  });

  it('une hauteur, une largeur ou une marge s’écrit en pas, sauf les traits de 3 px et moins', () => {
    const fixed = search(/(?<![\w-])(?:min-|max-)?(?:h|w|size|p[xytblrse]?|m[xytblrse]?|gap(?:-[xy])?|basis)-\[[\d.]+px\]/g);
    // La feuille A4 cachée qui sert à l'envoi : sa largeur réelle.
    expect(fixed.filter((found) => !/\[(?:[0-3](?:\.\d+)?|794|1118)px\]/.test(found))).toEqual([]);
  });
});

describe('Commandes voisines', () => {
  it('bouton, champ, liste et onglets ont la même hauteur', () => {
    render(
      <>
        <Button>Enregistrer</Button>
        <Input aria-label="Nom" />
        <Select><SelectTrigger aria-label="Ville"><SelectValue /></SelectTrigger></Select>
        <Tabs defaultValue="a"><TabsList><TabsTrigger value="a">Facture</TabsTrigger></TabsList></Tabs>
      </>
    );
    for (const element of [screen.getByRole('button', { name: 'Enregistrer' }), screen.getByRole('textbox'), screen.getByRole('combobox'), screen.getByRole('tablist')]) {
      expect(element.className).toContain('h-(--commande)');
    }
  });

  it('un petit bouton suit la commande : 32 px sur un ordinateur, 40 sur un téléphone', () => {
    render(<><Button size="sm">Voir</Button><Button size="icon-sm" aria-label="Fermer" /></>);
    expect(screen.getByRole('button', { name: 'Voir' }).className).toContain('h-[calc(var(--commande)_-_--spacing(1))]');
    expect(screen.getByRole('button', { name: 'Fermer' }).className).toContain('size-[calc(var(--commande)_-_--spacing(1))]');
  });

  it('les lignes d’une liste restent égales, même quand une précision passe sous l’état', () => {
    const list = block('@utility list-table {');
    expect(list).toContain('height: var(--ligne, 48px);');
    expect(list).toMatch(/& > tbody > tr > td \{\s*padding-block: calc\(var\(--spacing\) \* 0\.5\);/);
  });

  it('un choix groupé ne dépasse pas ses voisins : ses boutons font la hauteur d’une commande, moins le bord', () => {
    render(<SegmentedControl label="Sens" options={[{ value: 'tout', label: 'Tout' }, { value: 'entrees', label: 'Entrées' }]} value="tout" onChange={vi.fn()} />);
    expect(screen.getByRole('group', { name: 'Sens' }).className).toMatch(/(^| )p-1( |$)/);
    for (const button of screen.getAllByRole('button')) expect(button.className).toContain('h-[calc(var(--commande)_-_--spacing(2))]');
  });
});

describe('Fenêtre du poste', () => {
  const { openingSize } = createRequire(import.meta.url)('../../main/window-size.js') as { openingSize: (area: { width: number; height: number }) => { width: number; height: number } };

  it('s’ouvre à la taille des écrans dessinés, sans passer sous la barre des tâches', () => {
    // 1920 × 1080 à 100 %, puis à 125 %, puis un portable 1366 × 768.
    expect(openingSize({ width: 1920, height: 1032 })).toEqual({ width: 1440, height: 900 });
    expect(openingSize({ width: 1536, height: 816 })).toEqual({ width: 1440, height: 816 });
    expect(openingSize({ width: 1366, height: 720 })).toEqual({ width: 1366, height: 720 });
  });
});
