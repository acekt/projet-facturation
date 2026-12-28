/** Règles de mot de passe de l'application, identiques à celles du serveur (lib/validations.ts). */
export const PASSWORD_MIN_LENGTH = 8;

export interface PasswordChecks {
  length: boolean;
  lower: boolean;
  upper: boolean;
  digit: boolean;
}

export function checkPassword(password: string): PasswordChecks {
  return {
    length: password.length >= PASSWORD_MIN_LENGTH,
    lower: /[a-z]/.test(password),
    upper: /[A-Z]/.test(password),
    digit: /\d/.test(password),
  };
}

export function isPasswordAccepted(password: string): boolean {
  return Object.values(checkPassword(password)).every(Boolean);
}

export const PASSWORD_REQUIREMENTS = "8 caractères minimum, avec une majuscule, une minuscule et un chiffre";

// Sans les caractères qui se confondent (0/O, 1/l/I) : ce mot de passe est souvent recopié à la main ou dicté.
const LOWER = "abcdefghijkmnpqrstuvwxyz";
const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const DIGITS = "23456789";
const SYMBOLS = "!@#$%*";

function randomIndex(max: number): number {
  // Tirage sans biais avec le générateur cryptographique du système (jamais Math.random pour un mot de passe).
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buffer = new Uint32Array(1);
  do {
    globalThis.crypto.getRandomValues(buffer);
  } while (buffer[0] >= limit);
  return buffer[0] % max;
}

const pick = (alphabet: string) => alphabet[randomIndex(alphabet.length)];

/** Mot de passe temporaire : contient toujours une minuscule, une majuscule, un chiffre et un symbole. */
export function generateTemporaryPassword(length = 12): string {
  const all = LOWER + UPPER + DIGITS + SYMBOLS;
  const chars = [pick(LOWER), pick(UPPER), pick(DIGITS), pick(SYMBOLS)];
  while (chars.length < length) chars.push(pick(all));
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}
