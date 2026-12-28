/**
 * Vérification Electron du 27/12/2026 (ADR-0104) : le HTML envoyé au moteur PDF/impression natif.
 * Il chargeait Tailwind CDN v3 : classes v4 ignorées (logo pleine page, bas de facture rogné) et,
 * hors ligne, PDF sans style. Il doit porter les styles de l'application, sans ressource Internet.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { buildPrintHtml, collectDocumentCss } from '@/lib/electron-print';

afterEach(() => {
  document.head.querySelectorAll('style[data-test]').forEach((s) => s.remove());
});

describe('buildPrintHtml', () => {
  it("n'appelle aucune ressource Internet (application hors ligne)", () => {
    const html = buildPrintHtml('<div id="printable-a4-document"></div>', false);
    expect(html).not.toContain('cdn.tailwindcss.com');
    expect(html).not.toMatch(/<script[^>]+src=["']https?:/);
  });

  it("embarque les styles de la page (Tailwind v4 compilé, <style> du gabarit A4)", () => {
    const style = document.createElement('style');
    style.setAttribute('data-test', '1');
    style.textContent = '.h-15 { height: 3.75rem; } .doc-a4 { color: rgb(0, 34, 119); }';
    document.head.appendChild(style);

    expect(collectDocumentCss()).toContain('.h-15');
    const html = buildPrintHtml('<div id="printable-a4-document"><img class="h-15" src="x"></div>', false);
    expect(html).toContain('height: 3.75rem');
    expect(html).toContain('.doc-a4');
  });

  it('résout les URL relatives (polices, logo) sur le serveur local', () => {
    const html = buildPrintHtml('<div></div>', false);
    expect(html).toContain(`<base href="${window.location.origin}/">`);
  });

  it("neutralise une fermeture de balise style dans le CSS collecté", () => {
    const style = document.createElement('style');
    style.setAttribute('data-test', '1');
    style.textContent = '.x::after { content: "</style>"; }';
    document.head.appendChild(style);
    expect(collectDocumentCss()).not.toContain('</style');
  });
});
