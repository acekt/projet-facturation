import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as React from 'react';
import { render, screen } from '@testing-library/react';
import {
  OHADA_LEGAL_FORMS,
  GABONESE_BANKS,
  TAX_REGIMES,
  PAYMENT_DELAYS,
  PAYMENT_MODES,
  GABON_CITIES,
  SESSION_TIMEOUT_OPTIONS,
} from '@/lib/constants/company';
import { CompanySettingsTab } from '@/components/features/settings/CompanySettingsTab';
import { BillingSettingsTab } from '@/components/features/settings/BillingSettingsTab';
import { BankSettingsTab } from '@/components/features/settings/BankSettingsTab';
import { SecuritySettingsTab } from '@/components/features/settings/SecuritySettingsTab';
import { StepIdentity } from '@/app/setup/components/StepIdentity';
import { StepBilling } from '@/app/setup/components/StepBilling';
import { StepBank } from '@/app/setup/components/StepBank';
import { StepSecurity } from '@/app/setup/components/StepSecurity';
import { StepAdmin } from '@/app/setup/components/StepAdmin';
import { SetupLeftPanel } from '@/app/setup/components/SetupLeftPanel';
import { companyDraft } from '@/app/setup/hooks/useSetupWizard';
import { DEFAULT_COMPANY_LOGO_DATA_URI } from '@/lib/constants/company-logo';
import type { Settings } from '@/lib/store';

/** L'année des numéros suit la date du jour. */
const YEAR = new Date().getFullYear();

