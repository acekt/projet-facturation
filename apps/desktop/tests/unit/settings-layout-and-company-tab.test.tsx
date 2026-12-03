import { describe, it, expect } from 'vitest';
import * as React from 'react';
import { render, screen } from '@testing-library/react';
import { CompanySettingsTab } from '@/components/features/settings/CompanySettingsTab';
import type { Settings } from '@/lib/store';

describe('LOT 3 : Settings Layout & CompanySettingsTab Design System (DevSecOps / 12-Factor App)', () => {
  const baseSettings: Settings = {
    id: 1,
    companyName: 'Global Maintenance SARL',
    legalForm: 'SARL',
    email: 'contact@global-maintenance.ga',
    phone: '+241 01 23 45 67',
    nif: '123456789',
    rccm: 'RG-2026-B-1234',
    address: 'Zone Industrielle Oloumi, Libreville',
    logo: '',
    tvaRate: 18,
    cssRate: 1,
    tpsRate: 9.5,
    sessionTimeout: 60,
    smtpHost: 'smtp.office365.com',
    smtpPort: 587,
    smtpUser: 'facturation@global-maintenance.ga',
    smtpPass: 'secret',
    smtpSecure: false,
    bankName: '',
    bankAgency: '',
    accountNumber: '',
    iban: '',
    swiftCode: '',
    invoicePrefix: 'FAC',
    quotePrefix: 'DEV',
    companyCode: 'GM',
    mentionsLegales: '',
  };

  it('1. Affiche /logo.png par défaut avec badge "Logo par défaut" et overlay "Modifier le logo" si logo vide', () => {
    render(
      <CompanySettingsTab
        formData={baseSettings}
        setFormData={() => {}}
        errors={{}}
        setErrors={() => {}}
        isAdmin={true}
      />
    );

    const logoImg = screen.getByAltText('Logo preview') as HTMLImageElement;
    expect(logoImg).toBeDefined();
    expect(logoImg.getAttribute('src')).toBe('/logo.png');

    expect(screen.getByText('Logo par défaut')).toBeDefined();
    expect(screen.getByText('Modifier le logo')).toBeDefined();
  });

  it('2. Affiche le logo personnalisé et l\'action "Remplacer le logo" lorsque formData.logo est défini', () => {
    const customSettings: Settings = {
      ...baseSettings,
      logo: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
    };

    render(
      <CompanySettingsTab
        formData={customSettings}
        setFormData={() => {}}
        errors={{}}
        setErrors={() => {}}
        isAdmin={true}
      />
    );

    const logoImg = screen.getByAltText('Logo preview') as HTMLImageElement;
    expect(logoImg.getAttribute('src')).toContain('data:image/png;base64');
    expect(screen.getByText('Remplacer le logo')).toBeDefined();
    expect(screen.getByText(/Supprimer le logo/i)).toBeDefined();
  });

  it('3. DevSecOps : Aucun secret ni champ de saisie SMTP n\'est présent dans l\'interface utilisateur', () => {
    render(
      <CompanySettingsTab
        formData={baseSettings}
        setFormData={() => {}}
        errors={{}}
        setErrors={() => {}}
        isAdmin={true}
      />
    );

    // Les champs de saisie SMTP sensibles ne doivent plus exister dans le DOM
    expect(screen.queryByPlaceholderText("Entrez l'hôte du serveur SMTP")).toBeNull();
    expect(screen.queryByPlaceholderText("Entrez l'adresse email d'expédition")).toBeNull();
    expect(screen.queryByPlaceholderText("Entrez le port SMTP")).toBeNull();
    expect(screen.queryByRole('button', { name: /Tester la connexion/i })).toBeNull();
  });

  it('4. DevSecOps : Affiche le badge de statut serveur SMTP (.env) discret et professionnel', () => {
    render(
      <CompanySettingsTab
        formData={baseSettings}
        setFormData={() => {}}
        errors={{}}
        setErrors={() => {}}
        isAdmin={true}
      />
    );

    const badge = screen.getByTestId('smtp-env-status-badge');
    expect(badge).toBeDefined();
    expect(badge.textContent).toContain("Service d'envoi de courriels transactionnels");
    expect(badge.textContent).toContain("actif");
  });

  it('5. La grille CompanySettingsTab utilise une disposition pleine largeur xl:grid-cols-12 / col-span-12', () => {
    const { container } = render(
      <CompanySettingsTab
        formData={baseSettings}
        setFormData={() => {}}
        errors={{}}
        setErrors={() => {}}
        isAdmin={true}
      />
    );

    const rootGrid = container.firstChild as HTMLElement;
    expect(rootGrid.className).toContain('grid');
    expect(rootGrid.className).toContain('xl:grid-cols-12');

    const card = rootGrid.querySelector('.xl\\:col-span-12');
    expect(card).toBeDefined();
  });
});
