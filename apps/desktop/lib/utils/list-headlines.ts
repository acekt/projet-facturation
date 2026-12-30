import { formatNumberOnly } from "@/lib/utils";
import { formatDayInWords } from "@/lib/utils/date-time";
import { capitalize, countInWords, plural } from "@/lib/utils/french";

/** La phrase sous le titre d'une liste (ADR-0109) : l'état du jour plutôt que la définition de la rubrique. */

export function invoicesHeadline(
  facts: { total: number; overdue: number; upcoming: number; /** Dernière échéance à venir. */ lastDue?: string },
  todayIso: string
): string {
  const { total, overdue, upcoming, lastDue } = facts;
  if (total === 0) return "Vos factures et leurs règlements s'afficheront ici.";
  const until = formatDayInWords(lastDue, todayIso, "long", "");
  const coming =
    upcoming === 0
      ? "rien d'autre à encaisser"
      : `${countInWords(upcoming)} ${upcoming > 1 ? "arrivent" : "arrive"} à échéance${until ? ` d'ici le ${until}` : ""}`;
  if (overdue > 0) return `${capitalize(countInWords(overdue))} ${overdue > 1 ? "sont" : "est"} en retard, ${coming}.`;
  return upcoming > 0 ? `Aucune n'est en retard, ${coming}.` : "Tout est réglé, rien à relancer.";
}

/** « le 4 janvier », « aujourd'hui », ou rien si la date manque. */
function onDay(iso: string | undefined, todayIso: string): string {
  if (iso === todayIso) return "aujourd'hui";
  const day = formatDayInWords(iso, todayIso, "long", "");
  return day && `le ${day}`;
}

export function quotesHeadline(
  facts: { total: number; pending: number; /** Première fin de validité parmi les devis en cours. */ nextExpiry?: string },
  todayIso: string
): string {
  const { total, pending, nextExpiry } = facts;
  if (total === 0) return "Vos devis et les réponses de vos clients s'afficheront ici.";
  if (pending === 0) return "Aucun devis n'attend de réponse.";
  const day = onDay(nextExpiry, todayIso);
  if (pending === 1) return `Un devis attend une réponse${day ? `, il expire ${day}` : ""}.`;
  return `${capitalize(countInWords(pending, "m"))} attendent une réponse${day ? `, le premier expire ${day}` : ""}.`;
}

export function servicesHeadline(facts: { total: number; /** Articles suivis en stock. */ articles: number; /** Articles au seuil d'alerte ou en rupture. */ toRestock: number }): string {
  const { total, articles, toRestock } = facts;
  if (total === 0) return "Vos prestations et vos articles s'afficheront ici.";
  const services = total - articles;
  const parts = [
    services > 0 && `${formatNumberOnly(services)} prestation${plural(services)}`,
    articles > 0 && `${formatNumberOnly(articles)} article${plural(articles)} ${articles > 1 ? "suivis" : "suivi"} en stock`,
  ].filter(Boolean);
  if (toRestock > 0) return `${parts.join(" et ")}, dont ${countInWords(toRestock, "m")} à réapprovisionner.`;
  return articles > 0 ? `${parts.join(" et ")}, rien à réapprovisionner.` : `${parts.join(" et ")} à proposer dans vos devis et factures.`;
}

export function stockHeadline(facts: { total: number; low: number; out: number }): string {
  const { total, low, out } = facts;
  if (total === 0) return "Activez le suivi de stock d'un service pour suivre ses quantités ici.";
  const rest = total - low - out;
  if (rest === total) return total > 1 ? "Tous vos articles sont au-dessus de leur seuil d'alerte." : "Votre article est au-dessus de son seuil d'alerte.";
  const parts = [
    out > 0 && `${countInWords(out, "m")} article${plural(out)} ${out > 1 ? "sont" : "est"} en rupture`,
    low > 0 && (out > 0 ? `${countInWords(low, "m")} ${low > 1 ? "ont" : "a"} atteint ${low > 1 ? "leur" : "son"} seuil` : `${countInWords(low, "m")} article${plural(low)} ${low > 1 ? "ont" : "a"} atteint ${low > 1 ? "leur" : "son"} seuil d'alerte`),
    rest > 0 && (rest > 1 ? `les ${countInWords(rest, "m")} autres sont en ordre` : "le dernier est en ordre"),
  ].filter((part): part is string => Boolean(part));
  return `${capitalize(parts.join(", "))}.`;
}

/** « Sept points demandent votre attention, dont trois non lus. » */
export function notificationsHeadline({ total, unread }: { total: number; unread: number }): string {
  if (total === 0) return "Rien à signaler : ni retard, ni rupture, ni avoir à rembourser.";
  const points = `${capitalize(countInWords(total, "m"))} point${plural(total)} ${total > 1 ? "demandent" : "demande"} votre attention`;
  if (unread === 0) return `${points}, ${total > 1 ? "vous les avez tous lus" : "vous l'avez déjà lu"}.`;
  return unread < total ? `${points}, dont ${countInWords(unread, "m")} non lu${plural(unread)}.` : `${points}.`;
}

export function creditNotesHeadline(facts: { total: number; /** Trop-perçus à rendre et gardés en crédit, en FCFA. */ toRefund: number; kept: number }): string {
  const { total, toRefund, kept } = facts;
  if (total === 0) return "Un avoir annule ou corrige une facture déjà émise.";
  const credit = kept > 0 ? `${formatNumberOnly(kept)} FCFA gardés en crédit` : "";
  if (toRefund > 0) return `${formatNumberOnly(toRefund)} FCFA à rendre à vos clients${credit ? `, ${credit}` : ""}.`;
  return credit ? `Rien à rembourser, ${credit}.` : "Rien à rembourser à vos clients.";
}
