/** Code proposé pour une formule d'après son nom : « Très grande équipe » donne « tres-grande-equipe ». */
export const planCodeFrom = (name: string): string =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
