/**
 * Modèles de document (ADR-0110) : l'entreprise choisit l'apparence de sa feuille, jamais son contenu.
 */
import * as React from 'react';
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), loading: vi.fn(), dismiss: vi.fn() } }));
vi.mock('@/lib/hooks/useBackups', () => ({ useBackups: () => ({ backups: [], status: { pending: null, lastResult: null }, error: null, reload: vi.fn() }) }));
vi.mock('@/lib/hooks/useCloudState', () => ({ useCloudState: () => ({ state: null, refresh: vi.fn() }) }));
vi.mock('@/app/actions/user.actions', () => ({ getUsers: vi.fn().mockResolvedValue({ success: false }) }));
vi.mock('@/app/actions/setup.actions', () => ({ setupApp: vi.fn() }));
vi.mock('@/app/actions/settings.actions', () => ({
  updateSettings: vi.fn(),
  clearSmtpPasswordAction: vi.fn(),
  getNextDocumentNumbers: vi.fn().mockResolvedValue({
    success: true,
    data: { invoice: 'FAC-152/ADS/2026', quote: 'DEV-088/ADS/2026', creditNote: 'AVR-013/ADS/2026' },
  }),
}));

import { updateSettings } from '@/app/actions/settings.actions';
import { setupApp } from '@/app/actions/setup.actions';
import { useSetupWizard } from '@/app/setup/hooks/useSetupWizard';
import { DocumentA4 } from '@/components/document-a4';
import { DocumentSheet } from '@/components/features/common/DocumentPreview';
import { DocumentColorChoice, DocumentModelChoice } from '@/components/features/settings/DocumentModelPicker';
import { FullScreenDocumentViewer } from '@/components/fullscreen-document-viewer';
import { SettingsPage } from '@/components/pages/settings';
import { useStore, type Invoice, type Settings } from '@/lib/store';
import {
  chosenColor,
  DOCUMENT_COLORS,
  DOCUMENT_MODEL_IDS,
  DOCUMENT_MODELS,
  documentLookLabel,
  documentModel,
  sheetPalette,
} from '@/lib/utils/document-model';
import { buildPrintableView, type PrintableDocument, type PrintableType } from '@/lib/utils/printable-document';
import { buildSampleDocument } from '@/lib/utils/sample-document';
import { buildSheetContent } from '@/lib/utils/sheet-content';

const SETTINGS = {
  id: 1, companyName: 'Atelier Démo Services', legalForm: 'SARL', nif: '1234567A', rccm: 'GA-LBV-2020-B12', address: 'Rue des Essais, Libreville',
  email: 'contact@atelier.invalid', phone: '+241 01 00 00 00', logo: null, tvaRate: 18, cssRate: 1, tpsRate: 9.5, sessionTimeout: 60,
  bankName: 'Banque fictive', bankAgency: 'Agence du Port', accountNumber: '40001 00000 00000000000 00', swiftCode: 'TESTGALX', iban: 'GA21 0000 0000 0000 0000 0000 000',
  invoicePrefix: 'FAC', quotePrefix: 'DEV', companyCode: 'ADS', mentionsLegales: 'Conditions de règlement : À 30 jours', documentModel: null, documentColor: null,
} as unknown as Settings;
const NUMBERS = { facture: 'FAC-152/ADS/2026', devis: 'DEV-088/ADS/2026', avoir: 'AVR-013/ADS/2026' };
const CLIENT = { id: 'exemple', name: 'Garage du Port', address: 'Zone portuaire', phone: '+241 06 00 00 00', email: 'garage@client.invalid', nif: '7654321B', rccm: 'GA-LBV-2018-A7' };
const plain = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ');

function sample(type: PrintableType): PrintableDocument {
  const doc = buildSampleDocument(type, SETTINGS, NUMBERS, '2026-12-30');
  if (type !== 'facture') return doc;
  const invoice = doc as Invoice;
  return {
    ...invoice, discount: 55_000, status: 'PARTIALLY_PAID',
    payments: [{ id: 'p1', invoiceId: 'exemple', amount: 100_000, date: '2026-12-30', paymentMethod: 'Espèces' }],
  } as unknown as Invoice;
}

