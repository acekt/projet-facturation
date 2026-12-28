import { formatCurrency, formatDate } from "@/lib/utils";
import { amountInWordsFCFA } from "@/lib/utils/amount-in-words";
import type { Quote, Invoice, CreditNote } from "@/lib/store";
import { displayDocumentNumber } from "@/lib/utils/document-number";
import { getInvoicePaymentSummary } from "@/lib/utils/invoice-payment";
import { documentNetHT, documentTaxLines, type CurrentRates } from "@/lib/utils/tax-rate";

export type ShareDocumentType =
  | "quote"
  | "invoice"
  | "credit_note"
  | "devis"
  | "facture"
  | "avoir";

export type ShareChannel = "whatsapp" | "email";

export interface ShareContext {
  /** Avoirs de l'entreprise : sans eux, le client recevait un « reste à payer » trop élevé. */
  creditNotes?: CreditNote[];
  rates?: CurrentRates | null;
}

/** Montants annoncés au client, les mêmes que sur le document joint. */
function documentAmounts(document: Quote | Invoice | CreditNote, kind: string, context: ShareContext) {
  return {
    netHT: documentNetHT(document),
    taxes: documentTaxLines(document, context.rates ?? {}),
    payment: kind === "invoice" ? getInvoicePaymentSummary(document as Invoice, context.creditNotes) : null,
  };
}

function resolveDocKind(type: ShareDocumentType): "quote" | "invoice" | "credit_note" {
  const t = (type || "").toLowerCase();
  if (t === "quote" || t === "devis") return "quote";
  if (t === "credit_note" || t === "avoir") return "credit_note";
  return "invoice";
}

