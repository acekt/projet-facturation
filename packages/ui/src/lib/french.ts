/** Petits accords et nombres en lettres des phrases de l'interface (ADR-0109), communs au poste et au Hub. */

const FEMININE = ["aucune", "une", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix"]

/** « quatre », puis « 11 » au-delà de dix. Accordé au féminin (facture) sauf indication contraire (devis). */
export function countInWords(count: number, gender: "f" | "m" = "f"): string {
  if (gender === "m" && count === 0) return "aucun"
  if (gender === "m" && count === 1) return "un"
  return FEMININE[count] ?? Math.round(count).toLocaleString("fr-FR").replace(/\s/g, "\u00a0")
}

/** « 1er janvier » : Intl écrit « 1 janvier ». À appliquer à une date qui commence par le jour. */
export const firstOfMonth = (date: string) => date.replace(/^1(?=\s|$)/, "1er")

/** « de Garage du Port », « d'Électricité » : l'élision devant une voyelle ou un « h » muet. */
export const ofName = (name: string) =>
  /^([aeiouàâäéèêëîïôöùûüœæ]|y(?![aeiouéèê])|h[oôyeéèi])/i.test(name) ? `d'${name}` : `de ${name}`

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** « CSS », « CSS et TVA », « CSS, TPS et TVA ». */
export function listInWords(words: readonly string[]): string {
  return words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} et ${words[words.length - 1]}`
}
