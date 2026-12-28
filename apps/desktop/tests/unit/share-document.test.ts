import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { toast } from 'sonner';
import { ShareService } from '../../lib/services/ShareService';
import { formatCurrency } from '../../lib/utils';
import { ShareDocumentModal } from '@/components/features/share/ShareDocumentModal';
import { sendDocumentEmailInAppAction } from '@/app/actions/share.actions';
import fs from 'fs';
import path from 'path';

// Fenêtre de partage (réponse « SMTP non configuré ») : actions serveur, export PDF, rendu A4 et store simulés.
// `storeState` garde des références stables : la fenêtre se réinitialise quand `settings` change de référence.
const storeState = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));
vi.mock('@/lib/store', () => ({ useStore: (selector: (s: Record<string, unknown>) => unknown) => selector(storeState.current) }));
vi.mock('@/app/actions/share.actions', () => ({
  logDocumentShareAction: vi.fn(),
  sendDocumentEmailInAppAction: vi.fn(),
  testSmtpConnectionAction: vi.fn(),
}));
vi.mock('@/app/actions/client.actions', () => ({ updateClient: vi.fn() }));
vi.mock('@/app/actions/settings.actions', () => ({ updateSettings: vi.fn(), clearSmtpPasswordAction: vi.fn() }));
vi.mock('@/lib/electron-print', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/electron-print')>()),
  exportElementToPdfBase64: vi.fn().mockResolvedValue({ pdfBase64: 'JVBERi0xLjQ=' }),
  exportElementToPdfDialog: vi.fn(),
}));
vi.mock('@/components/document-a4', () => ({ DocumentA4: () => null }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), info: vi.fn(), warning: vi.fn() } }));

