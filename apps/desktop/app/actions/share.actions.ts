"use server";

import crypto from "crypto";
import db from "@/lib/db";
import { getSession } from "@/lib/api/auth";
import type { ActionResponse } from "@/lib/types/api";
import { buildTenantFilter, resolveActiveTenantId } from "@/lib/api/tenant";
import { sendDocumentEmailSchema, smtpTestSchema } from "@/lib/validations";
import { sendSmtpMail, verifySmtpConnection } from "@/lib/services/SmtpMailer";
import { getServerEnv } from "@/lib/env";
import type { DbSettings } from "@/lib/types/api";
import { getErrorMessage } from "@/lib/utils/action-error";
import { Permissions } from '@/lib/permissions';

export interface SendDocumentEmailPayload {
  to: string;
  cc?: string | null;
  subject: string;
  textBody: string;
  htmlBody?: string | null;
  pdfBase64?: string | null;
  pdfFilename?: string | null;
  documentNumber: string;
  documentType?: string;
}

export interface SendDocumentEmailResult {
  messageId: string;
  sentAt: string;
  recipient: string;
}

/**
 * Enregistre une action de partage de document dans la table d'audit.
 */
export async function logDocumentShareAction(
  channel: "WhatsApp" | "Email",
  documentNumber: string,
  recipient: string
): Promise<ActionResponse<void>> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Non autorisé" };
    }
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.shareDocument(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const resolvedUserName = session.name || session.username || "Administrateur";

    db.prepare(`
      INSERT INTO audit_logs (id, userId, userName, action, entityType, entityId, details, createdAt, tenant_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      session.userId,
      resolvedUserName,
      "SHARE",
      "DOCUMENT",
      documentNumber,
      `Document ${documentNumber} partagé par ${channel === "Email" ? "e-mail" : channel} à ${recipient}`,
      new Date().toISOString(),
      activeTenantId
    );

    return { success: true, data: undefined };
  } catch (error) {
    console.error("[Action logDocumentShareAction] Error:", error);
    return { success: false, error: "Échec de la journalisation" };
  }
}

/**
 * Teste la connexion au serveur SMTP directement via la configuration serveur (.env / settings).
 * Le mot de passe enregistré n'est réutilisé que pour l'hôte ET l'identifiant enregistrés : tester un autre hôte ou un
 * autre identifiant exige de saisir le mot de passe, afin que le secret enregistré ne soit jamais envoyé à un serveur
 * choisi depuis le formulaire (M3).
 */
export async function testSmtpConnectionAction(input?: {
  smtpHost?: string;
  smtpPort?: number;
  smtpUser?: string;
  smtpPass?: string;
  smtpSecure?: boolean | number | null;
  smtpFromEmail?: string | null;
}): Promise<ActionResponse<{ verified: boolean }>> {
  try {
    const session = await getSession();
    if (!session || !Permissions.configureSmtp(session.role)) {
      return { success: false, error: "Action réservée à l'administrateur" };
    }

    const { smtp } = getServerEnv();

    const host = input?.smtpHost?.trim() || smtp.host;
    const port = Number(input?.smtpPort || smtp.port || 587);
    const user = input?.smtpUser?.trim() || smtp.user;
    const sameHost = Boolean(host) && host.toLowerCase() === String(smtp.host || "").trim().toLowerCase();
    const sameUser = Boolean(user) && user === String(smtp.user || "").trim();
    if (!input?.smtpPass && smtp.pass && !(sameHost && sameUser)) {
      return {
        success: false,
        error: "Saisissez le mot de passe SMTP : le mot de passe enregistré ne sert qu'à l'hôte et à l'identifiant enregistrés.",
      };
    }
    const pass = input?.smtpPass || smtp.pass;
    const secure = input?.smtpSecure !== undefined ? Boolean(input.smtpSecure) : smtp.secure;

    const parsed = smtpTestSchema.safeParse({
      smtpHost: host,
      smtpPort: port,
      smtpUser: user,
      smtpPass: pass,
      smtpSecure: secure,
    });

    if (!parsed.success) {
      const firstErr =
        Object.values(parsed.error.flatten().fieldErrors)[0]?.[0] ||
        "Paramètres SMTP serveur incomplets";
      return { success: false, error: firstErr };
    }

    const validData = parsed.data;
    await verifySmtpConnection({
      host: validData.smtpHost,
      port: validData.smtpPort,
      secure: Boolean(validData.smtpSecure) || validData.smtpPort === 465,
      user: validData.smtpUser,
      pass: validData.smtpPass,
    });

    return { success: true, data: { verified: true } };
  } catch (error) {
    console.error("[Action testSmtpConnectionAction] Error:", error);
    return {
      success: false,
      error: getErrorMessage(error, "Impossible de se connecter au serveur SMTP"),
    };
  }
}

/** Table de chaque type de document partageable (noms écrits dans le code, jamais venus du client). */
const SHAREABLE_DOCUMENT_TABLES: Record<string, "invoices" | "quotes" | "credit_notes"> = {
  facture: "invoices",
  invoice: "invoices",
  devis: "quotes",
  quote: "quotes",
  avoir: "credit_notes",
  credit_note: "credit_notes",
};

/**
 * M4 : retrouve le document à envoyer DANS l'organisation de la session, avec l'adresse enregistrée sur la fiche de
 * son client. `null` si le type est inconnu ou si le document n'existe pas (ou plus) dans l'organisation.
 */
function findShareableDocument(
  documentType: string,
  documentNumber: string,
  tenantId: string | null
): { id: string; number: string; clientEmail: string; isDraft: boolean } | null {
  const table = SHAREABLE_DOCUMENT_TABLES[documentType.trim().toLowerCase()];
  if (!table) return null;
  const tf = buildTenantFilter(tenantId, "d");
  const row = db
    .prepare(
      `SELECT d.id, d.number, d.status, c.email AS clientEmail
       FROM ${table} d
       LEFT JOIN clients c ON c.id = d.clientId AND c.deletedAt IS NULL
       WHERE d.number = ? AND d.deletedAt IS NULL${tf.sql}
       LIMIT 1`
    )
    .get(documentNumber.trim(), ...tf.params) as { id: string; number: string; status: string | null; clientEmail: string | null } | undefined;
  if (!row) return null;
  return {
    id: row.id,
    number: row.number,
    clientEmail: String(row.clientEmail || "").trim(),
    isDraft: /^(DRAFT|BROUILLON)$/i.test(String(row.status || "").trim()),
  };
}

/** Nom de pièce jointe sans chemin ni caractère de contrôle, toujours en `.pdf`. */
function safePdfFilename(requested: string | null | undefined, documentNumber: string): string {
  const fallback = `${documentNumber.replace(/[^\w.-]+/g, "_")}.pdf`;
  const base = String(requested || "").split(/[\\/]/).pop() || "";
  const cleaned = base.replace(/[^\w .()-]+/g, "_").trim().slice(0, 120);
  if (!cleaned) return fallback;
  return /\.pdf$/i.test(cleaned) ? cleaned : `${cleaned}.pdf`;
}

/**
 * Envoie un document commercial par Email directement depuis l'application (avec PDF A4 attaché)
 * via la configuration SMTP serveur (12-Factor / .env), et journalise l'envoi dans audit_logs.
 *
 * M4 — plus d'envoi libre par le serveur SMTP de l'entreprise :
 *  - le document doit exister dans l'organisation de la session (type et numéro vérifiés en base) ;
 *  - le seul destinataire accepté est l'adresse enregistrée sur la fiche du client du document ;
 *  - aucune copie (CC) : l'écran n'en envoie pas ;
 *  - la pièce jointe, si elle est fournie, doit être un PDF ; son nom est nettoyé.
 * L'objet, le message et le PDF restent préparés par l'écran (génération serveur : décision ouverte).
 */
export async function sendDocumentEmailInAppAction(
  payload: SendDocumentEmailPayload
): Promise<ActionResponse<SendDocumentEmailResult> & { code?: string }> {
  try {
    const session = await getSession();
    if (!session) {
      return { success: false, error: "Session expirée ou non autorisée" };
    }
    // E1 : droit métier lu dans lib/permissions.ts ; rôle vide, NULL, inconnu ou hérité refusé.
    if (!Permissions.shareDocument(session.role)) return { success: false, error: "Votre rôle ne permet pas cette action." };

    const parsed = sendDocumentEmailSchema.safeParse(payload);
    if (!parsed.success) {
      const firstErr =
        Object.values(parsed.error.flatten().fieldErrors)[0]?.[0] ||
        "Veuillez vérifier les champs de l'e-mail";
      return { success: false, error: firstErr };
    }

    const valid = parsed.data;

    const activeTenantId = resolveActiveTenantId(session.userId, session.tenantId);
    const document = findShareableDocument(valid.documentType || "facture", valid.documentNumber, activeTenantId);
    if (!document) {
      return { success: false, code: "DOCUMENT_NOT_FOUND", error: "Document introuvable dans votre organisation." };
    }
    // L'écran ne propose pas l'envoi d'un brouillon ; le serveur le refuse aussi (ADR-0106).
    if (document.isDraft) {
      return { success: false, code: "DOCUMENT_IS_DRAFT", error: "Ce document est un brouillon : validez-le avant de l'envoyer." };
    }
    if (!document.clientEmail) {
      return {
        success: false,
        code: "CLIENT_EMAIL_MISSING",
        error: "Enregistrez d'abord l'adresse e-mail sur la fiche du client de ce document.",
      };
    }
    if (valid.to.trim().toLowerCase() !== document.clientEmail.toLowerCase()) {
      return {
        success: false,
        code: "RECIPIENT_NOT_ALLOWED",
        error: "Le document ne peut être envoyé qu'à l'adresse e-mail enregistrée sur la fiche de son client.",
      };
    }
    if (valid.cc && valid.cc.trim()) {
      return { success: false, code: "CC_NOT_ALLOWED", error: "L'envoi en copie (CC) n'est pas disponible." };
    }
    const pdfBuffer = valid.pdfBase64 && valid.pdfBase64.length > 0 ? Buffer.from(valid.pdfBase64, "base64") : null;
    if (pdfBuffer && pdfBuffer.subarray(0, 5).toString("latin1") !== "%PDF-") {
      return { success: false, code: "ATTACHMENT_NOT_PDF", error: "La pièce jointe doit être un document PDF." };
    }

    const { smtp } = getServerEnv();

    if (!smtp.isConfigured) {
      return {
        success: false,
        code: "SMTP_NOT_CONFIGURED",
        error:
          "L'envoi d'e-mails n'est pas configuré. Un administrateur peut le configurer depuis « Envoyer » sur un document.",
      };
    }

    const settings = db
      .prepare("SELECT companyName, email FROM settings WHERE id = 1")
      .get() as { companyName?: string; email?: string } | undefined;

    const companyName = settings?.companyName?.trim() || "Facturier";
    const senderEmail = smtp.from || settings?.email?.trim() || smtp.user;
    const commercialEmail = settings?.email?.trim();
    const replyToEmail = commercialEmail && commercialEmail !== senderEmail ? commercialEmail : null;
    const fromHeader = `"${companyName.replace(/"/g, "")}" <${senderEmail}>`;

    const attachments = pdfBuffer
      ? [
          {
            filename: safePdfFilename(valid.pdfFilename, document.number),
            content: pdfBuffer,
            contentType: "application/pdf",
          },
        ]
      : [];
    const recipient = document.clientEmail;

    const mailRes = await sendSmtpMail(
      {
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
        user: smtp.user,
        pass: smtp.pass,
      },
      {
        from: fromHeader,
        to: recipient,
        cc: null,
        replyTo: replyToEmail,
        subject: valid.subject.trim(),
        text: valid.textBody,
        html: valid.htmlBody || null,
        attachments,
      }
    );

    const resolvedUserName = session.name || session.username || "Administrateur";
    const sentAt = new Date().toISOString();

    db.prepare(`
      INSERT INTO audit_logs (id, userId, userName, action, entityType, entityId, details, createdAt, tenant_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      crypto.randomUUID(),
      session.userId,
      resolvedUserName,
      "SHARE",
      "DOCUMENT",
      document.number,
      `Document ${document.number} envoyé par e-mail à ${recipient}${attachments.length ? " (avec PDF A4 joint)" : ""}`,
      sentAt,
      activeTenantId
    );

    return {
      success: true,
      data: {
        messageId: mailRes.messageId,
        sentAt,
        recipient,
      },
    };
  } catch (error) {
    console.error("[Action sendDocumentEmailInAppAction] Error:", error);
    return {
      success: false,
      error: getErrorMessage(error, "Échec de l'envoi de l'e-mail via le serveur SMTP"),
    };
  }
}
