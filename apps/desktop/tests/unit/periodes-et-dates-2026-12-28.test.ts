// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { listActivityYears } from '@/lib/utils/activity-years';
import { buildDashboardSeries, daysInBounds, growthPercent, periodSql, resolveDashboardPeriod } from '@/lib/utils/dashboard-period';
import { formatTimestamp, formatTimestampDay } from '@/lib/utils/date-time';
import { exportBoundsError, resolveExportBounds } from '@/lib/utils/export-dataset';
import { addDaysIso, documentDatesError, toIsoDay } from '@/lib/utils/iso-date';
import { currentMonthPeriod, describePeriod, ledgerPeriodBounds, ledgerYears, shiftPeriod, toLedgerFilters } from '@/lib/utils/ledger';
import { defaultDueDate, readPaymentDelay, readPaymentMode, resolveDueDate, writePaymentDelay, writePaymentMode } from '@/lib/utils/payment-terms';

const TODAY = '2026-12-28';

describe('Tableau de bord : un indicateur et son graphique couvrent les mêmes jours', () => {
  it('30 jours, 13 semaines, année civile, avec la période comparable qui précède', () => {
    const month = resolveDashboardPeriod('month', undefined, TODAY);
    expect(month.current).toEqual({ start: '2026-11-29', end: TODAY });
    expect(daysInBounds(month.previous!)).toBe(30);
    expect(month.previous!.end).toBe('2026-11-28');
    expect(daysInBounds(resolveDashboardPeriod('quarter', undefined, TODAY).current!)).toBe(91);
    expect(resolveDashboardPeriod('year', undefined, '2026-03-15').previous).toEqual({ start: '2025-01-01', end: '2025-03-15' });
    expect(resolveDashboardPeriod('all', undefined, TODAY).current).toBeNull();
  });

  it('remet à l’endroit une plage inversée et refuse une date incomplète', () => {
    expect(resolveDashboardPeriod('custom', { start: '2026-12-31', end: '2026-12-01' }, TODAY).current).toEqual({ start: '2026-12-01', end: '2026-12-31' });
    expect(() => resolveDashboardPeriod('custom', { start: '2026-12' , end: TODAY }, TODAY)).toThrow(RangeError);
    expect(() => periodSql('date', { start: "2026-01-01' OR 1=1 --", end: TODAY })).toThrow(RangeError);
  });

  it.each(['month', 'quarter'] as const)('la somme des points est égale au total (%s)', (range) => {
    const { current, bucket } = resolveDashboardPeriod(range, undefined, TODAY);
    const rows = [current!.start, '2026-12-10', current!.end].map((keyStr) => ({ keyStr, total: 1_000 }));
    const points = buildDashboardSeries(current!, bucket, { payments: rows, ledger: [], invoiced: [] }, TODAY);
    expect(points.reduce((sum, p) => sum + p.collected, 0)).toBe(3_000);
  });

  it('pas de pourcentage inventé quand la période précédente est vide', () => {
    expect(growthPercent(500, 0)).toBeNull();
    expect(growthPercent(150, 100)).toBe(50);
  });
});

describe('Années proposées', () => {
  it('suivent les données et l’année en cours, sans trou ni date aberrante', () => {
    expect(listActivityYears(['2023-05-01', '0202-01-01', '9999-01-01', null], '2027-01-01')).toEqual(['2027', '2026', '2025', '2024', '2023']);
    expect(ledgerYears(null, '2019')).toContain('2019');
  });
});

describe('Export : bornes de période', () => {
  it('30 jours, trimestre civil, année, dates choisies', () => {
    expect(resolveExportBounds('30d', {}, TODAY)).toEqual({ start: '2026-11-29', end: TODAY });
    expect(resolveExportBounds('quarter', {}, TODAY)).toEqual({ start: '2026-10-01', end: '2026-12-31' });
    expect(resolveExportBounds('quarter', {}, '2026-02-10')).toEqual({ start: '2026-01-01', end: '2026-03-31' });
    expect(resolveExportBounds('year:2025', {}, TODAY)).toEqual({ start: '2025-01-01', end: '2025-12-31' });
    expect(resolveExportBounds('all', {}, TODAY)).toBeNull();
  });
  it('refuse une plage vide ou inversée', () => {
    expect(exportBoundsError('custom', {})).toMatch(/Choisissez une date/);
    expect(exportBoundsError('custom', { start: '2026-12-31', end: '2026-12-01' })).toMatch(/précède/);
    expect(exportBoundsError('custom', { start: '2026-12-01' })).toBeNull();
  });
});

