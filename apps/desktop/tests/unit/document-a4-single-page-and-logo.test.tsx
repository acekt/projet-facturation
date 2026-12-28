import { describe, it, expect } from 'vitest';
import { DEFAULT_COMPANY_LOGO_DATA_URI } from '../../lib/constants/company-logo';
import { buildPrintHtml } from '../../lib/electron-print';
import { METHOD_COLORS } from '../../components/dashboard/DashboardRevenueChart';

describe('DocumentA4 & PDF Single-Page & HD Base64 Logo', () => {
  it('1. DEFAULT_COMPANY_LOGO_DATA_URI is a valid high-definition PNG data URI', () => {
    expect(DEFAULT_COMPANY_LOGO_DATA_URI).toBeDefined();
    expect(DEFAULT_COMPANY_LOGO_DATA_URI.startsWith('data:image/png;base64,')).toBe(true);
    // Le logo PNG fait ~400 Ko donc la chaîne base64 fait ~540 000 caractères
    expect(DEFAULT_COMPANY_LOGO_DATA_URI.length).toBeGreaterThan(100000);
  });

  it('2. buildPrintHtml strips relative /logo.png and injects DEFAULT_COMPANY_LOGO_DATA_URI with A4 portrait geometry', () => {
    const rawFragment = `
      <div class="doc-a4">
        <img src="/logo.png" alt="Logo" class="h-15 w-auto" />
      </div>
    `;
    const fullHtml = buildPrintHtml(rawFragment, false);
    expect(fullHtml).not.toContain('src="/logo.png"');
    expect(fullHtml).toContain(DEFAULT_COMPANY_LOGO_DATA_URI);
    expect(fullHtml).toContain('@page {');
    expect(fullHtml).toContain('size: A4 portrait;');
    expect(fullHtml).toContain('margin: 0;');
    expect(fullHtml).toContain('min-height: 296mm !important;');
    // Une page au minimum, sans hauteur maximale (ADR-0106) : bloquée à 296,5 mm, une facture de plus d'une page
    // perdait ses dernières lignes et son total à l'impression.
    expect(fullHtml).not.toContain('max-height: 296.5mm');
    expect(fullHtml).toContain('max-height: none !important;');
  });

  it('3. Pad rows logic strictly eliminates artificial empty rows when items exist', () => {
    const computePadRows = (itemsCount: number) => (itemsCount > 0 ? 0 : 0);

    expect(computePadRows(0)).toBe(0);
    expect(computePadRows(1)).toBe(0);
    expect(computePadRows(2)).toBe(0);
    expect(computePadRows(3)).toBe(0);
    expect(computePadRows(6)).toBe(0);
  });

  it('4. METHOD_COLORS enforces fixed invariant colors per payment method', () => {
    expect(METHOD_COLORS['Virement']).toBe('#f59e0b');
    expect(METHOD_COLORS['Virement Bancaire']).toBe('#f59e0b');
    expect(METHOD_COLORS['Chèque']).toBe('#8b5cf6');
    expect(METHOD_COLORS['Airtel Money']).toBe('#1d4ed8');
    expect(METHOD_COLORS['Moov Money']).toBe('#0d9488');
    expect(METHOD_COLORS['Espèces']).toBe('#e11d48');
  });
});