const drawSheet = (type: PrintableType, data: PrintableDocument, look: Partial<Settings> = {}) =>
  render(<DocumentA4 data={data as never} type={type} settings={{ ...SETTINGS, ...look }} />).container.querySelector<HTMLElement>('.doc-a4')!;

beforeEach(() => {
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  useStore.setState({ settings: SETTINGS, clients: [CLIENT as never], invoices: [], creditNotes: [], quotes: [], users: [], isDataLoaded: true, user: { id: 'u1', name: 'Awa Démo', role: 'admin' } as never });
  vi.mocked(updateSettings).mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Chaque modèle imprime tout le document', () => {
  const types: PrintableType[] = ['facture', 'devis', 'avoir'];
  it.each(DOCUMENT_MODEL_IDS.flatMap((id) => types.map((type) => [id, type] as const)))('%s, %s', (id, type) => {
    const data = sample(type);
    const view = buildPrintableView(data, type, { settings: SETTINGS, clients: [CLIENT as never], invoices: [], creditNotes: [] });
    const content = buildSheetContent(data, type, view, SETTINGS);
    const printed = plain(drawSheet(type, data, { documentModel: id }).textContent);

    const values = [
      content.number.replace('N°\u00a0', ''),
      ...content.dates.map((line) => line.value),
      ...Object.values(content.company),
      ...[content.client.name, content.client.address, content.client.phone, content.client.email, ...content.client.ids],
      content.subject?.value,
      ...content.items.flatMap((item) => [item.description, item.quantity, item.unitPrice, item.total]),
      ...[...content.amounts, content.total, ...content.settled, ...(content.remaining ? [content.remaining] : []), ...content.bank].map((line) => line.value.replace('−\u00a0', '')),
      ...[content.inWords.words, content.inWords.figures, content.notes, ...content.legal],
    ].filter(Boolean);
    expect(values.length).toBeGreaterThan(30);
    expect(values.filter((value) => !printed.includes(plain(value).trim()))).toEqual([]);

    // Les modèles ajoutés reprennent aussi chaque libellé ; « Classique » garde les siens, d'origine.
    if (id === 'classique') return;
    const labels = [content.title, ...[...content.dates, ...content.amounts, content.total, ...content.settled, ...(content.remaining ? [content.remaining] : []), ...content.bank].map((line) => line.label), content.subject?.label, content.inWords.intro, 'La Direction'];
    expect(labels.filter((label) => label && !printed.includes(plain(label)))).toEqual([]);
  });

  it.each(DOCUMENT_MODEL_IDS)('%s signale un brouillon et une facture annulée', (id) => {
    const invoice = sample('facture');
    expect(drawSheet('facture', { ...invoice, status: 'draft' } as Invoice, { documentModel: id }).textContent).toContain('BROUILLON');
    expect(drawSheet('facture', { ...invoice, status: 'CANCELLED' } as Invoice, { documentModel: id }).textContent).toContain('ANNULÉE');
    expect(drawSheet('facture', invoice, { documentModel: id }).textContent).not.toMatch(/BROUILLON|ANNULÉE/);
  });
});

describe('Les modèles ajoutés supportent le passage d’une page à l’autre', () => {
  it.each(DOCUMENT_MODEL_IDS.slice(1))('%s', (id) => {
    const sheet = drawSheet('facture', sample('facture'), { documentModel: id });
    const table = sheet.querySelector('table')!;
    const [totals, legal] = sheet.querySelectorAll<HTMLElement>('.closing-block');

    expect(table.tHead!.className).toContain('table-header-group');
    // Traits fusionnés : le trait clair d'une ligne recouvrait celui de l'en-tête répété en haut de page.
    expect(table.style.borderCollapse).toBe('separate');
    // La mention légale ne part pas seule sur une dernière page.
    expect(legal.className).toContain('break-before-avoid');
    // Un tableau encadré se ferme au bas de chaque page par son pied, répété comme l'en-tête.
    if (id === 'registre') expect(table.tFoot).not.toBeNull();
    // Un cadre autour du tableau et des totaux est mesuré avant la coupure : il finissait trop court, sous le pied de page.
    for (let box = table.parentElement!; !box.matches('.doc-a4'); box = box.parentElement!) {
      if (box.contains(totals)) expect(box.className).not.toMatch(/\bborder/);
    }
  });
});

