/**
 * Derrière une facture, un gris doux à la place du bleu vif : demande du 30/12/2026 (ADR-0109).
 */
import fs from 'node:fs';
import path from 'node:path';
import * as React from 'react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const theme = vi.hoisted(() => ({ resolvedTheme: 'light' }));
vi.mock('next-themes', () => ({ useTheme: () => theme }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn() } }));
vi.mock('@/app/actions/client.actions', () => ({ updateClient: vi.fn() }));
vi.mock('@/app/actions/settings.actions', () => ({ updateSettings: vi.fn(), clearSmtpPasswordAction: vi.fn() }));
vi.mock('@/app/actions/share.actions', () => ({ logDocumentShareAction: vi.fn(), sendDocumentEmailInAppAction: vi.fn(), testSmtpConnectionAction: vi.fn() }));

import { DocumentStage } from '@/components/editor/DocumentStage';
import { DocumentPreview } from '@/components/features/common/DocumentPreview';
import { SampleDocument } from '@/components/features/settings/SampleDocument';
import { ShareDocumentModal } from '@/components/features/share/ShareDocumentModal';
import { FullScreenDocumentViewer } from '@/components/fullscreen-document-viewer';
import { useStore, type Settings } from '@/lib/store';

const SETTINGS = { id: 1, companyName: 'Atelier Démo Services', tvaRate: 18, cssRate: 1, tpsRate: 9.5, invoicePrefix: 'FAC', quotePrefix: 'DEV', companyCode: 'ADS' } as unknown as Settings;
const invoice = {
  id: 'inv-1', number: 'FAC-001/ADS/2026', clientId: 'cli-1', clientName: 'Client fictif', date: '2026-12-30', dueDate: '2027-01-29',
  status: 'UNPAID', subtotal: 100_000, discount: 0, taxBase: 100_000, cssAmount: 0, tpsAmount: 0, tvaAmount: 0, total: 100_000, items: [], payments: [],
} as never;
const viewer = <FullScreenDocumentViewer type="facture" data={invoice} onClose={vi.fn()} />;

/** Fonds posés derrière la feuille, du plus proche au plus lointain. */
function backgroundsBehind(sheet: Element | null): string[] {
  const found: string[] = [];
  for (let node = sheet?.parentElement; node; node = node.parentElement) found.push(...[...node.classList].filter((name) => name.startsWith('bg-')));
  return found;
}

beforeEach(() => {
  theme.resolvedTheme = 'light';
  useStore.setState({ settings: SETTINGS });
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  // JSDOM ne met rien en page : sans cela, l'aperçu de l'éditeur se croit masqué et ne dessine pas la feuille.
  vi.spyOn(HTMLElement.prototype, 'offsetParent', 'get').mockReturnValue(document.body);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('Fond derrière une feuille', () => {
  it.each([
    ['en plein écran', viewer, '[data-lecture] .doc-a4'],
    ['à côté d’une liste', <DocumentPreview key="liste" label="Aperçu" title="Client fictif" number="FAC-001/ADS/2026" amount="100 000" amountLabel="FCFA" type="facture" data={invoice} onExpand={vi.fn()} onDownload={vi.fn()} isDownloading={false} primary={{ label: 'Encaisser', onClick: vi.fn() }} menu={null} />, '.doc-a4'],
    ['pendant la saisie', <DocumentStage key="saisie" type="facture" data={invoice} onExpand={vi.fn()} />, '.doc-a4'],
    ['dans la fenêtre d’envoi', <ShareDocumentModal key="envoi" open onOpenChange={vi.fn()} document={invoice} type="invoice" />, '[role="dialog"] .doc-a4'],
    ['dans les paramètres', <SampleDocument key="parametres" settings={SETTINGS} />, '.doc-a4'],
  ])('%s, c’est le même fond doux, sans aucun dégradé', (_place, screen, sheet) => {
    render(screen);
    const behind = backgroundsBehind(document.querySelector(sheet));
    expect(behind[0]).toBe('bg-fond-feuille');
    expect(behind.join(' ')).not.toContain('gradient');
  });

  it('c’est un gris clair de jour, un ton sombre la nuit, et les textes s’y lisent', () => {
    const css = fs.readFileSync(path.resolve(process.cwd(), '../../packages/ui/src/styles/theme.css'), 'utf8');
    const colors = (rule: string) => Object.fromEntries([...css.slice(css.indexOf(`\n${rule} {`)).split('\n}')[0].matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
    const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
    const luminance = (hex: string) => {
      const [r, g, b] = channels(hex).map((value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => {
      const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
      return (high + 0.05) / (low + 0.05);
    };
    for (const palette of [colors(':root'), colors('.dark')]) {
      expect(contrast(palette.foreground, palette['fond-feuille'])).toBeGreaterThanOrEqual(4.5);
      expect(contrast(palette['muted-foreground'], palette['fond-feuille'])).toBeGreaterThanOrEqual(4.5);
    }
    const day = channels(colors(':root')['fond-feuille']);
    expect(Math.max(...day) - Math.min(...day)).toBeLessThan(12);
    // Le papier blanc doit encore se détacher.
    expect(contrast('#ffffff', colors(':root')['fond-feuille'])).toBeGreaterThan(1.1);
  });

  it('en plein écran, les boutons de Windows restent visibles : foncés sur le gris, blancs dans le thème sombre', () => {
    const setWindowControls = vi.fn(async () => undefined);
    vi.stubGlobal('electron', { setWindowControls });
    const { rerender } = render(viewer);
    expect(setWindowControls).toHaveBeenLastCalledWith('dark');
    theme.resolvedTheme = 'dark';
    rerender(<FullScreenDocumentViewer type="facture" data={invoice} onClose={vi.fn()} />);
    expect(setWindowControls).toHaveBeenLastCalledWith('light');
  });
});
