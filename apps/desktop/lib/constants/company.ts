export interface LegalFormOption {
  value: string;
  label: string;
}

export const OHADA_LEGAL_FORMS: LegalFormOption[] = [
  { value: 'SARL', label: 'SARL (Société à Responsabilité Limitée)' },
  { value: 'SUARL', label: 'SUARL (Société Unipersonnelle à Responsabilité Limitée)' },
  { value: 'SA', label: 'SA (Société Anonyme)' },
  { value: 'SAS', label: 'SAS (Société par Actions Simplifiée)' },
  { value: 'SASU', label: 'SASU (Société par Actions Simplifiée Unipersonnelle)' },
  { value: 'EI', label: 'EI (Entreprise Individuelle / Etablissement)' },
  { value: 'GIE', label: "GIE (Groupement d'Intérêt Économique)" },
  { value: 'Autre', label: 'Autre forme juridique...' },
];

export const GABON_CITIES = [
  'Libreville',
  'Port-Gentil',
  'Franceville',
  'Oyem',
  'Moanda',
  'Lambaréné',
  'Owendo',
  'Akanda',
] as const;

/**
 * Ville de l'entreprise pour la ligne « <Ville>, le <date> » des documents.
 * L'adresse saisie commence par la rue (« Boulevard Triomphal, Libreville ») : on cherche d'abord une ville
 * connue, puis on prend le DERNIER segment de l'adresse, enfin Libreville par défaut.
 */
export function deriveCompanyCity(address?: string | null): string {
  const value = (address || '').trim();
  if (!value) return 'Libreville';
  const known = GABON_CITIES.find((c) => value.toLowerCase().includes(c.toLowerCase()));
  if (known) return known;
  const parts = value.split(',').map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : 'Libreville';
}

export interface GaboneseBank {
  name: string;
  swift: string;
  ribPrefix: string;
}

export const GABONESE_BANKS: GaboneseBank[] = [
  { name: 'BGFIBank Gabon', swift: 'BGFIGALX', ribPrefix: '40001' },
  { name: 'AFG Bank Gabon (ex-BICIG)', swift: 'BICIGALX', ribPrefix: '40002' },
  { name: 'UBA Gabon (United Bank for Africa)', swift: 'UNAFGALX', ribPrefix: '40003' },
  { name: 'Orabank Gabon', swift: 'ORBKGALX', ribPrefix: '40004' },
  { name: 'Ecobank Gabon', swift: 'ECOCGALX', ribPrefix: '40005' },
  { name: 'Citibank Gabon', swift: 'CITIGALX', ribPrefix: '40006' },
];

export const PAYMENT_MODES = [
  'Virement Bancaire',
  'Chèque',
  'Espèces',
  'Airtel Money',
  'Moov Money',
] as const;

export interface TaxRegimeOption {
  id: string;
  label: string;
  tva: number;
  css: number;
  tps: number;
}

export const TAX_REGIMES: TaxRegimeOption[] = [
  { id: 'standard', label: 'Standard (TVA 18 % + CSS 1 %)', tva: 18, css: 1, tps: 0 },
  { id: 'tps', label: 'Prestations de Services TPS (TPS 9.5%)', tva: 0, css: 0, tps: 9.5 },
  { id: 'exempt', label: 'Exonéré de taxes (0%)', tva: 0, css: 0, tps: 0 },
  { id: 'custom', label: 'Personnalisé', tva: 18, css: 1, tps: 9.5 },
];

export const PAYMENT_DELAYS = [
  'Paiement comptant à réception',
  'À 15 jours',
  'À 30 jours',
  'À 45 jours fin de mois',
  'À 60 jours',
] as const;

export interface SessionTimeoutOption {
  value: number;
  label: string;
}

export const SESSION_TIMEOUT_OPTIONS: SessionTimeoutOption[] = [
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
  { value: 60, label: '60 min (Recommandé)' },
  { value: 240, label: '4 heures' },
  { value: 0, label: 'Jamais' },
];