describe('ShareService', () => {
  describe('normalizePhoneForWhatsApp & isValidWhatsAppPhone (Séparation stricte phone vs email)', () => {
    it('should strip spaces and dashes', () => {
      // ADR-0106 : vers l'international, le « 0 » national disparaît (077 12 34 56 → +241 77 12 34 56).
      expect(ShareService.normalizePhoneForWhatsApp(' 077-12 34 56 ')).toBe('+24177123456');
    });

    it('should add +241 prefix for 8 digit local numbers', () => {
      expect(ShareService.normalizePhoneForWhatsApp('77123456')).toBe('+24177123456');
    });

    it("traduit un numéro d'avant 2019 vers le plan de numérotation actuel", () => {
      expect(ShareService.normalizePhoneForWhatsApp('06 52 39 10')).toBe('+24166523910');
      expect(ShareService.normalizePhoneForWhatsApp('07 28 01 50')).toBe('+24177280150');
      expect(ShareService.normalizePhoneForWhatsApp('+241 04 08 14 14')).toBe('+24174081414');
      expect(ShareService.normalizePhoneForWhatsApp('01 71 71 71')).toBe('+24111717171');
      // 03 ne figure pas dans la table de conversion : le numéro est laissé tel quel.
      expect(ShareService.normalizePhoneForWhatsApp('03 12 34 56')).toBe('+24103123456');
    });

    it('should add +241 prefix for 9 digit local numbers', () => {
      expect(ShareService.normalizePhoneForWhatsApp('077123456')).toBe('+24177123456');
    });

    it('should handle 00 prefix for international numbers', () => {
      expect(ShareService.normalizePhoneForWhatsApp('0033612345678')).toBe('+33612345678');
    });

    it('should leave international numbers with + intact', () => {
      expect(ShareService.normalizePhoneForWhatsApp('+33612345678')).toBe('+33612345678');
    });

    it('should strictly reject email addresses in phone normalization and validation', () => {
      expect(ShareService.normalizePhoneForWhatsApp('relations.entreprises@bgfi.com')).toBe('');
      expect(ShareService.normalizePhoneForWhatsApp('client12345678@domaine.ga')).toBe('');
      expect(ShareService.isValidWhatsAppPhone('relations.entreprises@bgfi.com')).toBe(false);
      expect(ShareService.isValidWhatsAppPhone('client12345678@domaine.ga')).toBe(false);
      expect(ShareService.isValidWhatsAppPhone('')).toBe(false);
      expect(ShareService.isValidWhatsAppPhone('+241')).toBe(false);
      expect(ShareService.isValidWhatsAppPhone('12345')).toBe(false);
      expect(ShareService.isValidWhatsAppPhone('+241 77 00 00 00')).toBe(true);
    });
  });

  describe('generateDocumentMessage (Formatage WhatsApp vs Email & Accord grammatical)', () => {
    const sampleInvoice: any = {
      id: 'inv-1',
      number: 'FAC-005/GM/2026',
      clientId: 'cli-1',
      clientName: 'BGFI Bank Gabon',
      date: '2026-11-04',
      dueDate: '2026-12-04',
      subtotal: 1000000,
      discount: 0,
      taxBase: 1000000,
      cssAmount: 10000,
      tpsAmount: 0,
      tvaAmount: 180000,
      total: 1190000,
      items: [],
      payments: [],
    };

    const sampleQuote: any = {
      id: 'quo-1',
      number: 'DEV-012/GM/2026',
      clientId: 'cli-1',
      clientName: 'BGFI Bank Gabon',
      date: '2026-11-04',
      validUntil: '2026-12-04',
      subtotal: 500000,
      discount: 0,
      taxBase: 500000,
      cssAmount: 5000,
      tpsAmount: 0,
      tvaAmount: 90000,
      total: 595000,
      items: [],
    };

    const sampleCreditNote: any = {
      id: 'cn-1',
      number: 'AV-001/GM/2026',
      invoiceId: 'inv-1',
      clientId: 'cli-1',
      clientName: 'BGFI Bank Gabon',
      date: '2026-11-04',
      subtotal: 200000,
      taxBase: 200000,
      cssAmount: 2000,
      tpsAmount: 0,
      tvaAmount: 36000,
      total: 238000,
      reason: 'Remise commerciale sur facture',
      items: [],
    };

    it('should use feminine agreement "Facture ... émise" and masculine "Devis ... émis" / "Avoir ... émis"', () => {
      const invMsg = ShareService.generateDocumentMessage(
        sampleInvoice,
        'invoice',
        'Global Maintenance',
        'email'
      );
      expect(invMsg).toContain('Voici votre Facture N° FAC-005/GM/2026 émise par Global Maintenance.');

      const quoMsg = ShareService.generateDocumentMessage(
        sampleQuote,
        'quote',
        'Global Maintenance',
        'email'
      );
      expect(quoMsg).toContain('Voici votre Devis N° DEV-012/GM/2026 émis par Global Maintenance.');

      const cnMsg = ShareService.generateDocumentMessage(
        sampleCreditNote,
        'credit_note',
        'Global Maintenance',
        'email'
      );
      expect(cnMsg).toContain('Voici votre Avoir N° AV-001/GM/2026 émis par Global Maintenance.');
    });

    it('should strip all asterisks (*) and underscores (_) when channel === "email"', () => {
      const emailMsg = ShareService.generateDocumentMessage(
        sampleInvoice,
        'invoice',
        'Global Maintenance',
        'email'
      );
      expect(emailMsg).not.toContain('*');
      expect(emailMsg).not.toContain('_');

      const whatsappMsg = ShareService.generateDocumentMessage(
        sampleInvoice,
        'invoice',
        'Global Maintenance',
        'whatsapp'
      );
      expect(whatsappMsg).toContain('*Client :*');
      expect(whatsappMsg).toContain('*Montant Total TTC :*');
    });

    it('should only display taxes whose amount is strictly greater than 0', () => {
      const msg = ShareService.generateDocumentMessage(
        sampleInvoice,
        'invoice',
        'Global Maintenance',
        'email'
      );
      expect(msg).toContain('CSS (1\u00a0%) :');
      expect(msg).toContain('TVA (18\u00a0%) :');
      expect(msg).not.toContain('TPS (');
    });

    it('should generate a clean email subject with document number and company name', () => {
      const subject = ShareService.generateEmailSubject(
        sampleInvoice,
        'invoice',
        'Global Maintenance'
      );
      expect(subject).toBe('Facture N° FAC-005/GM/2026 — Global Maintenance');
    });

    it('should generate email HTML with financial table and without duplicate amounts in text paragraphs', () => {
      const emailHtml = ShareService.generateDocumentEmailHtml(
        sampleInvoice,
        'invoice',
        'Global Maintenance'
      );

      // Le tableau récapitulatif HTML doit contenir les montants
      expect(emailHtml).toContain('Montant Net HT');
      expect(emailHtml).toContain('Total TTC');
      expect(emailHtml).toContain(formatCurrency(1000000));
      expect(emailHtml).toContain(formatCurrency(1190000));
      expect(emailHtml).toContain('Reste à payer');

      // Les paragraphes <p> ne doivent pas dupliquer ces lignes brutes
      expect(emailHtml).not.toContain('<p style="margin: 0 0 8px 0; color: #1e293b; font-size: 14px; line-height: 1.5;">Montant Net HT :');
      expect(emailHtml).not.toContain('<p style="margin: 0 0 8px 0; color: #1e293b; font-size: 14px; line-height: 1.5;">CSS (');
      expect(emailHtml).not.toContain('<p style="margin: 0 0 8px 0; color: #1e293b; font-size: 14px; line-height: 1.5;">TVA (');
      expect(emailHtml).not.toContain('<p style="margin: 0 0 8px 0; color: #1e293b; font-size: 14px; line-height: 1.5;">Montant Total TTC :');
      expect(emailHtml).not.toContain('<p style="margin: 0 0 8px 0; color: #1e293b; font-size: 14px; line-height: 1.5;">Reste à payer :');
    });
  });

  describe('generateWhatsAppLink', () => {
    it('should build correct wa.me link without +', () => {
      const link = ShareService.generateWhatsAppLink('077123456', 'Bonjour Test');
      expect(link).toBe('https://wa.me/24177123456?text=Bonjour%20Test');
    });
  });

  describe('Integration Verification', () => {
    it('should verify ShareDocumentModal exists and is integrated', () => {
      const modalPath = path.resolve(__dirname, '../../components/features/share/ShareDocumentModal.tsx');
      expect(fs.existsSync(modalPath)).toBe(true);

      const modalContent = fs.readFileSync(modalPath, 'utf8');
      expect(modalContent).toContain('const [phone, setPhone]');
      expect(modalContent).toContain('const [email, setEmail]');
      expect(modalContent).toContain('DocumentA4');

      const invoicesPath = path.resolve(__dirname, '../../components/pages/invoices/InvoiceViews.tsx');
      const invoicesContent = fs.readFileSync(invoicesPath, 'utf8');
      expect(invoicesContent).toContain('ShareDocumentModal');

      const quotesPath = path.resolve(__dirname, '../../components/pages/quotes/QuoteViews.tsx');
      const quotesContent = fs.readFileSync(quotesPath, 'utf8');
      expect(quotesContent).toContain('ShareDocumentModal');

      const fullscreenPath = path.resolve(__dirname, '../../components/fullscreen-document-viewer.tsx');
      const fullscreenContent = fs.readFileSync(fullscreenPath, 'utf8');
      expect(fullscreenContent).toContain('ShareDocumentModal');
    });

    it('should replace /logo.png with Base64 Data URI in buildPrintHtml to prevent broken image in PDF', async () => {
      const { buildPrintHtml } = await import('../../lib/electron-print');
      const html = buildPrintHtml('<div class="doc-a4"><img src="/logo.png" alt="Logo" /></div>', false);
      expect(html).not.toContain('src="/logo.png"');
      expect(html).toContain('data:image/png;base64,');
    });
  });
});

