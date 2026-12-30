'use client';

import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useStore, type Settings } from '@/lib/store';
import { setupApp } from '@/app/actions/setup.actions';
import {
  DEFAULT_COMPANY_CODE,
  TAX_REGIMES,
  GABON_CITIES,
  detectTaxRegime,
  replaceCompanyCity,
} from '@/lib/constants/company';
import { describeActionError } from '@/lib/utils/action-error';
import {
  applyListedBank,
  companyIdentifierErrors,
  deriveCompanyCode,
  isValidGabonNif,
  isValidGabonRccm,
  isValidIban,
} from '@/lib/utils/company-identifiers';
import { EMAIL_ERROR, PHONE_ERROR, isValidEmail, isValidPhone } from '@/lib/utils/contact';
import { PASSWORD_REQUIREMENTS, isPasswordAccepted } from '@/lib/utils/password';
import { writePaymentDelay, writePaymentMode } from '@/lib/utils/payment-terms';
import { normalizeText } from '@/lib/utils/text';

export { isValidGabonNif, isValidGabonRccm, isValidIban };

export type CompanyTab = 'identity' | 'model' | 'billing' | 'bank' | 'security';
export type SetupErrors = Record<string, string>;

/** Onglet où se corrige chaque champ de l'entreprise ; les autres champs appartiennent à l'étape Administrateur. */
const FIELD_TAB: Record<string, CompanyTab> = {
  companyName: 'identity',
  legalForm: 'identity',
  nif: 'identity',
  rccm: 'identity',
  address: 'identity',
  companyPhone: 'identity',
  companyEmail: 'identity',
  logo: 'identity',
  documentModel: 'model',
  documentColor: 'model',
  companyCode: 'billing',
  tvaRate: 'billing',
  cssRate: 'billing',
  tpsRate: 'billing',
  mentionsLegales: 'billing',
  bankName: 'bank',
  bankAgency: 'bank',
  accountNumber: 'bank',
  swiftCode: 'bank',
  iban: 'bank',
  sessionTimeout: 'security',
};

export const fieldTab = (field: string): CompanyTab | undefined => FIELD_TAB[field];

const TAB_ORDER: CompanyTab[] = ['identity', 'model', 'billing', 'bank', 'security'];

const INVOICE_PREFIX = 'FAC';
const QUOTE_PREFIX = 'DEV';

/** Ce que l'étape Entreprise a recueilli. */
interface CompanyFields {
  companyName: string;
  legalForm: string;
  nif: string;
  rccm: string;
  address: string;
  city: string;
  companyPhone: string;
  companyEmail: string;
  logo: string | null;
  /** `null` : jamais choisi, donc la feuille d'origine. */
  documentModel: string | null;
  documentColor: string | null;
  companyCode: string;
  tvaRate: number;
  cssRate: number;
  tpsRate: number;
  paymentDelay: string;
  paymentMode: string;
  mentionsLegales: string;
  bankName: string;
  bankAgency: string;
  accountNumber: string;
  swiftCode: string;
  iban: string;
  sessionTimeout: number;
}

const optional = (value: string) => value.trim() || null;

/** L'entreprise telle qu'elle sera enregistrée. L'aperçu et l'envoi partent d'ici : ils ne peuvent pas se contredire. */
export function companyDraft(fields: CompanyFields) {
  return {
    companyName: fields.companyName.trim(),
    legalForm: fields.legalForm.trim(),
    nif: optional(fields.nif),
    rccm: optional(fields.rccm),
    // La ville affichée fait partie de l'adresse, même si l'on n'a pas touché à la liste.
    address: optional(fields.address) ?? (fields.city ? `${fields.city}, Gabon` : null),
    companyPhone: optional(fields.companyPhone),
    companyEmail: optional(fields.companyEmail),
    logo: fields.logo || null,
    documentModel: fields.documentModel,
    documentColor: fields.documentColor,
    companyCode: fields.companyCode.trim().toUpperCase() || DEFAULT_COMPANY_CODE,
    invoicePrefix: INVOICE_PREFIX,
    quotePrefix: QUOTE_PREFIX,
    tvaRate: fields.tvaRate,
    cssRate: fields.cssRate,
    tpsRate: fields.tpsRate,
    // Le délai et le mode de règlement choisis à l'installation étaient perdus (ADR-0106).
    mentionsLegales: writePaymentMode(writePaymentDelay(fields.mentionsLegales.trim(), fields.paymentDelay), fields.paymentMode),
    bankName: optional(fields.bankName),
    bankAgency: optional(fields.bankAgency),
    accountNumber: optional(fields.accountNumber),
    swiftCode: optional(fields.swiftCode),
    iban: optional(fields.iban),
    sessionTimeout: fields.sessionTimeout,
  };
}