function escapeHtml(str: string): string {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Plan de numérotation gabonais du 12 juillet 2019 : ancien préfixe → nouveau, sans le « 0 » national. */
const GABON_PREFIXES_SINCE_2019: Record<string, string> = {
  "01": "11",
  "02": "62",
  "04": "74",
  "05": "65",
  "06": "66",
  "07": "77",
};

export class ShareService {
  /**
   * Normalise un numéro de téléphone pour WhatsApp.
   * Rejette strictement toute adresse e-mail (contenant '@') ou chaîne alphabétique.
   * Retire les espaces, tirets, parenthèses et points.
   * Ajoute le préfixe +241 si le numéro comporte 8 ou 9 chiffres (Gabon) et ne commence pas par un indicatif
   * international, puis retire le « 0 » national : 077 12 34 56 devient +241 77 12 34 56.
   */
  public static normalizePhoneForWhatsApp(phone: string): string {
    if (!phone || typeof phone !== "string") return "";
    if (phone.includes("@") || /[a-zA-Z]/.test(phone)) return "";

    let cleaned = phone.replace(/[\s\-().]/g, "").trim();
    if (cleaned.startsWith("00")) cleaned = "+" + cleaned.slice(2);

    // Vérifier qu'il ne reste que des chiffres (et éventuellement un '+' initial)
    if (!/^\+?\d+$/.test(cleaned)) return "";

    if (!cleaned.startsWith("+")) {
      if (/^241\d{8,9}$/.test(cleaned)) cleaned = "+" + cleaned;
      else if (cleaned.length === 8 || cleaned.length === 9) cleaned = "+241" + cleaned;
    }

    // Le « 0 » d'un numéro gabonais à 9 chiffres (077 12 34 56) ne se compose qu'à l'intérieur du pays.
    // Gardé après +241, il donne un numéro que WhatsApp ne trouve pas.
    cleaned = cleaned.replace(/^\+2410(\d{8})$/, "+241$1");

    // Un numéro à 8 chiffres commençant par 0 date d'avant le 12 juillet 2019 : 06 52 39 10 s'écrit maintenant 066 52 39 10.
    cleaned = cleaned.replace(/^\+241(0\d)(\d{6})$/, (whole, oldPrefix: string, rest: string) => {
      const newPrefix = GABON_PREFIXES_SINCE_2019[oldPrefix];
      return newPrefix ? `+241${newPrefix}${rest}` : whole;
    });

    return cleaned;
  }

  /**
   * Vérifie qu'un numéro WhatsApp est valide (aucun '@', au moins 8 chiffres utiles).
   */
  public static isValidWhatsAppPhone(phone: string): boolean {
    if (!phone || typeof phone !== "string") return false;
    if (phone.includes("@") || /[a-zA-Z]/.test(phone)) return false;

    const rawDigits = phone.replace(/[^\d]/g, "");
    if (rawDigits.length < 8) return false;

    const normalized = this.normalizePhoneForWhatsApp(phone);
    if (!normalized) return false;

    const normalizedDigits = normalized.replace(/[^\d]/g, "");
    return normalizedDigits.length >= 8 && normalizedDigits.length <= 15;
  }

  /**
   * Génère l'objet d'e-mail standard pour un document commercial.
   */
  public static generateEmailSubject(
    document: Quote | Invoice | CreditNote,
    type: ShareDocumentType,
    companyName?: string
  ): string {
    const kind = resolveDocKind(type);
    const docTypeLabel =
      kind === "quote" ? "Devis" : kind === "credit_note" ? "Avoir" : "Facture";
    const number = displayDocumentNumber(document.number);
    const cleanCompany = (companyName || "").trim();
    return cleanCompany
      ? `${docTypeLabel} N° ${number} — ${cleanCompany}`
      : `${docTypeLabel} N° ${number}`;
  }

  /**
   * Formate un message professionnel pour une facture, un devis ou un avoir.
   * - channel === "whatsapp" : conserve le formatage WhatsApp (*gras*, _italique_)
   * - channel === "email"    : texte brut professionnel sans aucun '*' ni '_'
   */
  public static generateDocumentMessage(
    document: Quote | Invoice | CreditNote,
    type: ShareDocumentType,
    companyName: string,
    channel: ShareChannel = "whatsapp",
    context: ShareContext = {}
  ): string {
    const kind = resolveDocKind(type);
    const isWhatsApp = channel === "whatsapp";
    const b = (text: string) => (isWhatsApp ? `*${text}*` : text);
    const it = (text: string) => (isWhatsApp ? `_${text}_` : text);

    const number = displayDocumentNumber(document.number);
    let introLine = "";
    if (kind === "invoice") {
      introLine = `Voici votre Facture N° ${number} émise par ${companyName}.`;
    } else if (kind === "quote") {
      introLine = `Voici votre Devis N° ${number} émis par ${companyName}.`;
    } else {
      introLine = `Voici votre Avoir N° ${number} émis par ${companyName}.`;
    }

    let message = `Bonjour,\n\n${introLine}\n\n`;
    message += `${b("Client :")} ${document.clientName}\n`;
    message += `${b("Date d'émission :")} ${formatDate(document.date)}\n`;

    if (kind === "quote" && (document as Quote).validUntil) {
      message += `${b("Date de validité :")} ${formatDate((document as Quote).validUntil!)}\n`;
    } else if (kind === "invoice" && (document as Invoice).dueDate) {
      message += `${b("Date d'échéance :")} ${formatDate((document as Invoice).dueDate!)}\n`;
    }

    const { netHT, taxes, payment } = documentAmounts(document, kind, context);
    message += `\n${b("Montant Net HT :")} ${formatCurrency(netHT)}\n`;
    for (const tax of taxes) {
      message += `${b(`${tax.label} :`)} ${formatCurrency(tax.amount)}\n`;
    }
    message += `${b("Montant Total TTC :")} ${formatCurrency(document.total)}\n`;
    // Le montant en lettres est celui du total : placé après « Reste à payer », il semblait annoncer un autre reste.
    message += `${it(amountInWordsFCFA(document.total))}\n`;

    if (payment) {
      message += "\n";
      if (payment.paid > 0) message += `${b("Total réglé :")} ${formatCurrency(payment.paid)}\n`;
      if (payment.credited > 0) message += `${b("Avoirs déduits :")} ${formatCurrency(payment.credited)}\n`;
      message += payment.remaining > 0 ? `${b(`Reste à payer : ${formatCurrency(payment.remaining)}`)}\n` : `${b("Facture soldée.")}\n`;
    }

    message += `\nMerci de votre confiance.\nCordialement, ${companyName}`;

    return message;
  }

  /**
   * Génère une version HTML professionnelle avec tableau récapitulatif pour l'envoi SMTP direct.
   */
  public static generateDocumentEmailHtml(
    document: Quote | Invoice | CreditNote,
    type: ShareDocumentType,
    companyName: string,
    customMessage?: string,
    context: ShareContext = {}
  ): string {
    const kind = resolveDocKind(type);
    const number = displayDocumentNumber(document.number);
    const docTypeLabel =
      kind === "quote" ? "Devis" : kind === "credit_note" ? "Avoir" : "Facture";
    const plainBody =
      customMessage || this.generateDocumentMessage(document, type, companyName, "email", context);

    const { netHT, taxes, payment } = documentAmounts(document, kind, context);

    // Filtrage des lignes de montants financiers bruts pour supprimer le doublon avec le tableau récapitulatif
    const isFinancialSummaryLine = (line: string): boolean => {
      const clean = line.replace(/[*_]/g, "").trim().toLowerCase();
      return (
        clean.startsWith("montant net ht") ||
        clean.startsWith("net ht") ||
        clean.startsWith("css") ||
        clean.startsWith("tps") ||
        clean.startsWith("tva") ||
        clean.startsWith("montant total ttc") ||
        clean.startsWith("total ttc") ||
        clean.startsWith("reste à payer") ||
        clean.startsWith("total réglé") ||
        clean.startsWith("avoirs déduits") ||
        clean.startsWith("facture soldée") ||
        clean.startsWith("acompte")
      );
    };

    const rawLines = plainBody.split("\n");
    const filteredLines: string[] = [];
    let prevWasBlank = false;

    for (const rawLine of rawLines) {
      if (isFinancialSummaryLine(rawLine)) {
        continue;
      }
      const isBlank = !rawLine.trim();
      if (isBlank) {
        if (!prevWasBlank) {
          filteredLines.push("");
          prevWasBlank = true;
        }
      } else {
        filteredLines.push(rawLine);
        prevWasBlank = false;
      }
    }

    const paragraphsHtml = filteredLines
      .map((line) =>
        line.trim()
          ? `<p style="margin: 0 0 8px 0; color: #1e293b; font-size: 14px; line-height: 1.5;">${escapeHtml(line)}</p>`
          : `<div style="height: 8px;"></div>`
      )
      .join("");

    const row = (label: string, amount: string, amountStyle = "color: #0f172a;") => `
        <tr>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; color: #475569; font-size: 13px;">${escapeHtml(label)}</td>
          <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; text-align: right; ${amountStyle} font-size: 13px; font-weight: 600;">${escapeHtml(amount)}</td>
        </tr>`;
    const taxRowsHtml = taxes.map((tax) => row(tax.label, formatCurrency(tax.amount))).join("");

    let paymentRowsHtml = "";
    if (payment) {
      if (payment.paid > 0) paymentRowsHtml += row("Total réglé", `− ${formatCurrency(payment.paid)}`, "color: #166534;");
      if (payment.credited > 0) paymentRowsHtml += row("Avoirs déduits", `− ${formatCurrency(payment.credited)}`, "color: #166534;");
      paymentRowsHtml += `
        <tr style="background: #f0fdf4;">
          <td style="padding: 10px 12px; color: #166534; font-size: 14px; font-weight: 700;">Reste à payer</td>
          <td style="padding: 10px 12px; text-align: right; color: #166534; font-size: 14px; font-weight: 700;">${escapeHtml(formatCurrency(payment.remaining))}</td>
        </tr>`;
    }

    return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(docTypeLabel)} N° ${escapeHtml(number)}</title>
</head>
<body style="margin: 0; padding: 24px; background-color: #f8fafc; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif;">
  <div style="max-width: 600px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
    <div style="background: #0f172a; color: #ffffff; padding: 20px 24px;">
      <div style="font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #94a3b8; font-weight: 600;">${escapeHtml(companyName)}</div>
      <h1 style="margin: 6px 0 0 0; font-size: 18px; font-weight: 700;">${escapeHtml(docTypeLabel)} N° ${escapeHtml(number)}</h1>
    </div>
    <div style="padding: 24px;">
      ${paragraphsHtml}

      <table style="width: 100%; border-collapse: collapse; margin-top: 20px; background: #f8fafc; border-radius: 8px; overflow: hidden; border: 1px solid #e2e8f0;">
        <tbody>
          <tr>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; color: #475569; font-size: 13px;">Montant Net HT</td>
            <td style="padding: 8px 12px; border-bottom: 1px solid #e2e8f0; text-align: right; color: #0f172a; font-size: 13px; font-weight: 600;">${escapeHtml(formatCurrency(netHT))}</td>
          </tr>
          ${taxRowsHtml}
          <tr style="background: #eff6ff;">
            <td style="padding: 10px 12px; color: #1e3a8a; font-size: 14px; font-weight: 700;">Total TTC</td>
            <td style="padding: 10px 12px; text-align: right; color: #1e3a8a; font-size: 14px; font-weight: 700;">${escapeHtml(formatCurrency(document.total))}</td>
          </tr>
          ${paymentRowsHtml}
        </tbody>
      </table>

      <p style="margin: 18px 0 0 0; font-size: 12px; color: #64748b;">
        📎 Le document officiel au format PDF A4 est joint à cet e-mail.
      </p>
    </div>
  </div>
</body>
</html>`;
  }

  /**
   * Génère le lien WhatsApp wa.me (fallback web)
   */
  public static generateWhatsAppLink(phone: string, message: string): string {
    const normalizedPhone = this.normalizePhoneForWhatsApp(phone);
    const phoneUrl = normalizedPhone.startsWith("+")
      ? normalizedPhone.substring(1)
      : normalizedPhone;
    return `https://wa.me/${phoneUrl}?text=${encodeURIComponent(message)}`;
  }

  /**
   * Génère l'URL mailto (fallback client messagerie local)
   */
  public static generateEmailLink(
    email: string,
    document: Quote | Invoice | CreditNote,
    type: ShareDocumentType,
    message: string,
    customSubject?: string
  ): string {
    const subject = customSubject || this.generateEmailSubject(document, type);
    return `mailto:${email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(message)}`;
  }
}