describe('Une couleur qui touche le bord de la feuille n’y laisse pas de filet clair', () => {
  it.each(['bandeau', 'colonne'])('%s : elle déborde un peu de la feuille, à l’écran aussi', (id) => {
    const sheet = drawSheet('facture', sample('facture'), { documentModel: id });
    const fills = [...sheet.querySelectorAll<HTMLElement>('[class*="(--a4-fill)"]')].filter((el) => ['-mx-[14mm]', '-mr-[14mm]', 'left-0'].some((edge) => el.classList.contains(edge)));
    expect(fills).toHaveLength(id === 'bandeau' ? 2 : 1);
    for (const fill of fills) expect([...fill.classList].some((name) => /^shadow-\[.*1mm.*--a4-fill/.test(name))).toBe(true);
  });

  it('le cadre, un peu plus large que la feuille, n’a pas de fond blanc', () => {
    const data = sample('facture') as never;
    render(<><DocumentSheet data={data} type="facture" settings={SETTINGS} /><FullScreenDocumentViewer data={data} type="facture" settings={SETTINGS} onClose={vi.fn()} /></>);
    const sheets = document.querySelectorAll('.doc-a4');
    expect(sheets.length).toBeGreaterThanOrEqual(2);
    for (const sheet of sheets) for (let box = sheet.parentElement!; box !== document.body; box = box.parentElement!) expect(box.classList.contains('bg-white')).toBe(false);
  });
});

describe('Sans choix, la feuille reste celle d’origine', () => {
  const html = (look: Partial<Settings>) => {
    const { outerHTML } = drawSheet('facture', sample('facture'), look);
    cleanup();
    return outerHTML;
  };
  it('jamais choisi, choisi exprès ou inconnu de cette version : le même dessin', () => {
    const original = html({});
    expect(original).not.toContain('--a4-fill');
    expect(html({ documentModel: 'classique', documentColor: 'auto' })).toBe(original);
    expect(html({ documentModel: 'modele-d-une-version-future', documentColor: 'n-importe-quoi' })).toBe(original);
  });
  it('la couleur choisie habille aussi « Classique », et chaque modèle garde la sienne sans choix', () => {
    expect(html({ documentColor: '#7c1f3f' })).toContain('--color-brand-primary: #7c1f3f');
    for (const { id, color } of DOCUMENT_MODELS.slice(1)) {
      expect(html({ documentModel: id })).toContain(`--a4-fill: ${color}`);
      expect(html({ documentModel: id, documentColor: '#0B6E8A' })).toContain('--a4-fill: #0b6e8a');
    }
  });
});

describe('Toute couleur donne une feuille lisible', () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: string, b: string) => {
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
  };
  const colors = [...DOCUMENT_COLORS.map(({ value }) => value), ...DOCUMENT_MODELS.map(({ color }) => color), '#ffffff', '#000000', '#ffd400', '#8bc34a', '#ff7f7f', '#00ffff', '#777777'];

  it.each([...new Set<string>(colors)])('%s', (color) => {
    const palette = sheetPalette(color);
    expect(palette.fill).toBe(color);
    expect(contrast(palette.onFill, palette.fill)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.ink, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.ink, palette.soft)).toBeGreaterThanOrEqual(4.5);
    // Le texte secondaire des modèles, posé sur la teinte de « Colonne ».
    expect(contrast('#545e72', palette.soft)).toBeGreaterThanOrEqual(4.5);
  });

  it('les couleurs proposées gardent leur teinte exacte pour les titres', () => {
    for (const { value } of DOCUMENT_COLORS) expect(sheetPalette(value).ink).toBe(value);
    expect(sheetPalette('#ffd400').ink).not.toBe('#ffd400');
  });
  it('se dit en quelques mots', () => {
    expect(documentLookLabel({})).toBe('Classique');
    expect(documentLookLabel({ documentModel: 'bandeau', documentColor: 'auto' })).toBe('Bandeau');
    expect(documentLookLabel({ documentModel: 'bandeau', documentColor: '#0F5C4D' })).toBe('Bandeau, vert forêt');
    expect(documentLookLabel({ documentModel: 'epure', documentColor: '#123456' })).toBe('Épuré, votre couleur');
    expect([chosenColor('#12345'), chosenColor('rouge'), chosenColor(null), documentModel(undefined).id]).toEqual([null, null, null, 'classique']);
  });
});