describe('Livre des comptes : navigation dans les périodes', () => {
  it('passe d’une année à l’autre et connaît la longueur des mois', () => {
    expect(shiftPeriod({ year: '2026', month: '01', day: '' }, -1)).toEqual({ year: '2025', month: '12', day: '' });
    expect(shiftPeriod({ year: '2026', month: '12', day: '' }, 1)).toEqual({ year: '2027', month: '01', day: '' });
    expect(ledgerPeriodBounds({ year: '2028', month: '02', day: '' })).toEqual({ start: '2028-02-01', end: '2028-02-29' });
    expect(ledgerPeriodBounds({ year: 'all', month: 'all', day: '' })).toBeNull();
    expect(describePeriod(currentMonthPeriod(TODAY))).toBe('décembre 2026');
  });
  it('n’envoie au serveur que les filtres actifs', () => {
    expect(toLedgerFilters({ period: { year: 'all', month: 'all', day: '' }, type: 'ALL', category: 'all', search: '  ' })).toEqual({});
    expect(toLedgerFilters({ period: { year: '2026', month: '12', day: TODAY }, type: 'IN', category: 'all', search: ' loyer ' })).toEqual({
      startDate: TODAY, endDate: TODAY, type: 'IN', search: 'loyer',
    });
  });
});

describe('Dates des documents', () => {
  it('ajoute des jours sans décalage de fuseau', () => {
    expect(addDaysIso('2026-12-28', 30)).toBe('2027-01-27');
    expect(addDaysIso('2028-02-28', 1)).toBe('2028-02-29');
    expect(toIsoDay('28/12/2026')).toBe('2026-12-28');
    expect(toIsoDay('pas une date', 'repli')).toBe('repli');
  });
  it('refuse une échéance avant la date de la facture, accepte le même jour', () => {
    expect(documentDatesError('facture', TODAY, '2026-12-27')).toMatch(/échéance/);
    expect(documentDatesError('devis', TODAY, '2026-12-27')).toMatch(/validité/);
    expect(documentDatesError('facture', TODAY, TODAY)).toBeNull();
  });
  it('affiche les horodatages SQLite (temps universel) à l’heure du Gabon', () => {
    expect(formatTimestamp('2026-12-28 23:30:00')).toBe('29/12/2026 à 00:30');
    expect(formatTimestampDay('2026-12-28T10:00:00Z')).toBe('28/12/2026');
    expect(formatTimestamp('')).toBe('—');
  });
});

describe('Conditions de règlement', () => {
  it('l’échéance suit le délai choisi dans les paramètres', () => {
    expect(defaultDueDate('2026-12-01', 'Conditions de règlement : À 60 jours')).toBe('2027-01-30');
    expect(defaultDueDate('2026-12-01', 'Conditions de règlement : Paiement comptant à réception')).toBe('2026-12-01');
    expect(defaultDueDate('2026-01-10', 'Conditions de règlement : À 45 jours fin de mois')).toBe('2026-02-28');
    expect(defaultDueDate('2026-12-01', '')).toBe('2026-12-31');
    expect(resolveDueDate('2026-12-01', '2026-12-15', 'Conditions de règlement : À 60 jours')).toBe('2026-12-15');
  });
  it('change le délai et le mode sans toucher au reste du texte', () => {
    const text = writePaymentMode(writePaymentDelay('Merci de votre confiance.', 'À 15 jours'), 'Chèque');
    expect(text.split('\n')).toEqual(['Merci de votre confiance.', 'Conditions de règlement : À 15 jours', 'Mode de règlement : Chèque']);
    expect(readPaymentDelay(text)).toBe('À 15 jours');
    expect(readPaymentMode(text)).toBe('Chèque');
    expect(writePaymentDelay(text, 'À 60 jours').match(/Conditions de règlement/g)).toHaveLength(1);
  });
});