/** Les réglages que donnera cette saisie, pour les documents d'exemple. */
export function draftSettings(fields: CompanyFields): Settings {
  const company = companyDraft(fields);
  return {
    id: 1,
    ...company,
    companyName: company.companyName || 'Votre entreprise',
    phone: company.companyPhone,
    email: company.companyEmail,
  } as Settings;
}

export function useSetupWizard() {
  const router = useRouter();
  const setUser = useStore((state) => state.setUser);

  const [step, setStep] = React.useState<1 | 2>(1);
  const [companyTab, setCompanyTab] = React.useState<CompanyTab>('identity');
  const [loading, setLoading] = React.useState(false);
  const [errors, setErrors] = React.useState<SetupErrors>({});
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  // Change à chaque refus : l'écran place alors le curseur dans le premier champ à corriger.
  const [errorCount, setErrorCount] = React.useState(0);

  const clearError = (...fields: string[]) => {
    setSubmitError(null);
    setErrors((prev) => {
      if (!fields.some((field) => prev[field])) return prev;
      const next = { ...prev };
      for (const field of fields) delete next[field];
      return next;
    });
  };

  /** Affiche les erreurs sous leurs champs et ouvre l'étape et l'onglet où elles se corrigent. */
  const showErrors = (next: SetupErrors) => {
    setErrors(next);
    setErrorCount((count) => count + 1);
    const tabs = Object.keys(next).map((field) => FIELD_TAB[field]).filter(Boolean);
    if (tabs.length > 0) {
      setCompanyTab(TAB_ORDER.find((tab) => tabs.includes(tab)) ?? 'identity');
      setStep(1);
    }
  };

  // 1. Identité
  const [companyName, setCompanyName] = React.useState('');
  const [legalForm, setLegalForm] = React.useState('SARL');
  const [isCustomLegalForm, setIsCustomLegalForm] = React.useState(false);
  const [customLegalFormValue, setCustomLegalFormValue] = React.useState('');
  const [city, setCity] = React.useState<string>('Libreville');
  const [nif, setNif] = React.useState('');
  const [rccm, setRccm] = React.useState('');
  const [address, setAddress] = React.useState('');
  const [companyPhone, setCompanyPhone] = React.useState('');
  const [companyEmail, setCompanyEmail] = React.useState('');
  const [logo, setLogo] = React.useState<string | null>(null);

  // 2. Modèle de document
  const [documentModel, setDocumentModel] = React.useState<string | null>(null);
  const [documentColor, setDocumentColor] = React.useState<string | null>(null);

  // 3. Facturation & Fiscalité
  const [companyCode, setCompanyCode] = React.useState('');
  const [isCodeCustom, setIsCodeCustom] = React.useState(false);
  const [tvaRate, setTvaRate] = React.useState<number>(18.0);
  const [cssRate, setCssRate] = React.useState<number>(1.0);
  const [tpsRate, setTpsRate] = React.useState<number>(0.0);
  // Déduit des taux, comme dans les paramètres : « Standard » ne peut plus rester affiché avec une TVA à 10 %.
  const taxRegime = detectTaxRegime({ tvaRate, cssRate, tpsRate });
  const [paymentDelay, setPaymentDelay] = React.useState<string>('À 30 jours');
  const [mentionsLegales, setMentionsLegales] = React.useState('');

  // 4. Banque
  const [bankName, setBankName] = React.useState('');
  const [isCustomBank, setIsCustomBank] = React.useState(false);
  const [customBankValue, setCustomBankValue] = React.useState('');
  const [bankAgency, setBankAgency] = React.useState('');
  const [accountNumber, setAccountNumber] = React.useState('');
  const [swiftCode, setSwiftCode] = React.useState('');
  const [iban, setIban] = React.useState('');
  const [paymentMode, setPaymentMode] = React.useState<string>('Virement Bancaire');

  // 5. Sécurité
  const [sessionTimeout, setSessionTimeout] = React.useState<number>(60);

  // 6. Administrateur
  const [name, setName] = React.useState('');
  const [username, setUsername] = React.useState('admin');
  const [isUsernameCustom, setIsUsernameCustom] = React.useState(false);
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  // L'écran quitté reste caché dans la page (Cache Components) : le mot de passe ne doit pas y rester (ADR-0106).
  React.useLayoutEffect(() => () => setPassword(''), []);
  const [phone, setPhone] = React.useState('');

  const handleCompanyNameChange = (val: string) => {
    setCompanyName(val);
    clearError('companyName');
    if (!isCodeCustom) {
      setCompanyCode(deriveCompanyCode(val));
      clearError('companyCode');
    }
  };

  const handleAdminNameChange = (val: string) => {
    setName(val);
    clearError('name', 'username');
    if (!isUsernameCustom) {
      // « Hélène Ondo » → « h.ondo » : les accents sont retirés, pas les lettres.
      const parts = normalizeText(val).split(/\s+/).filter(Boolean);
      if (parts.length >= 2) {
        setUsername(`${parts[0][0]}.${parts[parts.length - 1]}`.replace(/[^a-z0-9.]/g, ''));
      } else if (parts.length === 1 && parts[0].length >= 2) {
        setUsername(parts[0].replace(/[^a-z0-9]/g, ''));
      } else {
        setUsername('admin');
      }
    }
  };

  const handleSelectLegalForm = (form: string) => {
    clearError('legalForm');
    if (form === 'Autre') {
      setIsCustomLegalForm(true);
      setLegalForm(customLegalFormValue);
    } else {
      setIsCustomLegalForm(false);
      setLegalForm(form);
    }
  };

  const handleSelectTaxRegime = (regimeId: string) => {
    const found = TAX_REGIMES.find((r) => r.id === regimeId);
    if (found && regimeId !== 'custom') {
      setTvaRate(found.tva);
      setCssRate(found.css);
      setTpsRate(found.tps);
      clearError('tvaRate', 'cssRate', 'tpsRate');
    }
  };

  const handleSelectBank = (bank: string) => {
    if (bank === 'Autre') {
      setIsCustomBank(true);
      setBankName(customBankValue);
    } else {
      setIsCustomBank(false);
      const next = applyListedBank({ accountNumber, swiftCode }, bank);
      setBankName(next.bankName);
      setSwiftCode(next.swiftCode);
      setAccountNumber(next.accountNumber);
    }
  };

  // Ville affichée : celle de l'adresse. La liste annonçait « Libreville » même pour une adresse à Port-Gentil.
  const addressCity = GABON_CITIES.find((c) => address.toLowerCase().includes(c.toLowerCase())) ?? '';
  const selectedCity = address.trim() ? addressCity : city;

  const handleSelectCity = (nextCity: string) => {
    setCity(nextCity);
    setAddress(replaceCompanyCity(address, nextCity));
  };

  const validateCompany = (): SetupErrors => {
    const next: SetupErrors = {};
    if (!companyName.trim()) next.companyName = "Indiquez le nom de votre entreprise.";
    if (!legalForm.trim()) next.legalForm = 'Précisez la forme juridique.';
    if (companyEmail.trim() && !isValidEmail(companyEmail)) next.companyEmail = EMAIL_ERROR;
    if (!companyCode.trim()) next.companyCode = "Indiquez un code court, par exemple vos initiales.";
    for (const [field, rate] of [['tvaRate', tvaRate], ['cssRate', cssRate], ['tpsRate', tpsRate]] as const) {
      if (rate < 0 || rate > 100) next[field] = 'Le taux doit être compris entre 0 et 100 %.';
    }
    return { ...next, ...companyIdentifierErrors({ nif, rccm, iban }) };
  };

  const validateAdmin = (): SetupErrors => {
    const next: SetupErrors = {};
    if (name.trim().length < 2) next.name = 'Indiquez votre nom et votre prénom.';
    if (username.trim().length < 2) next.username = "L'identifiant contient au moins 2 caractères.";
    if (!isValidEmail(email)) next.email = email.trim() ? EMAIL_ERROR : 'Indiquez votre adresse e-mail.';
    if (!isPasswordAccepted(password)) next.password = `Il faut ${PASSWORD_REQUIREMENTS}.`;
    if (phone.trim() && !isValidPhone(phone)) next.phone = PHONE_ERROR;
    return next;
  };

  /** Passe à l'étape Administrateur, seulement si celle de l'entreprise est correcte. */
  const goToAdmin = () => {
    if (step === 2) return;
    const next = validateCompany();
    if (Object.keys(next).length > 0) {
      showErrors(next);
      return;
    }
    setErrors({});
    setStep(2);
  };

  const handleNextStep = (e: React.FormEvent) => {
    e.preventDefault();
    goToAdmin();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const next = { ...validateCompany(), ...validateAdmin() };
    if (Object.keys(next).length > 0) {
      showErrors(next);
      return;
    }

    setErrors({});
    setSubmitError(null);
    let opened = false;
    setLoading(true);
    try {
      const res = await setupApp({
        name: name.trim(),
        username: username.trim() || undefined,
        email: email.trim(),
        password,
        phone: phone.trim() || null,
        ...companyDraft({
          companyName,
          legalForm,
          nif,
          rccm,
          address,
          city,
          companyPhone,
          companyEmail,
          logo,
          documentModel,
          documentColor,
          companyCode,
          tvaRate,
          cssRate,
          tpsRate,
          paymentDelay,
          paymentMode,
          mentionsLegales,
          bankName,
          bankAgency,
          accountNumber,
          swiftCode,
          iban,
          sessionTimeout,
        }),
      });

      if (res.success) {
        opened = true;
        toast.success('Votre espace Facturier est prêt.');
        if (res.data?.user) {
          setUser(res.data.user);
        }
        await new Promise((resolve) => setTimeout(resolve, 400));
        router.push('/');
        router.refresh();
      } else {
        const failure = "Votre espace n'a pas pu être créé. Réessayez.";
        const details = (res.details ?? {}) as Record<string, string[] | undefined>;
        const fieldErrors = Object.fromEntries(
          Object.entries(details).flatMap(([field, messages]) => (messages?.[0] ? [[field, messages[0]]] : []))
        );
        // Avant : « Données de configuration invalides », sans dire quel champ.
        if (Object.keys(fieldErrors).length > 0) showErrors(fieldErrors);
        else setSubmitError(describeActionError(res, failure));
      }
    } catch {
      setSubmitError("Votre espace n'a pas pu être créé. Vérifiez que l'application est bien démarrée, puis réessayez.");
    } finally {
      // Une fois l'espace créé, le bouton reste occupé jusqu'au tableau de bord : un second clic était refusé.
      if (!opened) setLoading(false);
    }
  };

  return {
    step,
    setStep,
    companyTab,
    setCompanyTab,
    loading,
    errors,
    submitError,
    errorCount,
    clearError,
    companyName,
    setCompanyName,
    legalForm,
    setLegalForm,
    isCustomLegalForm,
    setIsCustomLegalForm,
    customLegalFormValue,
    setCustomLegalFormValue,
    city: selectedCity,
    handleSelectCity,
    nif,
    setNif,
    rccm,
    setRccm,
    address,
    setAddress,
    companyPhone,
    setCompanyPhone,
    companyEmail,
    setCompanyEmail,
    logo,
    setLogo,
    documentModel,
    setDocumentModel,
    documentColor,
    setDocumentColor,
    companyCode,
    setCompanyCode,
    isCodeCustom,
    setIsCodeCustom,
    taxRegime,
    handleSelectTaxRegime,
    tvaRate,
    setTvaRate,
    cssRate,
    setCssRate,
    tpsRate,
    setTpsRate,
    paymentDelay,
    setPaymentDelay,
    paymentMode,
    setPaymentMode,
    mentionsLegales,
    setMentionsLegales,
    bankName,
    setBankName,
    isCustomBank,
    setIsCustomBank,
    customBankValue,
    setCustomBankValue,
    handleSelectBank,
    bankAgency,
    setBankAgency,
    accountNumber,
    setAccountNumber,
    swiftCode,
    setSwiftCode,
    iban,
    setIban,
    sessionTimeout,
    setSessionTimeout,
    name,
    setName,
    handleAdminNameChange,
    username,
    setUsername,
    isUsernameCustom,
    setIsUsernameCustom,
    email,
    setEmail,
    password,
    setPassword,
    phone,
    setPhone,
    handleCompanyNameChange,
    handleSelectLegalForm,
    handleNextStep,
    goToAdmin,
    handleSubmit,
    computedInvoicePrefix: INVOICE_PREFIX,
    computedQuotePrefix: QUOTE_PREFIX,
  };
}