describe('Choix du modèle et de la couleur', () => {
  it('six feuilles à cocher, avec les réglages de l’entreprise', () => {
    const onChange = vi.fn();
    const { container } = render(<DocumentModelChoice settings={{ ...SETTINGS, documentModel: 'colonne' } as Settings} onChange={onChange} />);
    const radios = screen.getAllByRole<HTMLInputElement>('radio');
    expect(radios.map((radio) => plain(radio.labels?.[0].lastElementChild?.textContent))).toEqual(DOCUMENT_MODELS.map((model) => model.label));
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Colonne' }).checked).toBe(true);
    expect(screen.getByRole('radio', { name: 'Colonne' }).getAttribute('aria-describedby')).toBe(screen.getByText('Vos coordonnées dans une colonne teintée.').id);
    expect(container.querySelectorAll('.doc-a4')).toHaveLength(6);
    expect(container.querySelectorAll('#printable-a4-document')).toHaveLength(0);
    fireEvent.click(screen.getByRole('radio', { name: 'Élégant' }));
    expect(onChange.mock.calls).toEqual([['elegant']]);
  });

  it('couleur du modèle, couleur proposée ou couleur de l’entreprise', () => {
    const onChange = vi.fn();
    const { rerender } = render(<DocumentColorChoice settings={SETTINGS} onChange={onChange} />);
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'Couleur du modèle' }).checked).toBe(true);
    fireEvent.click(screen.getByRole('radio', { name: 'Bordeaux' }));
    fireEvent.change(screen.getByLabelText('Autre couleur'), { target: { value: '#ffd400' } });
    expect(onChange.mock.calls).toEqual([['#7c1f3f'], ['#ffd400']]);

    rerender(<DocumentColorChoice settings={{ ...SETTINGS, documentColor: '#ffd400' } as Settings} onChange={onChange} />);
    expect(screen.getAllByRole<HTMLInputElement>('radio').some((radio) => radio.checked)).toBe(false);
    expect(screen.getByText(/Votre couleur, #ffd400\./).textContent).toContain('assombris');
    fireEvent.click(screen.getByRole('radio', { name: 'Couleur du modèle' }));
    expect(onChange).toHaveBeenLastCalledWith('auto');
  });

  it('un opérateur voit le choix sans pouvoir le changer', () => {
    render(<><DocumentModelChoice settings={SETTINGS} onChange={vi.fn()} disabled /><DocumentColorChoice settings={SETTINGS} onChange={vi.fn()} disabled /></>);
    expect(screen.getAllByRole<HTMLInputElement>('radio').every((radio) => radio.disabled)).toBe(true);
    expect(screen.getByLabelText<HTMLInputElement>('Autre couleur').disabled).toBe(true);
  });
});