describe('ShareDocumentModal — réponse « SMTP non configuré » du serveur', () => {
  const CLIENT = { id: 'cli-t', name: 'Client test (fictif)', email: 'client@exemple.test', phone: '+241 000 00 01', status: 'active' };
  const INVOICE = {
    id: 'inv-t', number: 'FAC-T-1', clientId: 'cli-t', clientName: 'Client test (fictif)', clientEmail: 'client@exemple.test',
    date: '2026-12-05', dueDate: '2026-12-31', items: [], subtotal: 10000, total: 10000, status: 'UNPAID',
  };
  const withRole = (role: string) => {
    storeState.current = {
      settings: { companyName: 'Société test', smtpHost: '', smtpUser: '', smtpPassConfigured: false },
      setSettings: vi.fn(),
      clients: [CLIENT],
      updateClient: vi.fn(),
      user: { id: 'u-t', role },
    };
  };
  const sendEmail = async () => {
    const user = userEvent.setup();
    render(React.createElement(ShareDocumentModal, { open: true, onOpenChange: vi.fn(), document: INVOICE as never, type: 'invoice' }));
    await user.click(screen.getByRole('tab', { name: /E-mail/ }));
    expect(screen.queryByText('Hôte SMTP')).toBeNull();
    await user.click(screen.getByRole('button', { name: /Envoyer maintenant/ }));
    await waitFor(() => expect(sendDocumentEmailInAppAction).toHaveBeenCalledTimes(1));
  };

  beforeEach(() => {
    vi.mocked(sendDocumentEmailInAppAction).mockReset();
    vi.mocked(toast.info).mockClear();
    vi.mocked(toast.error).mockClear();
  });

  it("code SMTP_NOT_CONFIGURED : l'administrateur voit le formulaire de configuration rapide", async () => {
    withRole('admin');
    vi.mocked(sendDocumentEmailInAppAction).mockResolvedValue({ success: false, code: 'SMTP_NOT_CONFIGURED', error: 'SMTP non configuré' } as never);
    await sendEmail();
    expect(await screen.findByText('Hôte SMTP')).toBeTruthy();
    expect(toast.info).toHaveBeenCalledTimes(1);
    expect(toast.error).not.toHaveBeenCalled();
    // Premier affichage de la fenêtre (aperçu A4 compris) : plus de 5 s quand la machine est chargée.
  }, 20000);

  it("code SMTP_NOT_CONFIGURED : l'opérateur est informé, sans formulaire de configuration", async () => {
    withRole('user');
    vi.mocked(sendDocumentEmailInAppAction).mockResolvedValue({ success: false, code: 'SMTP_NOT_CONFIGURED', error: 'SMTP non configuré' } as never);
    await sendEmail();
    await waitFor(() => expect(toast.info).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Hôte SMTP')).toBeNull();
  });

  it("autre erreur : message d'échec, le formulaire de configuration reste fermé", async () => {
    withRole('admin');
    vi.mocked(sendDocumentEmailInAppAction).mockResolvedValue({ success: false, code: 'RECIPIENT_NOT_ALLOWED', error: 'Destinataire refusé' } as never);
    await sendEmail();
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Échec de l'envoi de l'e-mail", { description: 'Destinataire refusé' }));
    expect(toast.info).not.toHaveBeenCalled();
    expect(screen.queryByText('Hôte SMTP')).toBeNull();
  });
});