describe('PARITÉ STRUCTURELLE & FONCTIONNELLE ONBOARDING <-> PARAMÈTRES', () => {
  const baseSettings: Settings = {
    id: 1,
    companyName: 'Global Maintenance',
    legalForm: 'SARL',
    email: 'contact@global-maintenance.ga',
    phone: '+241 01 23 45 67',
    nif: '123456NIF',
    rccm: 'GA-LBV-2026-B01',
    address: 'Boulevard Triomphal, Libreville, Gabon',
    logo: '',
    tvaRate: 18,
    cssRate: 1,
    tpsRate: 0,
    sessionTimeout: 60,
    smtpHost: '',
    smtpPort: 587,
    smtpUser: '',
    smtpPass: '',
    smtpSecure: false,
    bankName: 'BGFIBank Gabon',
    bankAgency: 'Agence Centrale - Libreville',
    accountNumber: '40001 01234 56789012345 67',
    iban: 'GA21 4000 1012 3456 7890 1234 567',
    swiftCode: 'BGFIGALX',
    invoicePrefix: 'FAC',
    quotePrefix: 'DEV',
    companyCode: 'GM',
    mentionsLegales: 'Conditions de règlement : À 30 jours',
  };

  const mockWizard = {
    step: 1 as const,
    setStep: vi.fn(),
    companyTab: 'identity' as const,
    setCompanyTab: vi.fn(),
    loading: false,
    errors: {} as Record<string, string>,
    submitError: null,
    errorCount: 0,
    clearError: vi.fn(),
    goToAdmin: vi.fn(),
    companyName: 'Global Maintenance',
    setCompanyName: vi.fn(),
    legalForm: 'SARL',
    setLegalForm: vi.fn(),
    isCustomLegalForm: false,
    setIsCustomLegalForm: vi.fn(),
    customLegalFormValue: '',
    setCustomLegalFormValue: vi.fn(),
    city: 'Libreville',
    handleSelectCity: vi.fn(),
    nif: '123456NIF',
    setNif: vi.fn(),
    rccm: 'GA-LBV-2026-B01',
    setRccm: vi.fn(),
    address: 'Boulevard Triomphal, Libreville, Gabon',
    setAddress: vi.fn(),
    companyPhone: '+241 01 23 45 67',
    setCompanyPhone: vi.fn(),
    companyEmail: 'contact@global-maintenance.ga',
    setCompanyEmail: vi.fn(),
    logo: null,
    setLogo: vi.fn(),
    documentModel: null as string | null,
    setDocumentModel: vi.fn(),
    documentColor: null as string | null,
    setDocumentColor: vi.fn(),
    companyCode: 'GM',
    setCompanyCode: vi.fn(),
    isCodeCustom: false,
    setIsCodeCustom: vi.fn(),
    taxRegime: 'standard',
    handleSelectTaxRegime: vi.fn(),
    tvaRate: 18.0,
    setTvaRate: vi.fn(),
    cssRate: 1.0,
    setCssRate: vi.fn(),
    tpsRate: 0.0,
    setTpsRate: vi.fn(),
    paymentDelay: 'À 30 jours',
    setPaymentDelay: vi.fn(),
    paymentMode: 'Virement Bancaire',
    setPaymentMode: vi.fn(),
    mentionsLegales: 'Conditions de règlement : À 30 jours',
    setMentionsLegales: vi.fn(),
    bankName: 'BGFIBank Gabon',
    setBankName: vi.fn(),
    isCustomBank: false,
    setIsCustomBank: vi.fn(),
    customBankValue: '',
    setCustomBankValue: vi.fn(),
    handleSelectBank: vi.fn(),
    bankAgency: 'Agence Centrale - Libreville',
    setBankAgency: vi.fn(),
    accountNumber: '40001 01234 56789012345 67',
    setAccountNumber: vi.fn(),
    swiftCode: 'BGFIGALX',
    setSwiftCode: vi.fn(),
    iban: 'GA21 4000 1012 3456 7890 1234 567',
    setIban: vi.fn(),
    sessionTimeout: 60,
    setSessionTimeout: vi.fn(),
    name: 'Christian Apinda',
    setName: vi.fn(),
    handleAdminNameChange: vi.fn(),
    username: 'c.apinda',
    setUsername: vi.fn(),
    isUsernameCustom: false,
    setIsUsernameCustom: vi.fn(),
    email: 'c.apinda@global-maintenance.ga',
    setEmail: vi.fn(),
    password: 'Password123!',
    setPassword: vi.fn(),
    phone: '+241 07 00 00 00',
    setPhone: vi.fn(),
    handleCompanyNameChange: vi.fn(),
    handleSelectLegalForm: vi.fn(),
    handleNextStep: vi.fn(),
    handleSubmit: vi.fn(),
    computedInvoicePrefix: 'FAC',
    computedQuotePrefix: 'DEV',
  };

  it('1. Forme Juridique OHADA : Les options sont strictement identiques entre Onboarding et Paramètres', () => {
    expect(OHADA_LEGAL_FORMS.length).toBeGreaterThanOrEqual(8);
    expect(OHADA_LEGAL_FORMS.some((f) => f.value === 'SARL')).toBe(true);
    expect(OHADA_LEGAL_FORMS.some((f) => f.value === 'SUARL')).toBe(true);
    expect(OHADA_LEGAL_FORMS.some((f) => f.value === 'SA')).toBe(true);
    expect(OHADA_LEGAL_FORMS.some((f) => f.value === 'SAS')).toBe(true);
    expect(OHADA_LEGAL_FORMS.some((f) => f.value === 'SASU')).toBe(true);
    expect(OHADA_LEGAL_FORMS.some((f) => f.value === 'EI')).toBe(true);
    expect(OHADA_LEGAL_FORMS.some((f) => f.value === 'GIE')).toBe(true);
    expect(OHADA_LEGAL_FORMS.some((f) => f.value === 'Autre')).toBe(true);
  });

  it('2. Banques Gabonaises : Les options SWIFT et préfixes RIB sont complets et conformes', () => {
    expect(GABONESE_BANKS.length).toBe(6);
    const bgfi = GABONESE_BANKS.find((b) => b.name === 'BGFIBank Gabon');
    expect(bgfi?.swift).toBe('BGFIGALX');
    expect(bgfi?.ribPrefix).toBe('40001');

    const bicig = GABONESE_BANKS.find((b) => b.name.includes('AFG Bank Gabon'));
    expect(bicig?.swift).toBe('BICIGALX');
  });

  it('3. Fiscalité & Régimes : Taux DGI Gabon standard (18% + 1%) sans cumul abusif avec TPS', () => {
    const standard = TAX_REGIMES.find((r) => r.id === 'standard');
    expect(standard?.tva).toBe(18);
    expect(standard?.css).toBe(1);
    expect(standard?.tps).toBe(0);

    const tps = TAX_REGIMES.find((r) => r.id === 'tps');
    expect(tps?.tva).toBe(0);
    expect(tps?.css).toBe(0);
    expect(tps?.tps).toBe(9.5);
  });

  it('4. SetupLeftPanel : montre la vraie feuille, avec le logo par défaut, le numéro et le même total qu\'une vraie facture', () => {
    render(<SetupLeftPanel wizard={mockWizard as any} />);

    expect(screen.getByAltText('Logo').getAttribute('src')).toBe(DEFAULT_COMPANY_LOGO_DATA_URI);
    expect(screen.getByText('Global Maintenance')).toBeDefined();
    expect(screen.getByText(`N° FAC-001/GM/${YEAR}`)).toBeDefined();

    // CSS 1 % de 555 000 = 5 550 ; TVA 18 % de 560 550 = 100 899 ; total 661 449 (ADR-0106). L'aperçu calculait la TVA
    // sans la CSS et annonçait un montant qu'aucune facture émise ne donnait.
    expect(screen.getAllByText(/^661\s449\sFCFA$/).length).toBeGreaterThan(0);
    expect(screen.getByText(/^100\s899\sFCFA$/)).toBeDefined();
    expect(screen.getByText(/^5\s550\sFCFA$/)).toBeDefined();
    // Pas de TPS dans le régime standard
    expect(screen.queryByText(/TPS/i)).toBeNull();
  });

  it('4 bis. L\'aperçu et l\'enregistrement partent des mêmes réglages', () => {
    const draft = companyDraft({ ...mockWizard, address: '  ', companyCode: '', paymentDelay: 'À 60 jours', paymentMode: 'Chèque' });
    expect(draft.address).toBe('Libreville, Gabon');
    expect(draft.companyCode).toBe('GAB');
    expect(draft.mentionsLegales).toContain('À 60 jours');
    expect(draft.mentionsLegales).toContain('Chèque');
    expect(draft.invoicePrefix).toBe('FAC');
  });

  it('4 ter. À l\'étape 2, le badge reprend le compte en cours de création, sans gêner les lecteurs d\'écran', () => {
    const { container } = render(<SetupLeftPanel wizard={{ ...mockWizard, step: 2 } as any} />);
    expect(screen.queryByText(`N° FAC-001/GM/${YEAR}`)).toBeNull();
    const badge = container.querySelector('[aria-hidden="true"].relative');
    expect(badge?.textContent).toContain('Christian Apinda');
    expect(badge?.textContent).toContain('c.apinda');
    expect(badge?.textContent).toContain('Global Maintenance');
  });

  it('5. StepAdmin : Contient le champ identifiant username et les boutons de navigation', () => {
    render(<StepAdmin wizard={mockWizard as any} />);

    expect(screen.getByLabelText(/Identifiant de connexion/i)).toBeDefined();
    expect(screen.getByLabelText(/Nom et prénom/i)).toBeDefined();
    expect(screen.getByLabelText(/E-mail de connexion/i)).toBeDefined();
    expect(screen.getByRole('button', { name: /Lancer Facturier/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Retour/i })).toBeDefined();
  });

  it('6. Paramètres - BillingSettingsTab : Affiche les 3 prévisualisations légales et le sélecteur de régime', () => {
    render(
      <BillingSettingsTab
        formData={baseSettings}
        setFormData={vi.fn()}
        errors={{}}
        setErrors={vi.fn()}
        isAdmin={true}
      />
    );

    expect(screen.getByText(`FAC-001/GM/${YEAR}`)).toBeDefined();
    expect(screen.getByText(`DEV-001/GM/${YEAR}`)).toBeDefined();
    expect(screen.getByText(`AVR-001/GM/${YEAR}`)).toBeDefined();
  });

  it('7. Paramètres - SecuritySettingsTab : Supporte les options unifiées de session (15, 30, 60, 240, Jamais)', () => {
    render(
      <SecuritySettingsTab
        formData={baseSettings}
        setFormData={vi.fn()}
        errors={{}}
        setErrors={vi.fn()}
        isAdmin={true}
      />
    );

    expect(screen.getByRole('button', { name: /15 min/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /30 min/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /60 min \(Recommandé\)/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /4 heures/i })).toBeDefined();
    expect(screen.getByRole('button', { name: /Jamais/i })).toBeDefined();
  });

  it('8. Entreprise et banque : mêmes champs, dans le même ordre, à l\'installation et dans les paramètres', () => {
    const fieldIds = (element: React.ReactElement) => {
      const { container, unmount } = render(element);
      const ids = [...container.querySelectorAll('input:not([type="file"]), button[role="combobox"]')].map((field) => field.id);
      unmount();
      return ids;
    };
    const settingsProps = { formData: baseSettings, setFormData: vi.fn(), errors: {}, setErrors: vi.fn(), isAdmin: true };

    const identity = fieldIds(<StepIdentity wizard={mockWizard as any} />);
    expect(identity).toHaveLength(8);
    expect(fieldIds(<CompanySettingsTab {...settingsProps} />)).toEqual(identity);

    const bank = fieldIds(<StepBank wizard={mockWizard as any} />);
    expect(bank).toHaveLength(6);
    expect(fieldIds(<BankSettingsTab {...settingsProps} />)).toEqual(bank);
  });
});