describe('Paramètres, « Modèle de document »', () => {
  const openSection = async () => {
    render(<SettingsPage />);
    const tab = await screen.findByRole('tab', { name: /^Modèle de document/ });
    fireEvent.mouseDown(tab, { button: 0 });
    return tab;
  };

  it('montre le document choisi en facture, en devis et en avoir, avec les prochains numéros', async () => {
    await openSection();
    const preview = screen.getByRole('complementary', { name: 'Aperçu sur vos documents' });
    await within(preview).findByText('N° FAC-152/ADS/2026');
    fireEvent.click(within(preview).getByRole('button', { name: 'Devis' }));
    await within(preview).findByText('N° DEV-088/ADS/2026');
    fireEvent.click(within(preview).getByRole('button', { name: 'Avoir' }));
    await within(preview).findByText('N° AVR-013/ADS/2026');
    // La facture corrigée est celle de l'exemple.
    expect(plain(preview.textContent)).toContain('FAC-152/ADS/2026');
  });

  it('un choix s’enregistre avec le reste ; revenir au modèle d’origine n’est pas une modification', async () => {
    vi.mocked(updateSettings).mockResolvedValue({ success: true, data: { ...SETTINGS, documentModel: 'bandeau', documentColor: '#0f5c4d' } } as never);
    const tab = await openSection();
    expect(plain(tab.textContent)).toContain('Classique');
    expect(screen.queryByRole('button', { name: /Enregistrer/ })).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: 'Bandeau' }));
    expect(screen.getByRole('button', { name: /Enregistrer/ })).toBeDefined();
    fireEvent.click(screen.getByRole('radio', { name: 'Classique' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Couleur du modèle' }));
    expect(screen.queryByRole('button', { name: /Enregistrer/ })).toBeNull();

    fireEvent.click(screen.getByRole('radio', { name: 'Bandeau' }));
    fireEvent.click(screen.getByRole('radio', { name: 'Vert forêt' }));
    expect(plain(tab.textContent)).toContain('Bandeau, vert forêt');
    fireEvent.click(screen.getByRole('button', { name: /Enregistrer/ }));
    await waitFor(() => expect(useStore.getState().settings.documentModel).toBe('bandeau'));
    expect(vi.mocked(updateSettings).mock.calls[0][0]).toMatchObject({ documentModel: 'bandeau', documentColor: '#0f5c4d', companyName: 'Atelier Démo Services' });
    await waitFor(() => expect(screen.queryByRole('button', { name: /Enregistrer/ })).toBeNull());
  });

  it('enregistrer un autre réglage ne transforme pas « jamais choisi » en choix', async () => {
    vi.mocked(updateSettings).mockResolvedValue({ success: true, data: SETTINGS } as never);
    render(<SettingsPage />);
    fireEvent.change(await screen.findByLabelText(/^Téléphone/), { target: { value: '+241 02 00 00 00' } });
    fireEvent.click(screen.getByRole('button', { name: /Enregistrer/ }));
    await waitFor(() => expect(updateSettings).toHaveBeenCalledTimes(1));
    expect(vi.mocked(updateSettings).mock.calls[0][0]).toMatchObject({ phone: '+241 02 00 00 00', documentModel: null, documentColor: null });
  });
});

describe('Installation, onglet « Modèle »', () => {
  it('le modèle choisi part avec l’entreprise ; sans choix, rien n’est inventé', async () => {
    vi.mocked(setupApp).mockResolvedValue({ success: false, error: 'arrêt du test' } as never);
    const { result } = renderHook(() => useSetupWizard());
    act(() => {
      result.current.handleCompanyNameChange('Atelier Démo Services');
      result.current.handleAdminNameChange('Awa Démo');
      result.current.setEmail('awa@atelier.invalid');
      result.current.setPassword('Fictif-2026-ok');
    });
    const submit = () => act(async () => { await result.current.handleSubmit({ preventDefault() {} } as React.FormEvent); });
    await submit();
    act(() => {
      result.current.setDocumentModel('registre');
      result.current.setDocumentColor('#96570b');
    });
    await submit();
    expect(vi.mocked(setupApp).mock.calls.map(([payload]) => [payload.documentModel, payload.documentColor])).toEqual([[null, null], ['registre', '#96570b']]);
  });
});
