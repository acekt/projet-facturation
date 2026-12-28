import { GABONESE_BANKS } from "@/lib/constants/company";

/**
 * Identifiants de l'entreprise (ADR-0106) : mêmes règles à l'installation et dans les paramètres. Avant, l'installation
 * refusait un RCCM écrit avec des espaces (« RG LBV 2012 B 12345 ») et les paramètres acceptaient « TODO ».
 */

export const NIF_ERROR = "Ce NIF ne semble pas valide. Recopiez-le depuis votre attestation, ou laissez le champ vide.";
export const RCCM_ERROR = "Ce RCCM ne semble pas valide. Recopiez-le depuis votre extrait, ou laissez le champ vide.";
export const IBAN_ERROR = "Cet IBAN ne semble pas valide : il commence par deux lettres (GA) suivies de chiffres.";

const compact = (value: string) => value.trim().toUpperCase().replace(/[\s.\u00a0\u202f]+/g, "");

/** Vide accepté : ces champs sont facultatifs. Les valeurs de remplissage (TODO, 00000000…) sont refusées. */
export function isValidGabonNif(nif: string): boolean {
  const value = compact(nif);
  if (!value) return true;
  if (/^(TODO|NA|N\/A|TEST|DUMMY|EXEMPLE|00000000|12345678|NIF-)/.test(value)) return false;
  return /^[0-9A-Z-]{6,14}$/.test(value);
}

export function isValidGabonRccm(rccm: string): boolean {
  const value = compact(rccm);
  if (!value) return true;
  if (/^(TODO|NA|N\/A|TEST|DUMMY|EXEMPLE|0000|1234|RCCM-)/.test(value)) return false;
  return value.length >= 6;
}

export function isValidIban(iban: string): boolean {
  const value = compact(iban);
  if (!value) return true;
  if (/^(TODO|NA|N\/A|TEST|DUMMY|123456789)/.test(value)) return false;
  return /^[A-Z]{2}[0-9A-Z]{13,32}$/.test(value);
}

/** Champs refusés parmi ceux fournis. `previous` : une ancienne valeur laissée telle quelle ne bloque pas l'enregistrement. */
export function companyIdentifierErrors(
  values: { nif?: string | null; rccm?: string | null; iban?: string | null },
  previous?: { nif?: string | null; rccm?: string | null; iban?: string | null } | null
): Partial<Record<"nif" | "rccm" | "iban", string>> {
  const errors: Partial<Record<"nif" | "rccm" | "iban", string>> = {};
  const changed = (key: "nif" | "rccm" | "iban") => !previous || (values[key] ?? "").trim() !== (previous[key] ?? "").trim();
  if (changed("nif") && !isValidGabonNif(values.nif ?? "")) errors.nif = NIF_ERROR;
  if (changed("rccm") && !isValidGabonRccm(values.rccm ?? "")) errors.rccm = RCCM_ERROR;
  if (changed("iban") && !isValidIban(values.iban ?? "")) errors.iban = IBAN_ERROR;
  return errors;
}

/** Code ou préfixe imprimé dans les numéros : une barre oblique ou une espace casserait « FAC-001/GM/2026 ». */
export function sanitizeNumberingCode(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "");
}

const LEGAL_FORMS = new Set(["SARL", "SUARL", "SA", "SAS", "SASU", "EI", "GIE", "ETS", "STE"]);
const SMALL_WORDS = new Set(["DE", "DU", "DES", "LA", "LE", "LES", "ET", "AU", "AUX", "D", "L"]);

/** « Société Générale du Gabon SARL » → « SGG » ; « Électro » → « ELE ». Vide si le nom ne permet rien de lisible. */
export function deriveCompanyCode(name: string): string {
  const words = sanitizeNumberingCode(name.replace(/[^\p{L}\p{N}]+/gu, "-")).split("-").filter(Boolean);
  const meaningful = words.filter((word) => !LEGAL_FORMS.has(word) && !SMALL_WORDS.has(word));
  const kept = meaningful.length > 0 ? meaningful : words;
  if (kept.length >= 2) return kept.map((word) => word[0]).join("").slice(0, 4);
  return (kept[0] ?? "").slice(0, 3);
}

/**
 * Banque choisie dans la liste. Le code banque proposé suit la banque ; un numéro de compte réellement saisi n'est
 * jamais touché. À l'installation, changer de banque gardait le code de la précédente.
 */
export function applyListedBank(
  current: { accountNumber?: string | null; swiftCode?: string | null },
  bankName: string
): { bankName: string; swiftCode: string; accountNumber: string } {
  const found = GABONESE_BANKS.find((bank) => bank.name === bankName);
  const account = (current.accountNumber ?? "").trim();
  const onlyPrefix = !account || GABONESE_BANKS.some((bank) => bank.ribPrefix === account);
  return {
    bankName,
    swiftCode: found ? found.swift : current.swiftCode ?? "",
    accountNumber: onlyPrefix && found ? found.ribPrefix : current.accountNumber ?? "",
  };
}

/**
 * Choisir une banque préremplit le début du compte (« 40002 »). Laissé tel quel, ce n'est pas un numéro de compte :
 * il était enregistré, puis imprimé en pied de facture comme s'il suffisait pour un virement.
 */
export function completeAccountNumber(value: string | null | undefined): string | null {
  const account = (value ?? "").trim();
  return account && !GABONESE_BANKS.some((bank) => bank.ribPrefix === account) ? account : null;
}
