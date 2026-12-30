import type { AppRole } from "@/lib/permissions";

/**
 * Comptes proposés sur l'écran de connexion : seulement ceux des personnes qui ont coché « Retenir mon identifiant » sur ce
 * poste. Rien n'est lu dans la base avant la connexion, et aucun mot de passe n'est gardé.
 */
export interface RememberedAccount {
  /** Ce que la personne a tapé : identifiant ou adresse e-mail. */
  identifier: string;
  name: string;
  role: AppRole;
}

const ACCOUNTS_KEY = "facturier_remembered_accounts";
/** Avant l'ADR-0109, un seul identifiant était retenu, sans le nom. */
const USERNAME_KEY = "facturier_remembered_username";
const MAX_ACCOUNTS = 5;

const isAccount = (value: unknown): value is RememberedAccount => {
  const account = value as Partial<RememberedAccount> | null;
  return typeof account?.identifier === "string" && account.identifier !== "" && typeof account.name === "string";
};

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Le dernier compte utilisé en premier. */
export function readRememberedAccounts(): RememberedAccount[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter(isAccount).slice(0, MAX_ACCOUNTS) : [];
  } catch {
    return [];
  }
}

/** Identifiant retenu par une version précédente. */
export const readRememberedUsername = (): string => localStorage.getItem(USERNAME_KEY) ?? "";

export function rememberAccount(account: RememberedAccount): void {
  const others = readRememberedAccounts().filter((other) => !same(other.identifier, account.identifier));
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify([account, ...others].slice(0, MAX_ACCOUNTS)));
  localStorage.setItem(USERNAME_KEY, account.identifier);
}

/** Retire un compte de la liste, et la rend à jour. */
export function forgetAccount(identifier: string): RememberedAccount[] {
  const left = readRememberedAccounts().filter((account) => !same(account.identifier, identifier));
  if (left.length > 0) localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(left));
  else localStorage.removeItem(ACCOUNTS_KEY);
  if (same(readRememberedUsername(), identifier)) localStorage.removeItem(USERNAME_KEY);
  return left;
}
