/** Règles de saisie des coordonnées, communes au formulaire et au serveur. */
const PHONE_REGEX = /^\+?[0-9\s().-]{6,25}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const PHONE_ERROR = "Numéro invalide. Exemples : +241 01 02 03 04 ou 074000000.";
export const EMAIL_ERROR = "Adresse e-mail invalide.";

export function isValidPhone(value: string): boolean {
  const phone = value.trim();
  return PHONE_REGEX.test(phone) && phone.replace(/\D/g, "").length >= 6;
}

export function isValidEmail(value: string): boolean {
  return EMAIL_REGEX.test(value.trim());
}
